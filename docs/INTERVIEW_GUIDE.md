# Interview Defense & 20 LPA System Design Guide

## 1. End-to-End Request Lifecycle (Walkthrough)
1. **Edge Protection (`api-gateway`)**:
   - `CorrelationIdFilter` assigns/propagates `X-Correlation-Id` and OpenTelemetry trace context (`Zipkin`).
   - `JwtAuthGatewayFilter` validates `Authorization: Bearer <HS256 JWT>` and binds `X-User-Id` from the verified `sub` claim (preventing user-ID spoofing).
   - `TokenBucketRateLimitFilter` executes `token_bucket.lua` atomically in Redis per IP and per user (`429 Too Many Requests`).
   - `IdempotencyGatewayFilter` checks `X-Idempotency-Key` in Redis (`flash:idemp:{key}`), caching responses (`DONE:{status}:{json}`) so network retries replay identically (`X-Idempotency-Replay: true`).
   - `Resilience4j CircuitBreaker` protects downstream services with fast-fail `503` fallbacks.
2. **Atomic Reservation (`inventory-service`)**:
   - Pre-warmed via `POST /api/v1/admin/sales/{id}/warmup` (loads MySQL `products` into Redis RAM).
   - Executes `reserve_inventory.lua` (single-threaded atomic Redis execution):
     - `SISMEMBER flash:buyers:{productId} userId` -> `-2` (`409 Conflict` if already bought)
     - `GET flash:stock:{productId} <= 0` -> `-1` (`409 Conflict` if sold out)
     - `DECR`, `SADD`, `SET flash:hold:{orderId} ... EX 600`.
   - Zero MySQL queries on the hot path -> **sub-50ms p99 latency**.
   - Publishes `OrderReservedEvent` partitioned by `productId`. If Kafka publish fails, `rollbackRedisSlotOnly` compensates Redis immediately so stock never leaks.
3. **Async Persistence, DLQ & Crash-Safe Saga (`order-saga-service`)**:
   - `OrderEventConsumer` consumes `order-reserved-events` with `AckMode.MANUAL_IMMEDIATE`, committing offsets only after MySQL commit.
   - `DefaultErrorHandler` retries 3x (`1s` backoff) before routing poison messages to `order-reserved-events.DLQ` (`DlqAuditConsumer` persists them to `dlq_events`).
   - **Dual-Layer 10-Min Hold Reclamation**:
     1. Primary: Redis `__keyevent@*__:expired` (`HoldExpirationListener`) fires immediately on TTL expiry.
     2. Backup: `HoldExpirySweeperJob` (`@Scheduled`) sweeps stale `RESERVED` orders in MySQL older than `600s` in case `inventory-service` restarted during expiry.
   - **DB-to-Redis Reconciliation Job**: `InventoryReconciliationJob` detects/heals drift between `total_stock - (RESERVED + CONFIRMED)` and `flash:stock:{productId}`.

---

## 2. Key Trade-Offs (How to Defend in Interviews)

| Decision | Chosen | Rejected Alternative & Why |
|---|---|---|
| Concurrency Control | Redis single-threaded atomic Lua scripts | MySQL `SELECT ... FOR UPDATE` (`/api/v1/baseline/checkout`) causes Hikari connection pool exhaustion & lock contention under burst load. |
| Order Persistence | Partitioned Kafka + Manual Ack | Synchronous DB writes couple checkout latency to disk I/O and risk cascading crashes. |
| Failure Handling | Saga + Dual-layer TTL/Sweeper + DLQ | 2-Phase Commit (2PC) blocks coordinators and introduces single points of failure. |
| Auth & Replay Safety | Gateway HMAC-JWT + Redis Idempotency Cache + MySQL `UNIQUE` constraint | Trusting client headers allows bot spoofing; DB-only unique check still wastes downstream work on retries. |
| Schema Evolution | Flyway (`V1__init_schema.sql`) + `ddl-auto: validate` | `ddl-auto: update` risks silent schema drift in production. |
