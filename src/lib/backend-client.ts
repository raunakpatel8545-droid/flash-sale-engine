import type {
  EngineMetrics,
  IntegrityAudit,
  Product,
  Transaction,
} from "@/lib/engine";

const GATEWAY_URL =
  process.env.FLASH_SALE_GATEWAY_URL || "http://localhost:8080";
const DEFAULT_PRODUCT_ID = "prod_cyber_titan_x";

export interface DistributedAuditExtras {
  reservedOrders: number;
  confirmedOrders: number;
  expiredOrders: number;
  cancelledOrders: number;
  expectedRedisStock: number;
  actualRedisStock: number;
  drift: number;
}

export interface GatewayOrderRecord {
  orderId: string;
  userId: string;
  productId: string;
  status: "RESERVED" | "CONFIRMED" | "CANCELLED" | "EXPIRED";
  idempotencyKey: string;
  createdAt: string;
}

export async function isGatewayAvailable(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 800);
    const res = await fetch(`${GATEWAY_URL}/actuator/health`, {
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timeout);
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchDistributedState(): Promise<{
  backendMode: "DISTRIBUTED_SPRING_BOOT";
  product: Product;
  metrics: EngineMetrics;
  audit: IntegrityAudit & { saga?: DistributedAuditExtras };
  transactions: Transaction[];
}> {
  const [stockRes, ordersRes, auditRes] = await Promise.all([
    fetch(`${GATEWAY_URL}/api/v1/checkout/products/${DEFAULT_PRODUCT_ID}/stock`, {
      cache: "no-store",
    }),
    fetch(`${GATEWAY_URL}/api/v1/orders?productId=${DEFAULT_PRODUCT_ID}&limit=50`, {
      cache: "no-store",
    }),
    fetch(`${GATEWAY_URL}/api/v1/audit/reconcile`, {
      cache: "no-store",
    }),
  ]);

  if (!stockRes.ok) {
    throw new Error(`Gateway stock check failed (${stockRes.status})`);
  }

  const stockData = await stockRes.json();
  const orders: GatewayOrderRecord[] = ordersRes.ok ? await ordersRes.json() : [];
  const auditData = auditRes.ok ? await auditRes.json() : null;
  const prodAudit = auditData?.products?.[0];

  const totalStock = Number(stockData.totalStock ?? 100);
  const availableStock = Number(stockData.availableStock ?? 0);
  const soldStock = Math.max(0, totalStock - availableStock);

  const product: Product = {
    id: DEFAULT_PRODUCT_ID,
    title: stockData.name || "Quantum Titan X Cyber Edition",
    subtitle: "Java 21 • Spring Cloud Gateway • Redis Lua • Apache Kafka • MySQL",
    tagline: "Distributed High-Concurrency Flash Drop",
    originalPrice: 129999,
    salePrice: Number(stockData.price ?? 19999),
    discountPercentage: 85,
    totalStock,
    availableStock,
    soldStock,
    reservedStock: prodAudit ? Number(prodAudit.reservedOrders ?? 0) : soldStock,
    image: "/images/flash_sale_product.jpg",
    status: availableStock <= 0 ? "SOLD_OUT" : "ACTIVE",
  };

  const reservedOrders = Number(prodAudit?.reservedOrders ?? 0);
  const confirmedOrders = Number(prodAudit?.confirmedOrders ?? 0);
  const expiredOrders = Number(prodAudit?.expiredOrders ?? 0);
  const cancelledOrders = Number(prodAudit?.cancelledOrders ?? 0);
  const activeOrders = reservedOrders + confirmedOrders;
  const oversoldCount = Math.max(0, activeOrders - totalStock);

  const transactions: Transaction[] = orders.map((o) => ({
    id: o.orderId,
    orderId: o.orderId,
    userId: o.userId,
    userName: o.userId,
    userType: o.userId.startsWith("bot_") ? "BOT" : "HUMAN",
    timestamp: Date.parse(o.createdAt) || Date.now(),
    status:
      o.status === "CONFIRMED" || o.status === "RESERVED"
        ? "SUCCESS"
        : "OUT_OF_STOCK",
    orderLifecycleStatus: o.status,
    idempotencyKey: o.idempotencyKey,
    latencyMs: 0,
    remainingStock: availableStock,
    message: `MySQL Saga status: ${o.status}`,
  }));

  const metrics: EngineMetrics = {
    totalRequests: orders.length,
    successfulOrders: activeOrders,
    outOfStockRejections: 0,
    rateLimitedRejections: 0,
    oversoldCount,
    peakTps: 0,
    currentTps: 0,
    avgLatency: 0,
    p50Latency: 0,
    p95Latency: 0,
    p99Latency: 0,
    activeWorkers: 0,
  };

  const audit: IntegrityAudit & { saga?: DistributedAuditExtras } = {
    isHealthy: Boolean(auditData?.healthy ?? oversoldCount === 0),
    totalStock,
    availableStock,
    soldStock,
    calculatedSum: availableStock + soldStock,
    oversoldCount,
    discrepancy: Number(prodAudit?.drift ?? 0),
    auditPassed: Boolean(auditData?.healthy ?? oversoldCount === 0),
    timestamp: Date.now(),
    saga: prodAudit
      ? {
          reservedOrders,
          confirmedOrders,
          expiredOrders,
          cancelledOrders,
          expectedRedisStock: Number(prodAudit.expectedRedisStock ?? availableStock),
          actualRedisStock: Number(prodAudit.actualRedisStock ?? availableStock),
          drift: Number(prodAudit.drift ?? 0),
        }
      : undefined,
  };

  return {
    backendMode: "DISTRIBUTED_SPRING_BOOT",
    product,
    metrics,
    audit,
    transactions,
  };
}

export async function issueJwtViaGateway(userId: string) {
  const res = await fetch(`${GATEWAY_URL}/api/v1/auth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId }),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Gateway auth token request failed (${res.status})`);
  }
  return res.json();
}

export async function reserveViaGateway(params: {
  userId: string;
  userName: string;
  idempotencyKey: string;
  accessToken?: string;
}) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-User-Id": params.userId,
    "X-Idempotency-Key": params.idempotencyKey,
  };
  if (params.accessToken) {
    headers["Authorization"] = `Bearer ${params.accessToken}`;
  }

  const res = await fetch(`${GATEWAY_URL}/api/v1/checkout/reserve`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      productId: DEFAULT_PRODUCT_ID,
      userId: params.userId,
    }),
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  return {
    httpStatus: res.status,
    replayed: res.headers.get("X-Idempotency-Replay") === "true",
    data,
  };
}

export async function confirmOrderViaGateway(orderId: string) {
  const res = await fetch(
    `${GATEWAY_URL}/api/v1/checkout/orders/${encodeURIComponent(orderId)}/confirm`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
      cache: "no-store",
    }
  );
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

export async function cancelOrderViaGateway(orderId: string) {
  const res = await fetch(
    `${GATEWAY_URL}/api/v1/checkout/orders/${encodeURIComponent(orderId)}/cancel`,
    {
      method: "POST",
      cache: "no-store",
    }
  );
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

export async function warmupViaGateway(stock: number) {
  const res = await fetch(
    `${GATEWAY_URL}/api/v1/admin/sales/${DEFAULT_PRODUCT_ID}/warmup?stock=${stock}&resetState=true`,
    {
      method: "POST",
      cache: "no-store",
    }
  );
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

export function getGatewayUrl() {
  return GATEWAY_URL;
}
