export interface Product {
  id: string;
  title: string;
  subtitle: string;
  tagline: string;
  originalPrice: number;
  salePrice: number;
  discountPercentage: number;
  totalStock: number;
  availableStock: number;
  soldStock: number;
  reservedStock: number;
  image: string;
  status: 'ACTIVE' | 'SOLD_OUT' | 'PAUSED';
}

export interface Transaction {
  id: string;
  orderId: string;
  userId: string;
  userName: string;
  userType: 'HUMAN' | 'BOT';
  timestamp: number;
  status: 'SUCCESS' | 'OUT_OF_STOCK' | 'RATE_LIMITED';
  orderLifecycleStatus?: 'RESERVED' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';
  idempotencyKey?: string;
  latencyMs: number;
  remainingStock: number;
  message: string;
  ip?: string;
}

export interface EngineMetrics {
  totalRequests: number;
  successfulOrders: number;
  outOfStockRejections: number;
  rateLimitedRejections: number;
  oversoldCount: number;
  peakTps: number;
  currentTps: number;
  avgLatency: number;
  p50Latency: number;
  p95Latency: number;
  p99Latency: number;
  activeWorkers: number;
  lastBurstTime?: number;
}

export interface IntegrityAudit {
  isHealthy: boolean;
  totalStock: number;
  availableStock: number;
  soldStock: number;
  calculatedSum: number;
  oversoldCount: number;
  discrepancy: number;
  auditPassed: boolean;
  timestamp: number;
}

export interface PurchaseResult {
  success: boolean;
  status: 'SUCCESS' | 'OUT_OF_STOCK' | 'RATE_LIMITED';
  transaction: Transaction;
  message: string;
}

// User Rate Limiter Bucket (Sliding Window in memory)
const userRequestTimestamps = new Map<string, number[]>();

class FlashSaleEngine {
  private product: Product;
  private transactions: Transaction[] = [];
  private metrics: EngineMetrics;
  private latencies: number[] = [];
  private mutexChain: Promise<unknown> = Promise.resolve();
  private maxStoredTransactions = 200;
  private recentRequestsWindow: number[] = [];
  private rateLimitMaxPerSec = 5; // Humans/bots exceeding 5 reqs/sec get rate-limited

  constructor(initialStock = 100) {
    this.product = {
      id: "prod_cyber_titan_x",
      title: "Quantum Titan X Cyber Edition",
      subtitle: "Holographic Titanium • Neural AI Core • 120Hz Ultra-OLED",
      tagline: "Exclusive Midnight Flash Drop — Only 100 Units Worldwide",
      originalPrice: 129999,
      salePrice: 19999,
      discountPercentage: 85,
      totalStock: initialStock,
      availableStock: initialStock,
      soldStock: 0,
      reservedStock: 0,
      image: "/images/flash_sale_product.jpg",
      status: "ACTIVE",
    };

    this.metrics = {
      totalRequests: 0,
      successfulOrders: 0,
      outOfStockRejections: 0,
      rateLimitedRejections: 0,
      oversoldCount: 0,
      peakTps: 0,
      currentTps: 0,
      avgLatency: 0,
      p50Latency: 0,
      p95Latency: 0,
      p99Latency: 0,
      activeWorkers: 0,
    };
  }

  // Mutex lock to guarantee atomic decrement and zero race-condition overselling
  private async acquireLock<T>(operation: () => Promise<T> | T): Promise<T> {
    const next = this.mutexChain.then(() => operation());
    this.mutexChain = next.then(
      () => {},
      () => {}
    );
    return next;
  }

  // Rate Limiting check
  private isRateLimited(userId: string): boolean {
    const now = Date.now();
    const windowMs = 1000;
    const timestamps = userRequestTimestamps.get(userId) || [];
    const validTimestamps = timestamps.filter((t) => now - t < windowMs);

    if (validTimestamps.length >= this.rateLimitMaxPerSec) {
      return true;
    }

    validTimestamps.push(now);
    userRequestTimestamps.set(userId, validTimestamps);
    return false;
  }

