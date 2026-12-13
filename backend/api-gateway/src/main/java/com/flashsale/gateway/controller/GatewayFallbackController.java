package com.flashsale.gateway.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

import java.util.Map;

/**
 * Resilience4j Circuit Breaker fallback endpoints for graceful degradation.
 */
@RestController
@RequestMapping("/fallback")
public class GatewayFallbackController {

    @RequestMapping("/inventory")
    public Mono<ResponseEntity<Map<String, Object>>> inventoryFallback() {
        return Mono.just(ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of(
                "success", false,
                "status", "CIRCUIT_OPEN",
                "service", "inventory-service",
                "message", "Inventory service temporarily degraded; fast-fail circuit breaker active."
        )));
    }

    @RequestMapping("/orders")
    public Mono<ResponseEntity<Map<String, Object>>> ordersFallback() {
        return Mono.just(ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of(
                "success", false,
                "status", "CIRCUIT_OPEN",
                "service", "order-saga-service",
                "message", "Order query/audit service temporarily unavailable; circuit breaker active."
        )));
    }
}
