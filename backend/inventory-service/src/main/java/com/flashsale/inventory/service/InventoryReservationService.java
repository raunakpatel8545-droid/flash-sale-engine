package com.flashsale.inventory.service;

import com.flashsale.events.FlashSaleConstants;
import com.flashsale.events.OrderCompensationEvent;
import com.flashsale.events.OrderConfirmedEvent;
import com.flashsale.events.OrderReservedEvent;
import com.flashsale.inventory.dto.ProductMetadata;
import com.flashsale.inventory.dto.ReserveResponse;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

@Service
public class InventoryReservationService {

    private static final Logger log = LoggerFactory.getLogger(InventoryReservationService.class);

    private final StringRedisTemplate redisTemplate;
    private final DefaultRedisScript<Long> reserveInventoryScript;
    private final DefaultRedisScript<Long> releaseInventoryScript;
    private final KafkaTemplate<String, Object> kafkaTemplate;
    private final InventoryWarmupService warmupService;

    private final Counter successCounter;
    private final Counter conflictOutOfStockCounter;
    private final Counter conflictAlreadyPurchasedCounter;
    private final Counter sagaRollbackCounter;
    private final Counter kafkaPublishFailureCounter;
    private final Timer reservationTimer;

    @Value("${flashsale.hold-ttl-seconds:600}")
    private long holdTtlSeconds;

    public InventoryReservationService(
            StringRedisTemplate redisTemplate,
            DefaultRedisScript<Long> reserveInventoryScript,
            DefaultRedisScript<Long> releaseInventoryScript,
            KafkaTemplate<String, Object> kafkaTemplate,
            InventoryWarmupService warmupService,
            MeterRegistry meterRegistry) {
        this.redisTemplate = redisTemplate;
        this.reserveInventoryScript = reserveInventoryScript;
        this.releaseInventoryScript = releaseInventoryScript;
        this.kafkaTemplate = kafkaTemplate;
        this.warmupService = warmupService;

        this.successCounter = Counter.builder("flashsale.reservations.success")
                .description("Successful atomic Redis Lua reservations")
                .register(meterRegistry);
        this.conflictOutOfStockCounter = Counter.builder("flashsale.reservations.conflict")
                .tag("reason", "OUT_OF_STOCK")
                .register(meterRegistry);
        this.conflictAlreadyPurchasedCounter = Counter.builder("flashsale.reservations.conflict")
                .tag("reason", "ALREADY_PURCHASED")
                .register(meterRegistry);
        this.sagaRollbackCounter = Counter.builder("flashsale.saga.rollbacks")
                .description("Inventory units reclaimed via Saga compensation")
                .register(meterRegistry);
        this.kafkaPublishFailureCounter = Counter.builder("flashsale.kafka.publish.failures")
                .description("Kafka OrderReservedEvent publish failures triggering Redis rollback")
                .register(meterRegistry);
        this.reservationTimer = Timer.builder("flashsale.reservations.latency")
                .publishPercentileHistogram()
                .publishPercentiles(0.5, 0.95, 0.99)
                .register(meterRegistry);
    }

