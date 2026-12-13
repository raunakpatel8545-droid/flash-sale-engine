package com.flashsale.inventory.dto;

import java.math.BigDecimal;
import java.time.Instant;

public record ProductMetadata(
        String id,
        String name,
        int totalStock,
        BigDecimal price,
        Instant saleStart,
        Instant saleEnd
) {
}
