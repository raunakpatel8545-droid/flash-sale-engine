package com.flashsale.inventory.dto;

import jakarta.validation.constraints.NotBlank;

public record ReserveRequest(
        @NotBlank(message = "productId is required")
        String productId,
        String userId
) {
}
