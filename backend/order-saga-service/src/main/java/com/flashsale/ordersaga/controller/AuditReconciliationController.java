package com.flashsale.ordersaga.controller;

import com.flashsale.ordersaga.entity.DlqEventEntity;
import com.flashsale.ordersaga.repository.DlqEventRepository;
import com.flashsale.ordersaga.service.InventoryReconciliationJob;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/audit")
public class AuditReconciliationController {

    private final InventoryReconciliationJob reconciliationJob;
    private final DlqEventRepository dlqEventRepository;

    public AuditReconciliationController(
            InventoryReconciliationJob reconciliationJob,
            DlqEventRepository dlqEventRepository) {
        this.reconciliationJob = reconciliationJob;
        this.dlqEventRepository = dlqEventRepository;
    }

    @GetMapping("/reconcile")
    public ResponseEntity<Map<String, Object>> reconcile(
            @RequestParam(defaultValue = "false") boolean heal) {
        List<InventoryReconciliationJob.ReconciliationReport> reports = reconciliationJob.reconcileAll(heal);
        boolean allHealthy = reports.stream().allMatch(InventoryReconciliationJob.ReconciliationReport::healthy);
        return ResponseEntity.ok(Map.of(
                "healthy", allHealthy,
                "healApplied", heal,
                "dlqCount", dlqEventRepository.count(),
                "products", reports
        ));
    }

    @GetMapping("/dlq")
    public ResponseEntity<List<DlqEventEntity>> listDlqEvents(@RequestParam(defaultValue = "50") int limit) {
        int safeLimit = Math.min(Math.max(limit, 1), 200);
        return ResponseEntity.ok(dlqEventRepository.findRecentDlqEvents(PageRequest.of(0, safeLimit)));
    }
}