    public ReserveResponse reserve(String productId, String userId, String idempotencyKey) {
        long startNanos = System.nanoTime();

        ProductMetadata product = warmupService.getCachedProductMetadata(productId);
        Instant now = Instant.now();

        if (product.saleStart() != null && now.isBefore(product.saleStart())) {
            double latencyMs = elapsedMs(startNanos);
            return new ReserveResponse(false, "SALE_NOT_STARTED", null, productId, userId,
                    product.price(), getCurrentStock(productId), 0, null, latencyMs,
                    "Flash sale has not started yet.");
        }
        if (product.saleEnd() != null && now.isAfter(product.saleEnd())) {
            double latencyMs = elapsedMs(startNanos);
            return new ReserveResponse(false, "SALE_ENDED", null, productId, userId,
                    product.price(), getCurrentStock(productId), 0, null, latencyMs,
                    "Flash sale window has closed.");
        }

        UUID orderId = UUID.randomUUID();
        String stockKey = FlashSaleConstants.REDIS_STOCK_KEY_PREFIX + productId;
        String buyersKey = FlashSaleConstants.REDIS_BUYERS_KEY_PREFIX + productId;
        String holdKey = FlashSaleConstants.REDIS_HOLD_KEY_PREFIX + orderId;
        String holdMetaKey = FlashSaleConstants.REDIS_HOLD_META_PREFIX + orderId;
        String holdPayload = productId + ":" + userId;
        long metaTtl = holdTtlSeconds + 300L;

        long luaStartNanos = System.nanoTime();
        Long scriptResult = redisTemplate.execute(
                reserveInventoryScript,
                List.of(stockKey, buyersKey, holdKey, holdMetaKey),
                userId,
                holdPayload,
                String.valueOf(holdTtlSeconds),
                String.valueOf(metaTtl)
        );
        reservationTimer.record(System.nanoTime() - luaStartNanos, TimeUnit.NANOSECONDS);

        double latencyMs = elapsedMs(startNanos);
        long result = scriptResult != null ? scriptResult : -1L;

        if (result == -2L) {
            conflictAlreadyPurchasedCounter.increment();
            return new ReserveResponse(false, "ALREADY_PURCHASED", null, productId, userId,
                    product.price(), getCurrentStock(productId), 0, null, latencyMs,
                    "Conflict: Strict 1-unit-per-user policy enforced.");
        }

        if (result < 0L) {
            conflictOutOfStockCounter.increment();
            return new ReserveResponse(false, "OUT_OF_STOCK", null, productId, userId,
                    product.price(), 0L, 0, null, latencyMs,
                    "Conflict: Inventory exhausted. Zero overselling guaranteed.");
        }

        Instant holdExpiresAt = now.plusSeconds(holdTtlSeconds);
        OrderReservedEvent event = new OrderReservedEvent(
                orderId,
                productId,
                userId,
                idempotencyKey,
                product.price(),
                result,
                now,
                holdExpiresAt
        );

        // Partition by productId to maintain per-product event ordering;
        // Compensate Redis immediately if Kafka publish fails so stock never leaks.
        var sendFuture = kafkaTemplate.send(FlashSaleConstants.TOPIC_ORDER_RESERVED, productId, event);
        if (sendFuture != null) {
            sendFuture.whenComplete((sendResult, ex) -> {
                if (ex != null) {
                    kafkaPublishFailureCounter.increment();
                    log.error("Kafka publish failed for orderId={}; rolling back Redis reservation: {}",
                            orderId, ex.getMessage());
                    rollbackRedisSlotOnly(orderId, productId, userId);
                }
            });
        }
        successCounter.increment();

        return new ReserveResponse(
                true,
                "RESERVED",
                orderId,
                productId,
                userId,
                product.price(),
                result,
                holdTtlSeconds,
                holdExpiresAt,
                latencyMs,
                "Unit reserved atomically in Redis; async order persistence queued to Kafka."
        );
    }

    public boolean confirmPayment(UUID orderId, String paymentReference) {
        String holdMetaKey = FlashSaleConstants.REDIS_HOLD_META_PREFIX + orderId;
        String holdKey = FlashSaleConstants.REDIS_HOLD_KEY_PREFIX + orderId;
        String payload = redisTemplate.opsForValue().get(holdMetaKey);
        if (payload == null) {
            return false;
        }
        String[] parts = payload.split(":", 2);
        if (parts.length < 2) {
            return false;
        }
        String productId = parts[0];
        String userId = parts[1];

        redisTemplate.delete(List.of(holdKey, holdMetaKey));

        OrderConfirmedEvent event = new OrderConfirmedEvent(
                orderId,
                productId,
                userId,
                paymentReference != null ? paymentReference : "PAY-" + orderId.toString().substring(0, 8).toUpperCase(),
                Instant.now()
        );
        kafkaTemplate.send(FlashSaleConstants.TOPIC_ORDER_CONFIRMED, productId, event);
        log.info("Order confirmed: orderId={}, productId={}, userId={}", orderId, productId, userId);
        return true;
    }

