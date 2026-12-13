package com.flashsale.inventory.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record ReserveResponse(
        boolean success,
        String status,
        UUID orderId,
        String productId,
        String userId,
        BigDecimal unitPrice,
        long remainingStock,
        long holdExpiresInSeconds,
        Instant holdExpiresAt,
        double latencyMs,
        String message
) {
}
