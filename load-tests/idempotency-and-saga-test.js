import http from 'k6/http';
import { check } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';
const PRODUCT_ID = __ENV.PRODUCT_ID || 'prod_cyber_titan_x';

export const options = {
  vus: 1,
  iterations: 1,
};

export default function runIdempotencyAndSagaTest() {
  // 1. Warmup with 10 units
  const warmup = http.post(
    `${BASE_URL}/api/v1/admin/sales/${PRODUCT_ID}/warmup?stock=10&resetState=true`
  );
  check(warmup, { 'warmup 200': (r) => r.status === 200 });

  // 2. Test X-Idempotency-Key replay
  const idempKey = `idemp-test-${Date.now()}`;
  const userId = `saga_tester_${Date.now()}`;
  const reqBody = JSON.stringify({ productId: PRODUCT_ID, userId });
  const headers = {
    'Content-Type': 'application/json',
    'X-User-Id': userId,
    'X-Idempotency-Key': idempKey,
  };

  const first = http.post(`${BASE_URL}/api/v1/checkout/reserve`, reqBody, { headers });
  check(first, {
    'first reserve returns 202': (r) => r.status === 202,
  });

  const orderId = first.json('orderId');

  const retry = http.post(`${BASE_URL}/api/v1/checkout/reserve`, reqBody, { headers });
  check(retry, {
    'duplicate retry returns cached 202': (r) => r.status === 202,
    'replay header present': (r) => r.headers['X-Idempotency-Replay'] === 'true',
    'same orderId returned': (r) => r.json('orderId') === orderId,
  });

  // 3. Test Saga cancellation rollback (+1 stock restored)
  const cancelRes = http.post(`${BASE_URL}/api/v1/checkout/orders/${orderId}/cancel`);
  check(cancelRes, {
    'cancel compensation returns 200': (r) => r.status === 200 && r.json('status') === 'COMPENSATED',
  });

  const stockAfterCancel = http.get(`${BASE_URL}/api/v1/checkout/products/${PRODUCT_ID}/stock`);
  check(stockAfterCancel, {
    'stock restored back to 10': (r) => r.json('availableStock') === 10,
  });
}