    public boolean releaseHoldAndCompensate(UUID orderId, OrderCompensationEvent.CompensationReason reason) {
        String holdMetaKey = FlashSaleConstants.REDIS_HOLD_META_PREFIX + orderId;
        String payload = redisTemplate.opsForValue().get(holdMetaKey);
        if (payload == null) {
            return false;
        }
        String[] parts = payload.split(":", 2);
        if (parts.length < 2) {
            return false;
        }
        String productId = parts[0];
        String userId = parts[1];
        return releaseHoldAndCompensate(orderId, productId, userId, reason);
    }

    public boolean releaseHoldAndCompensate(
            UUID orderId,
            String productId,
            String userId,
            OrderCompensationEvent.CompensationReason reason) {
        String stockKey = FlashSaleConstants.REDIS_STOCK_KEY_PREFIX + productId;
        String buyersKey = FlashSaleConstants.REDIS_BUYERS_KEY_PREFIX + productId;
        String holdKey = FlashSaleConstants.REDIS_HOLD_KEY_PREFIX + orderId;
        String holdMetaKey = FlashSaleConstants.REDIS_HOLD_META_PREFIX + orderId;

        Long releasedStock = redisTemplate.execute(
                releaseInventoryScript,
                List.of(stockKey, buyersKey, holdKey, holdMetaKey),
                userId
        );

        if (releasedStock == null || releasedStock < 0) {
            return false; // Already released or confirmed
        }

        sagaRollbackCounter.increment();
        OrderCompensationEvent event = new OrderCompensationEvent(
                orderId,
                productId,
                userId,
                reason,
                Instant.now()
        );
        kafkaTemplate.send(FlashSaleConstants.TOPIC_ORDER_COMPENSATION, productId, event);
        log.info("Saga rollback executed: orderId={}, productId={}, reason={}, restoredStock={}",
                orderId, productId, reason, releasedStock);
        return true;
    }

    /**
     * Executes idempotent Redis Lua rollback without emitting a Kafka compensation event
     * (used both on Kafka publish failure and when consuming sweeper compensation events).
     */
    public boolean rollbackRedisSlotOnly(UUID orderId, String productId, String userId) {
        String stockKey = FlashSaleConstants.REDIS_STOCK_KEY_PREFIX + productId;
        String buyersKey = FlashSaleConstants.REDIS_BUYERS_KEY_PREFIX + productId;
        String holdKey = FlashSaleConstants.REDIS_HOLD_KEY_PREFIX + orderId;
        String holdMetaKey = FlashSaleConstants.REDIS_HOLD_META_PREFIX + orderId;

        Long releasedStock = redisTemplate.execute(
                releaseInventoryScript,
                List.of(stockKey, buyersKey, holdKey, holdMetaKey),
                userId
        );
        if (releasedStock != null && releasedStock >= 0) {
            sagaRollbackCounter.increment();
            return true;
        }
        return false;
    }

    public long getCurrentStock(String productId) {
        String raw = redisTemplate.opsForValue().get(FlashSaleConstants.REDIS_STOCK_KEY_PREFIX + productId);
        return raw != null ? Long.parseLong(raw) : 0L;
    }

    public long getBuyerCount(String productId) {
        Long size = redisTemplate.opsForSet().size(FlashSaleConstants.REDIS_BUYERS_KEY_PREFIX + productId);
        return size != null ? size : 0L;
    }

    private double elapsedMs(long startNanos) {
        return Math.round(((System.nanoTime() - startNanos) / 1_000_000.0) * 100.0) / 100.0;
    }
}
