package com.flashsale.ordersaga.service;

import com.flashsale.events.FlashSaleConstants;
import com.flashsale.ordersaga.entity.OrderEntity;
import com.flashsale.ordersaga.entity.ProductEntity;
import com.flashsale.ordersaga.repository.OrderRepository;
import com.flashsale.ordersaga.repository.ProductRepository;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Scheduled DB-to-Redis Reconciliation Job.
 * Prevents cache drift if an unexpected node crash occurs before event persistence.
 */
@Service
public class InventoryReconciliationJob {

    private static final Logger log = LoggerFactory.getLogger(InventoryReconciliationJob.class);

    public record ReconciliationReport(
            String productId,
            String productName,
            int totalStock,
            long reservedOrders,
            long confirmedOrders,
            long expiredOrders,
            long cancelledOrders,
            long expectedRedisStock,
            long actualRedisStock,
            long drift,
            boolean repaired,
            boolean healthy,
            Instant checkedAt
    ) {
    }

    private final ProductRepository productRepository;
    private final OrderRepository orderRepository;
    private final StringRedisTemplate redisTemplate;
    private final Counter repairCounter;
    private final AtomicLong lastObservedDrift = new AtomicLong(0);

    @Value("${flashsale.reconciliation.auto-heal:false}")
    private boolean autoHeal;

    public InventoryReconciliationJob(
            ProductRepository productRepository,
            OrderRepository orderRepository,
            StringRedisTemplate redisTemplate,
            MeterRegistry meterRegistry) {
        this.productRepository = productRepository;
        this.orderRepository = orderRepository;
        this.redisTemplate = redisTemplate;
        this.repairCounter = Counter.builder("flashsale.reconciliation.repairs")
                .description("Number of Redis stock drifts repaired by DB reconciliation")
                .register(meterRegistry);
        meterRegistry.gauge("flashsale.reconciliation.drift", lastObservedDrift);
    }

    @Scheduled(fixedDelayString = "${flashsale.reconciliation.interval-ms:30000}")
    public void scheduledReconcile() {
        List<ReconciliationReport> reports = reconcileAll(autoHeal);
        for (ReconciliationReport report : reports) {
            if (!report.healthy()) {
                log.warn("Reconciliation drift detected for productId={}: expected={}, actual={}, drift={}, repaired={}",
                        report.productId(), report.expectedRedisStock(), report.actualRedisStock(),
                        report.drift(), report.repaired());
            }
        }
    }

    public List<ReconciliationReport> reconcileAll(boolean healIfDrifted) {
        List<ProductEntity> products = productRepository.findAll();
        long totalDrift = 0;

        List<ReconciliationReport> reports = new java.util.ArrayList<>();
        for (ProductEntity product : products) {
            String productId = product.getId();
            long reserved = orderRepository.countByProductIdAndStatus(productId, OrderEntity.OrderStatus.RESERVED);
            long confirmed = orderRepository.countByProductIdAndStatus(productId, OrderEntity.OrderStatus.CONFIRMED);
            long expired = orderRepository.countByProductIdAndStatus(productId, OrderEntity.OrderStatus.EXPIRED);
            long cancelled = orderRepository.countByProductIdAndStatus(productId, OrderEntity.OrderStatus.CANCELLED);

            long activeOrders = reserved + confirmed;
            long expectedRedisStock = Math.max(0L, product.getTotalStock() - activeOrders);

            String stockKey = FlashSaleConstants.REDIS_STOCK_KEY_PREFIX + productId;
            String rawRedis = redisTemplate.opsForValue().get(stockKey);
            long actualRedisStock = rawRedis != null ? Long.parseLong(rawRedis) : 0L;

            long drift = actualRedisStock - expectedRedisStock;
            totalDrift += Math.abs(drift);

            boolean repaired = false;
            if (drift != 0 && healIfDrifted) {
                redisTemplate.opsForValue().set(stockKey, String.valueOf(expectedRedisStock));
                repairCounter.increment();
                repaired = true;
            }

            boolean healthy = (drift == 0) && (activeOrders <= product.getTotalStock());
            reports.add(new ReconciliationReport(
                    productId,
                    product.getName(),
                    product.getTotalStock(),
                    reserved,
                    confirmed,
                    expired,
                    cancelled,
                    expectedRedisStock,
                    actualRedisStock,
                    drift,
                    repaired,
                    healthy,
                    Instant.now()
            ));
        }

        lastObservedDrift.set(totalDrift);
        return reports;
    }
}
