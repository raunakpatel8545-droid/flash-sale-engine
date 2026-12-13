# Distributed Flash-Sale & High-Concurrency Inventory Engine

A fault-tolerant, event-driven flash-sale backend and live observability dashboard built with **Java 21**, **Spring Boot 3.3**, **Spring Cloud Gateway**, **Redis (Lua Scripting)**, **Apache Kafka (Manual Commits + DLQ)**, **MySQL**, **Docker Compose**, **Prometheus**, **Grafana**, **k6**, and a **Next.js 16** control plane.

---

## 1. Architecture Overview

The system decouples instant stock reservation from durable relational persistence across four layers:

1. **API Gateway & Edge Protection (`backend/api-gateway`, Port `8080`)**
   - **Correlation ID & Distributed Tracing** (`CorrelationIdFilter` + OpenTelemetry -> Zipkin `:9411`): End-to-end trace propagation across HTTP & Kafka.
   - **JWT Authentication** (`JwtAuthGatewayFilter` + `POST /api/v1/auth/token`): Validates `Bearer` HS256 JWTs and binds verified `X-User-Id` downstream to prevent identity spoofing.
   - **Token Bucket Rate Limiter** (`lua/token_bucket.lua`): Atomic per-user and per-IP burst throttling via Redis Lua (`429 Too Many Requests`).
   - **Idempotency Guard** (`IdempotencyGatewayFilter`): Requires `X-Idempotency-Key` on `POST /api/v1/checkout/reserve`, caching outcomes in Redis (`X-Idempotency-Replay: true`).
   - **Resilience4j Circuit Breakers** (`GatewayFallbackController`): Fast-fail `503` circuit-breaker fallbacks for downstream service protection.

2. **High-Speed Inventory & Reservation Service (`backend/inventory-service`, Port `8081`)**
   - **Pre-Sale Warmup** (`POST /api/v1/admin/sales/{productId}/warmup`): Loads `products` metadata and `total_stock` from MySQL into Redis RAM prior to launch.
   - **Atomic Lua Reservation** (`lua/reserve_inventory.lua`): Single thread-safe Redis operation checking `SISMEMBER flash:buyers:{productId}` (1-unit-per-user rule), verifying `flash:stock:{productId} > 0`, decrementing stock, adding buyer, and setting a **600-second TTL hold key** (`flash:hold:{orderId}`). Returns `409 Conflict` immediately on conflict without touching MySQL, or publishes `OrderReservedEvent` to Kafka and returns **`202 Accepted`**.
   - **10-Minute TTL Saga Rollback** (`HoldExpirationListener` + `lua/release_inventory.lua`): Listens to Redis keyspace expirations (`__keyevent@*__:expired`) when `flash:hold:{orderId}` expires, atomically increments `flash:stock:{productId}` by `+1`, removes the buyer slot, and publishes `OrderCompensationEvent`.

3. **Asynchronous Order & Saga Orchestrator (`backend/order-saga-service`, Port `8082`)**
   - **Manual-Ack Kafka Consumers** (`OrderEventConsumer`): Consumes `order-reserved-events` (partitioned by `productId`), `order-confirmed-events`, and `order-compensation-events` using `AckMode.MANUAL_IMMEDIATE`, persisting lifecycle states (`RESERVED`, `CONFIRMED`, `CANCELLED`, `EXPIRED`) to MySQL `orders` (with `UNIQUE KEY uk_orders_idempotency_key`).
   - **Dead Letter Queue (DLQ)**: Retries failed records 3 times (`FixedBackOff(1000ms, 3)`) via `DefaultErrorHandler` + `DeadLetterPublishingRecoverer`, routing poison messages to `<topic>.DLQ` and persisting audit records via `DlqAuditConsumer` (`GET /api/v1/audit/dlq`).
   - **Flyway Migrations & Dual-Layer Hold Reclamation**: Flyway `V1__init_schema.sql` with Hibernate `ddl-auto: validate`, plus `HoldExpirySweeperJob` (`@Scheduled`) as a crash-safe backup to Redis keyspace expiry.
   - **Scheduled DB-to-Redis Reconciliation Job** (`InventoryReconciliationJob`): Compares MySQL `total_stock - active_orders(RESERVED + CONFIRMED)` against Redis `flash:stock:{productId}` every 30s and exposes `/api/v1/audit/reconcile`.
   - **Synchronous MySQL Baseline** (`POST /api/v1/baseline/checkout`): `SELECT ... FOR UPDATE` pessimistic lock endpoint for before/after k6 comparison.

