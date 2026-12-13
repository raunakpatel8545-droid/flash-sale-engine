import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';
const PRODUCT_ID = __ENV.PRODUCT_ID || 'prod_cyber_titan_x';
const INITIAL_STOCK = Number(__ENV.STOCK || 100);

const reservedOrders = new Counter('flashsale_reserved_orders');
const outOfStockOrConflict = new Counter('flashsale_conflict_responses');
const rateLimited = new Counter('flashsale_rate_limited_responses');

export const options = {
  scenarios: {
    flash_sale_burst: {
      executor: 'shared-iterations',
      vus: Number(__ENV.VUS || 200),
      iterations: Number(__ENV.ITERATIONS || 5000),
      maxDuration: '2m',
    },
  },
  thresholds: {
    // Blueprint SLA: sub-45ms p99 reservation latency
    http_req_duration: ['p(99)<45'],
    // Expected outcomes: 202 Accepted, 409 Conflict (OOS/Already Purchased), 429 Too Many Requests
    http_req_failed: ['rate<0.99'],
  },
};

export function setup() {
  const warmupRes = http.post(
    `${BASE_URL}/api/v1/admin/sales/${PRODUCT_ID}/warmup?stock=${INITIAL_STOCK}&resetState=true`
  );
  check(warmupRes, {
    'pre-sale warmup succeeded (200)': (r) => r.status === 200,
  });
  return { initialStock: INITIAL_STOCK };
}

export default function runFlashSaleBurst() {
  const vuId = __VU;
  const iter = __ITER;
  // 80% unique human users, 20% repeated bot IDs to trigger Token Bucket & 1-unit-per-user guard
  const isBot = iter % 5 === 0;
  const userId = isBot ? `bot_user_${vuId % 10}` : `human_vu${vuId}_it${iter}`;
  const idempotencyKey = `idemp-${vuId}-${iter}-${Date.now()}`;

  const payload = JSON.stringify({
    productId: PRODUCT_ID,
    userId: userId,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': userId,
      'X-Idempotency-Key': idempotencyKey,
    },
    responseCallback: http.expectedStatuses(202, 409, 429),
  };

  const res = http.post(`${BASE_URL}/api/v1/checkout/reserve`, payload, params);

  if (res.status === 202) {
    reservedOrders.add(1);
  } else if (res.status === 409) {
    outOfStockOrConflict.add(1);
  } else if (res.status === 429) {
    rateLimited.add(1);
  }

  check(res, {
    'valid status (202, 409, or 429)': (r) =>
      r.status === 202 || r.status === 409 || r.status === 429,
  });
}

export function teardown(data) {
  // Allow async Kafka consumer a moment to flush final MySQL writes
  sleep(2);
  const auditRes = http.get(`${BASE_URL}/api/v1/audit/reconcile`);
  check(auditRes, {
    'audit reconciliation healthy': (r) => r.status === 200 && r.json('healthy') === true,
    'zero overselling verified': (r) => {
      const products = r.json('products');
      if (!products || products.length === 0) return false;
      const p = products[0];
      return p.reservedOrders + p.confirmedOrders <= data.initialStock;
    },
  });
}
