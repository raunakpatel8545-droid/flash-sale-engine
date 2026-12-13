package com.flashsale.events;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Published to Kafka topic "order-reserved-events" (partitioned by productId)
 * immediately after the atomic Redis Lua reservation succeeds.
 */
public record OrderReservedEvent(
        UUID orderId,
        String productId,
        String userId,
        String idempotencyKey,
        BigDecimal unitPrice,
        long remainingStockAfterReserve,
        Instant reservedAt,
        Instant holdExpiresAt
) {
}
