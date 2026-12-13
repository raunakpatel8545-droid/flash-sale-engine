package com.flashsale.ordersaga.controller;

import com.flashsale.ordersaga.entity.OrderEntity;
import com.flashsale.ordersaga.entity.ProductEntity;
import com.flashsale.ordersaga.repository.OrderRepository;
import com.flashsale.ordersaga.repository.ProductRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Week-1 Synchronous MySQL Baseline Endpoint (SELECT ... FOR UPDATE).
 * Exists specifically to demonstrate thread-pool starvation and lock contention
 * under burst load compared to the Redis Lua + Kafka event-driven checkout path.
 */
@RestController
@RequestMapping("/api/v1/baseline")
public class BaselineCheckoutController {

    private final ProductRepository productRepository;
    private final OrderRepository orderRepository;

    public BaselineCheckoutController(ProductRepository productRepository, OrderRepository orderRepository) {
        this.productRepository = productRepository;
        this.orderRepository = orderRepository;
    }

    public record BaselineRequest(String productId, String userId) {
    }

    @PostMapping("/checkout")
    @Transactional
    public ResponseEntity<Map<String, Object>> synchronousCheckout(
            @RequestBody BaselineRequest request,
            @RequestHeader(value = "X-Idempotency-Key", required = false) String idempotencyKey) {

        long startNanos = System.nanoTime();
        String effectiveKey = idempotencyKey != null ? idempotencyKey : UUID.randomUUID().toString();

        ProductEntity product = productRepository.findByIdForUpdate(request.productId())
                .orElseThrow(() -> new IllegalArgumentException("Product not found: " + request.productId()));

        boolean alreadyBought = orderRepository.existsByUserIdAndProductIdAndStatusIn(
                request.userId(),
                request.productId(),
                List.of(OrderEntity.OrderStatus.RESERVED, OrderEntity.OrderStatus.CONFIRMED)
        );
        if (alreadyBought) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "success", false,
                    "status", "ALREADY_PURCHASED",
                    "latencyMs", elapsedMs(startNanos)
            ));
        }

        long activeOrders = orderRepository.countByProductIdAndStatusIn(
                request.productId(),
                List.of(OrderEntity.OrderStatus.RESERVED, OrderEntity.OrderStatus.CONFIRMED)
        );

        if (activeOrders >= product.getTotalStock()) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "success", false,
                    "status", "OUT_OF_STOCK",
                    "latencyMs", elapsedMs(startNanos)
            ));
        }

        UUID orderId = UUID.randomUUID();
        OrderEntity order = new OrderEntity(
                orderId,
                request.userId(),
                request.productId(),
                OrderEntity.OrderStatus.CONFIRMED,
                effectiveKey,
                Instant.now()
        );
        orderRepository.save(order);

        return ResponseEntity.ok(Map.of(
                "success", true,
                "status", "CONFIRMED",
                "orderId", orderId.toString(),
                "remainingStock", product.getTotalStock() - (activeOrders + 1),
                "latencyMs", elapsedMs(startNanos)
        ));
    }

    private double elapsedMs(long startNanos) {
        return Math.round(((System.nanoTime() - startNanos) / 1_000_000.0) * 100.0) / 100.0;
    }
}
