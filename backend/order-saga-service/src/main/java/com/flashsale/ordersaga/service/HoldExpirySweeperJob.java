package com.flashsale.ordersaga.service;

import com.flashsale.events.FlashSaleConstants;
import com.flashsale.events.OrderCompensationEvent;
import com.flashsale.ordersaga.entity.OrderEntity;
import com.flashsale.ordersaga.repository.OrderRepository;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Crash-Safe Hold Expiry Sweeper.
 * Guarantees 100% inventory reclamation even if Redis Keyspace Expiration Pub/Sub
 * was missed during an inventory-service restart.
 */
@Service
public class HoldExpirySweeperJob {

    private static final Logger log = LoggerFactory.getLogger(HoldExpirySweeperJob.class);

    private final OrderRepository orderRepository;
    private final KafkaTemplate<String, Object> kafkaTemplate;
    private final Counter sweeperReclaimedCounter;

    @Value("${flashsale.hold-ttl-seconds:600}")
    private long holdTtlSeconds;

    public HoldExpirySweeperJob(
            OrderRepository orderRepository,
            KafkaTemplate<String, Object> kafkaTemplate,
            MeterRegistry meterRegistry) {
        this.orderRepository = orderRepository;
        this.kafkaTemplate = kafkaTemplate;
        this.sweeperReclaimedCounter = Counter.builder("flashsale.sweeper.reclaimed")
                .description("Expired holds reclaimed by MySQL backup sweeper")
                .register(meterRegistry);
    }

    @Scheduled(fixedDelayString = "${flashsale.sweeper.interval-ms:30000}")
    @Transactional
    public void sweepExpiredHolds() {
        Instant cutoff = Instant.now().minusSeconds(holdTtlSeconds + 15);
        List<OrderEntity> expiredOrders = orderRepository.findByStatusAndCreatedAtBefore(
                OrderEntity.OrderStatus.RESERVED,
                cutoff,
                PageRequest.of(0, 100)
        );

        for (OrderEntity order : expiredOrders) {
            order.setStatus(OrderEntity.OrderStatus.EXPIRED);
            orderRepository.save(order);
            sweeperReclaimedCounter.increment();

            OrderCompensationEvent event = new OrderCompensationEvent(
                    UUID.fromString(order.getOrderId()),
                    order.getProductId(),
                    order.getUserId(),
                    OrderCompensationEvent.CompensationReason.HOLD_TTL_EXPIRED,
                    Instant.now()
            );
            kafkaTemplate.send(FlashSaleConstants.TOPIC_ORDER_COMPENSATION, order.getProductId(), event);
            log.info("Sweeper expired stale RESERVED orderId={} productId={}", order.getOrderId(), order.getProductId());
        }
    }
}
