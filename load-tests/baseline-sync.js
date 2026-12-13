import http from 'k6/http';
import { check } from 'k6';

/**
 * Week-1 Baseline Benchmark: Synchronous MySQL SELECT ... FOR UPDATE checkout.
 * Run against POST /api/v1/baseline/checkout to compare lock contention & p99 latency
 * against load-tests/flash-sale-burst.js (Redis Lua + Kafka).
 */
const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';
const PRODUCT_ID = __ENV.PRODUCT_ID || 'prod_cyber_titan_x';

export const options = {
  scenarios: {
    synchronous_db_burst: {
      executor: 'shared-iterations',
      vus: Number(__ENV.VUS || 150),
      iterations: Number(__ENV.ITERATIONS || 1500),
      maxDuration: '2m',
    },
  },
};

export function setup() {
  http.post(`${BASE_URL}/api/v1/admin/sales/${PRODUCT_ID}/warmup?stock=100&resetState=true`);
}

export default function runBaselineSyncTest() {
  const userId = `baseline_vu${__VU}_it${__ITER}`;
  const payload = JSON.stringify({ productId: PRODUCT_ID, userId });

  const res = http.post(`${BASE_URL}/api/v1/baseline/checkout`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'X-Idempotency-Key': `base-${__VU}-${__ITER}-${Date.now()}`,
    },
    responseCallback: http.expectedStatuses(200, 409),
  });

  check(res, {
    'baseline status 200 or 409': (r) => r.status === 200 || r.status === 409,
  });
}
