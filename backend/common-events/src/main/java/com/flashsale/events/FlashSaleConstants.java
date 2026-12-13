package com.flashsale.events;

/**
 * Shared Kafka topic names and Redis key prefix constants across all microservices.
 */
public final class FlashSaleConstants {

    private FlashSaleConstants() {
    }

    public static final String TOPIC_ORDER_RESERVED = "order-reserved-events";
    public static final String TOPIC_ORDER_CONFIRMED = "order-confirmed-events";
    public static final String TOPIC_ORDER_COMPENSATION = "order-compensation-events";
    public static final String TOPIC_ORDER_RESERVED_DLQ = "order-reserved-events.DLQ";

    public static final String REDIS_STOCK_KEY_PREFIX = "flash:stock:";
    public static final String REDIS_BUYERS_KEY_PREFIX = "flash:buyers:";
    public static final String REDIS_HOLD_KEY_PREFIX = "flash:hold:";
    public static final String REDIS_HOLD_META_PREFIX = "flash:hold:meta:";
    public static final String REDIS_IDEMPOTENCY_PREFIX = "flash:idemp:";
    public static final String REDIS_RATE_LIMIT_PREFIX = "flash:ratelimit:";

    public static final long HOLD_TTL_SECONDS = 600L; // 10 minutes
    public static final String HEADER_IDEMPOTENCY_KEY = "X-Idempotency-Key";
    public static final String HEADER_USER_ID = "X-User-Id";
}
