package com.flashsale.inventory.controller;

import com.flashsale.events.FlashSaleConstants;
import com.flashsale.events.OrderCompensationEvent;
import com.flashsale.inventory.dto.ProductMetadata;
import com.flashsale.inventory.dto.ReserveRequest;
import com.flashsale.inventory.dto.ReserveResponse;
import com.flashsale.inventory.service.InventoryReservationService;
import com.flashsale.inventory.service.InventoryWarmupService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/checkout")
public class CheckoutController {

    private final InventoryReservationService reservationService;
    private final InventoryWarmupService warmupService;

    public CheckoutController(
            InventoryReservationService reservationService,
            InventoryWarmupService warmupService) {
        this.reservationService = reservationService;
        this.warmupService = warmupService;
    }

    @PostMapping("/reserve")
    public ResponseEntity<ReserveResponse> reserve(
            @Valid @RequestBody ReserveRequest request,
            @RequestHeader(value = FlashSaleConstants.HEADER_IDEMPOTENCY_KEY, required = false) String idempotencyKey,
            @RequestHeader(value = FlashSaleConstants.HEADER_USER_ID, required = false) String headerUserId) {

        String userId = (request.userId() != null && !request.userId().isBlank())
                ? request.userId()
                : (headerUserId != null && !headerUserId.isBlank() ? headerUserId : "anon-" + UUID.randomUUID());

        String effectiveIdempKey = (idempotencyKey != null && !idempotencyKey.isBlank())
                ? idempotencyKey
                : UUID.randomUUID().toString();

        ReserveResponse response = reservationService.reserve(request.productId(), userId, effectiveIdempKey);
        if (!response.success()) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(response);
        }
        return ResponseEntity.accepted().body(response);
    }

    @PostMapping("/orders/{orderId}/confirm")
    public ResponseEntity<Map<String, Object>> confirmOrder(
            @PathVariable UUID orderId,
            @RequestBody(required = false) Map<String, String> body) {
        String paymentRef = body != null ? body.get("paymentReference") : null;
        boolean confirmed = reservationService.confirmPayment(orderId, paymentRef);
        if (!confirmed) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "success", false,
                    "status", "HOLD_NOT_FOUND_OR_EXPIRED",
                    "orderId", orderId.toString(),
                    "message", "Reservation hold already expired or order already finalized."
            ));
        }
        return ResponseEntity.ok(Map.of(
                "success", true,
                "status", "CONFIRMED",
                "orderId", orderId.toString(),
                "message", "Payment captured and order confirmed."
        ));
    }

    @PostMapping("/orders/{orderId}/cancel")
    public ResponseEntity<Map<String, Object>> cancelOrder(
            @PathVariable UUID orderId,
            @RequestParam(defaultValue = "USER_CANCELLED") OrderCompensationEvent.CompensationReason reason) {
        boolean released = reservationService.releaseHoldAndCompensate(orderId, reason);
        if (!released) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "success", false,
                    "status", "CANNOT_COMPENSATE",
                    "orderId", orderId.toString(),
                    "message", "Hold already released, expired, or confirmed."
            ));
        }
        return ResponseEntity.ok(Map.of(
                "success", true,
                "status", "COMPENSATED",
                "orderId", orderId.toString(),
                "reason", reason.name(),
                "message", "Saga rollback triggered: +1 stock restored atomically in Redis."
        ));
    }

    @GetMapping("/products/{productId}/stock")
    public ResponseEntity<Map<String, Object>> getLiveStock(@PathVariable String productId) {
        ProductMetadata product = warmupService.getCachedProductMetadata(productId);
        long availableStock = reservationService.getCurrentStock(productId);
        long buyersCount = reservationService.getBuyerCount(productId);
        return ResponseEntity.ok(Map.of(
                "productId", product.id(),
                "name", product.name(),
                "price", product.price(),
                "totalStock", product.totalStock(),
                "availableStock", availableStock,
                "claimedStock", Math.max(0, product.totalStock() - availableStock),
                "uniqueBuyers", buyersCount,
                "saleStart", String.valueOf(product.saleStart()),
                "saleEnd", String.valueOf(product.saleEnd())
        ));
    }
}
