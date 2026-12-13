package com.flashsale.events;

import java.time.Instant;
import java.util.UUID;

/**
 * Published to Kafka topic "order-compensation-events" (partitioned by productId)
 * when a 10-minute Redis hold expires or payment fails/is cancelled.
 */
public record OrderCompensationEvent(
        UUID orderId,
        String productId,
        String userId,
        CompensationReason reason,
        Instant occurredAt
) {
    public enum CompensationReason {
        HOLD_TTL_EXPIRED,
        PAYMENT_FAILED,
        USER_CANCELLED
    }
}