4. **Observability, Load Testing & Control UI**
   - **Prometheus** (`http://localhost:9090`) scraping `/actuator/prometheus` across all 3 Spring Boot services.
   - **Grafana** (`http://localhost:3001`, login `admin`/`admin`) pre-provisioned with the **Flash-Sale High-Concurrency Engine** dashboard (`infra/grafana/dashboards/flash-sale-dashboard.json`).
   - **k6 Load Tests** (`load-tests/flash-sale-burst.js` & `load-tests/idempotency-and-saga-test.js`).
   - **Next.js Dashboard** (`http://localhost:3000`): Connects directly to `api-gateway` (`FLASH_SALE_GATEWAY_URL`) when running, with an automatic local simulation fallback when running standalone (`npm run dev`).

---

## 2. Project Structure

```text
flash-sale-engine/
├── backend/
│   ├── pom.xml                        # Java 21 + Spring Boot 3.3.5 + Spring Cloud 2023.0.3 parent
│   ├── Dockerfile                     # Multi-stage Maven + Temurin 21 JRE build
│   ├── common-events/                 # Kafka event records & Redis/header constants
│   ├── api-gateway/                   # Spring Cloud Gateway + Token Bucket Lua + Idempotency filter
│   ├── inventory-service/             # Pre-sale warmup, Atomic Lua reserve/release, Hold TTL listener
│   └── order-saga-service/            # Kafka manual-ack consumers, DLQ, MySQL JPA, Reconciliation job
├── infra/
│   ├── mysql/init.sql                 # MySQL schema (products, orders) + seed product
│   ├── redis/redis.conf               # Redis config with notify-keyspace-events Ex
│   ├── prometheus/prometheus.yml      # Prometheus scrape configuration
│   └── grafana/                       # Auto-provisioned datasource & dashboard JSON
├── load-tests/
│   ├── flash-sale-burst.js            # k6 burst benchmark (p99 < 45ms, 0 overselling)
│   └── idempotency-and-saga-test.js   # k6 idempotency replay & Saga rollback test
├── src/                               # Next.js 16 dashboard & API proxy routes
├── docker-compose.yml                 # Single-command full stack deployment
└── Dockerfile.frontend
```

---

## 3. Running the Full Stack (Single Command)

Requires **Docker & Docker Compose**:

```bash
docker compose up --build
```

Service URLs once healthy:
- **Next.js Control Dashboard**: http://localhost:3000
- **API Gateway**: http://localhost:8080
- **Inventory Service**: http://localhost:8081
- **Order Saga Service**: http://localhost:8082
- **Prometheus**: http://localhost:9090
- **Grafana**: http://localhost:3001 (`admin` / `admin`)
- **Zipkin Distributed Tracing**: http://localhost:9411

See [docs/INTERVIEW_GUIDE.md](docs/INTERVIEW_GUIDE.md) for the architecture walkthrough and trade-off defense matrix.

---

## 4. Key API Endpoints (via API Gateway `:8080`)

| Method | Path | Headers | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/admin/sales/{productId}/warmup?stock=100&resetState=true` | — | Pre-warm Redis stock from MySQL |
| `POST` | `/api/v1/checkout/reserve` | `X-Idempotency-Key`, `X-User-Id` | Atomic Redis Lua reservation (`202 Accepted` or `409 Conflict` / `429`) |
| `POST` | `/api/v1/checkout/orders/{orderId}/confirm` | — | Capture payment & confirm order (`CONFIRMED`) |
| `POST` | `/api/v1/checkout/orders/{orderId}/cancel` | — | Trigger Saga rollback (`CANCELLED`, `+1` Redis stock) |
| `GET` | `/api/v1/checkout/products/{productId}/stock` | — | Inspect real-time Redis stock & buyer count |
| `GET` | `/api/v1/orders?productId=prod_cyber_titan_x` | — | Query persisted MySQL orders |
| `GET` | `/api/v1/audit/reconcile?heal=false` | — | Compare MySQL active orders vs Redis stock |

---

## 5. Running k6 Load Tests

```bash
# Compare synchronous MySQL lock baseline vs Redis Lua + Kafka
k6 run load-tests/baseline-sync.js
k6 run load-tests/flash-sale-burst.js

# Verify X-Idempotency-Key replay and Saga +1 stock rollback
k6 run load-tests/idempotency-and-saga-test.js
```

---

## 6. Local Frontend-Only Development

```bash
npm install
npm run dev
```

When the Spring Boot gateway is not running on `localhost:8080`, the Next.js API routes seamlessly fall back to the local in-memory engine (`Local Fallback` badge in header). As soon as `docker compose up` starts the Spring Boot cluster, the dashboard automatically switches to `Cluster LIVE`.