  public async purchase(params: {
    userId: string;
    userName: string;
    userType: 'HUMAN' | 'BOT';
    ip?: string;
    bypassRateLimit?: boolean;
  }): Promise<PurchaseResult> {
    const startTime = performance.now();
    const now = Date.now();

    // 1. Rate Limiting Check (Anti-Bot Scalping)
    if (!params.bypassRateLimit && this.isRateLimited(params.userId)) {
      const latencyMs = Math.round((performance.now() - startTime) * 100) / 100;
      const tx: Transaction = {
        id: `tx_${Math.random().toString(36).substring(2, 9)}`,
        orderId: `ORD-RATE-${Math.random().toString(36).substring(2, 7).toUpperCase()}`,
        userId: params.userId,
        userName: params.userName,
        userType: params.userType,
        timestamp: now,
        status: 'RATE_LIMITED',
        latencyMs,
        remainingStock: this.product.availableStock,
        message: 'Rate limit exceeded: Scalper Bot throttled (max 5 req/sec).',
        ip: params.ip,
      };

      this.recordTransaction(tx, latencyMs);
      this.metrics.rateLimitedRejections++;
      this.metrics.totalRequests++;

      return {
        success: false,
        status: 'RATE_LIMITED',
        transaction: tx,
        message: 'Too many requests. Please wait before retrying.',
      };
    }

    // 2. Atomic Inventory Decrement under Critical Lock
    return this.acquireLock(async () => {
      const executionStart = performance.now();
      this.metrics.totalRequests++;

      // Check stock
      if (this.product.availableStock <= 0) {
        const latencyMs = Math.round((performance.now() - executionStart) * 100) / 100;
        const tx: Transaction = {
          id: `tx_${Math.random().toString(36).substring(2, 9)}`,
          orderId: `ORD-SOLD-${Math.random().toString(36).substring(2, 7).toUpperCase()}`,
          userId: params.userId,
          userName: params.userName,
          userType: params.userType,
          timestamp: Date.now(),
          status: 'OUT_OF_STOCK',
          latencyMs,
          remainingStock: 0,
          message: 'Flash sale sold out! Zero stock remaining.',
          ip: params.ip,
        };

        this.recordTransaction(tx, latencyMs);
        this.metrics.outOfStockRejections++;
        this.product.status = 'SOLD_OUT';

        return {
          success: false,
          status: 'OUT_OF_STOCK',
          transaction: tx,
          message: 'All units have been claimed! Better luck next flash drop.',
        };
      }

      // Decrement stock atomically
      this.product.availableStock -= 1;
      this.product.soldStock += 1;

      // Verification: Check if stock ever falls below 0 (impossible under mutex)
      if (this.product.availableStock < 0) {
        this.metrics.oversoldCount++;
      }

      if (this.product.availableStock === 0) {
        this.product.status = 'SOLD_OUT';
      }

      const latencyMs = Math.round((performance.now() - executionStart) * 100) / 100;
      const orderToken = `ORD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

      const tx: Transaction = {
        id: `tx_${Math.random().toString(36).substring(2, 9)}`,
        orderId: orderToken,
        userId: params.userId,
        userName: params.userName,
        userType: params.userType,
        timestamp: Date.now(),
        status: 'SUCCESS',
        orderLifecycleStatus: 'RESERVED',
        latencyMs,
        remainingStock: this.product.availableStock,
        message: `Order confirmed #${orderToken}! Stock claimed successfully.`,
        ip: params.ip,
      };

      this.recordTransaction(tx, latencyMs);
      this.metrics.successfulOrders++;

      return {
        success: true,
        status: 'SUCCESS',
        transaction: tx,
        message: 'Success! Unit reserved and order confirmed.',
      };
    });
  }

  // Stress Test Simulator (e.g. 50 to 1,500 simultaneous requests)
  public async simulateBurst(options: {
    concurrency: number;
    botRatio: number; // 0 to 1
    jitterMs?: number;
  }): Promise<{
    durationMs: number;
    requestsExecuted: number;
    successful: number;
    outOfStock: number;
    rateLimited: number;
    oversoldCount: number;
    tps: number;
  }> {
    const { concurrency, botRatio } = options;
    const startTime = performance.now();
    this.metrics.activeWorkers = concurrency;

    const botNames = [
      "TurboBot-X", "SniperScraper-9", "ApexBuyer-4", "FlashFalcon", "ShadowGrabber",
      "QuantumSniper", "MatrixBuyer", "AutoCheckout_99", "HydraBot", "GhostProxy"
    ];
    const humanNames = [
      "Aarav Sharma", "Priya Patel", "Vikram Malhotra", "Rohan Mehta", "Ananya Verma",
      "Neha Gupta", "Kabir Sen", "Sneha Reddy", "Arjun Nair", "Tanvi Joshi"
    ];

    // Generate requests pool
    const requests = Array.from({ length: concurrency }, (_, index) => {
      const isBot = Math.random() < botRatio;
      const userId = isBot
        ? `bot_${index % 15}` // 15 bot IPs/IDs hammering repeatedly to trigger rate limiter
        : `user_${Math.random().toString(36).substring(2, 8)}`;
      const userName = isBot
        ? botNames[index % botNames.length]
        : humanNames[index % humanNames.length];

      return {
        userId,
        userName,
        userType: (isBot ? 'BOT' : 'HUMAN') as 'BOT' | 'HUMAN',
        ip: isBot ? `192.168.10.${(index % 10) + 1}` : `10.0.0.${(index % 100) + 1}`,
        bypassRateLimit: false,
      };
    });

    let succCount = 0;
    let oosCount = 0;
    let rlCount = 0;

    // Execute concurrently using Promise.all
    await Promise.all(
      requests.map(async (req) => {
        const jitter = options.jitterMs ?? 0;
        if (jitter > 0) {
          await new Promise((r) => setTimeout(r, Math.random() * jitter));
        }
        const res = await this.purchase(req);
        if (res.status === 'SUCCESS') succCount++;
        else if (res.status === 'OUT_OF_STOCK') oosCount++;
        else if (res.status === 'RATE_LIMITED') rlCount++;
      })
    );

    const durationMs = Math.round(performance.now() - startTime);
    const durationSec = durationMs > 0 ? durationMs / 1000 : 0.001;
    const tps = Math.round(concurrency / durationSec);

    this.metrics.activeWorkers = 0;
    this.metrics.lastBurstTime = Date.now();
    if (tps > this.metrics.peakTps) {
      this.metrics.peakTps = tps;
    }
    this.metrics.currentTps = tps;

    return {
      durationMs,
      requestsExecuted: concurrency,
      successful: succCount,
      outOfStock: oosCount,
      rateLimited: rlCount,
      oversoldCount: this.metrics.oversoldCount,
      tps,
    };
  }

  private recordTransaction(tx: Transaction, latencyMs: number) {
    this.transactions.unshift(tx);
    if (this.transactions.length > this.maxStoredTransactions) {
      this.transactions.pop();
    }

    this.latencies.push(latencyMs);
    if (this.latencies.length > 500) {
      this.latencies.shift();
    }

    this.calculateLatencyMetrics();
  }

  private calculateLatencyMetrics() {
    if (this.latencies.length === 0) return;
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const sum = sorted.reduce((a, b) => a + b, 0);

    this.metrics.avgLatency = Math.round((sum / sorted.length) * 100) / 100;
    this.metrics.p50Latency = sorted[Math.floor(sorted.length * 0.5)] || 0;
    this.metrics.p95Latency = sorted[Math.floor(sorted.length * 0.95)] || 0;
    this.metrics.p99Latency = sorted[Math.floor(sorted.length * 0.99)] || 0;
  }

  // Audit mathematical integrity proof
  public auditIntegrity(): IntegrityAudit {
    const { totalStock, availableStock, soldStock } = this.product;
    const calculatedSum = availableStock + soldStock;
    const discrepancy = totalStock - calculatedSum;
    const isHealthy = discrepancy === 0 && this.metrics.oversoldCount === 0;

    return {
      isHealthy,
      totalStock,
      availableStock,
      soldStock,
      calculatedSum,
      oversoldCount: this.metrics.oversoldCount,
      discrepancy,
      auditPassed: isHealthy,
      timestamp: Date.now(),
    };
  }

  // Confirm payment on reserved order (local fallback Saga transition)
  public confirmOrder(orderId: string): boolean {
    const tx = this.transactions.find((t) => t.orderId === orderId && t.status === 'SUCCESS');
    if (!tx || tx.orderLifecycleStatus === 'CANCELLED' || tx.orderLifecycleStatus === 'EXPIRED') {
      return false;
    }
    tx.orderLifecycleStatus = 'CONFIRMED';
    tx.message = `Order #${orderId} confirmed (payment captured).`;
    return true;
  }

  // Cancel reserved order and restore +1 stock (local fallback Saga rollback)
  public async cancelOrder(orderId: string): Promise<boolean> {
    return this.acquireLock(() => {
      const tx = this.transactions.find((t) => t.orderId === orderId && t.status === 'SUCCESS');
      if (!tx || tx.orderLifecycleStatus !== 'RESERVED') {
        return false;
      }
      tx.orderLifecycleStatus = 'CANCELLED';
      tx.message = `Saga rollback: order #${orderId} cancelled, +1 stock reclaimed.`;
      this.product.availableStock = Math.min(this.product.totalStock, this.product.availableStock + 1);
      this.product.soldStock = Math.max(0, this.product.soldStock - 1);
      this.product.status = this.product.availableStock > 0 ? 'ACTIVE' : 'SOLD_OUT';
      return true;
    });
  }

  // Reset engine state
  public reset(stock = 100) {
    this.product.totalStock = stock;
    this.product.availableStock = stock;
    this.product.soldStock = 0;
    this.product.reservedStock = 0;
    this.product.status = 'ACTIVE';

    this.transactions = [];
    this.latencies = [];
    userRequestTimestamps.clear();

    this.metrics = {
      totalRequests: 0,
      successfulOrders: 0,
      outOfStockRejections: 0,
      rateLimitedRejections: 0,
      oversoldCount: 0,
      peakTps: 0,
      currentTps: 0,
      avgLatency: 0,
      p50Latency: 0,
      p95Latency: 0,
      p99Latency: 0,
      activeWorkers: 0,
    };
  }

  // Get full state
  public getState() {
    return {
      product: { ...this.product },
      metrics: { ...this.metrics },
      audit: this.auditIntegrity(),
      transactions: this.transactions.slice(0, 50),
    };
  }
}

// Global Singleton to maintain state across hot reloads in Next.js development
declare global {
  var __flashSaleEngine__: FlashSaleEngine | undefined;
}

export function getFlashSaleEngine(): FlashSaleEngine {
  if (!globalThis.__flashSaleEngine__) {
    globalThis.__flashSaleEngine__ = new FlashSaleEngine(100);
  }
  return globalThis.__flashSaleEngine__;
}
