package com.flashsale.ordersaga.controller;

import com.flashsale.ordersaga.entity.OrderEntity;
import com.flashsale.ordersaga.repository.OrderRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/orders")
public class OrderQueryController {

    private final OrderRepository orderRepository;

    public OrderQueryController(OrderRepository orderRepository) {
        this.orderRepository = orderRepository;
    }

    @GetMapping
    public ResponseEntity<List<OrderEntity>> listOrders(
            @RequestParam(required = false) String productId,
            @RequestParam(required = false) OrderEntity.OrderStatus status,
            @RequestParam(defaultValue = "50") int limit) {

        int safeLimit = Math.min(Math.max(limit, 1), 200);
        PageRequest pageable = PageRequest.of(0, safeLimit);

        if (productId != null && !productId.isBlank() && status != null) {
            return ResponseEntity.ok(orderRepository.findByProductIdAndStatusOrderByCreatedAtDesc(productId, status, pageable));
        }
        if (productId != null && !productId.isBlank()) {
            return ResponseEntity.ok(orderRepository.findByProductIdOrderByCreatedAtDesc(productId, pageable));
        }
        return ResponseEntity.ok(orderRepository.findRecentOrders(pageable));
    }

    @GetMapping("/{orderId}")
    public ResponseEntity<OrderEntity> getOrder(@PathVariable String orderId) {
        return orderRepository.findById(orderId)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }
}
