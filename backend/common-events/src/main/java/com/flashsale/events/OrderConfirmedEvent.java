package com.flashsale.events;

import java.time.Instant;
import java.util.UUID;

/**
 * Published to Kafka topic "order-confirmed-events" when payment succeeds
 * within the 600s hold window.
 */
public record OrderConfirmedEvent(
        UUID orderId,
        String productId,
        String userId,
        String paymentReference,
        Instant confirmedAt
) {
}
