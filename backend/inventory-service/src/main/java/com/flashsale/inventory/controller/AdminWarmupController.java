package com.flashsale.inventory.controller;

import com.flashsale.inventory.dto.ProductMetadata;
import com.flashsale.inventory.service.InventoryWarmupService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/admin/sales")
public class AdminWarmupController {

    private final InventoryWarmupService warmupService;

    public AdminWarmupController(InventoryWarmupService warmupService) {
        this.warmupService = warmupService;
    }

    @PostMapping("/{productId}/warmup")
    public ResponseEntity<Map<String, Object>> warmup(
            @PathVariable String productId,
            @RequestParam(required = false) Integer stock,
            @RequestParam(defaultValue = "false") boolean resetState) {
        ProductMetadata product = warmupService.warmupProduct(productId, stock, resetState);
        return ResponseEntity.ok(Map.of(
                "success", true,
                "productId", product.id(),
                "name", product.name(),
                "warmedStock", product.totalStock(),
                "resetState", resetState,
                "message", "Redis inventory pre-warmed from MySQL."
        ));
    }
}
