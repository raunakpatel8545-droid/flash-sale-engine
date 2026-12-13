package com.flashsale.ordersaga.consumer;

import com.flashsale.events.FlashSaleConstants;
import com.flashsale.events.OrderCompensationEvent;
import com.flashsale.events.OrderConfirmedEvent;
import com.flashsale.events.OrderReservedEvent;
import com.flashsale.ordersaga.entity.OrderEntity;
import com.flashsale.ordersaga.repository.OrderRepository;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Consumes Kafka order lifecycle events with MANUAL_IMMEDIATE offset commits.
 * Ensures at-least-once durable persistence into MySQL with idempotent upsert semantics.
 */
@Component
public class OrderEventConsumer {

    private static final Logger log = LoggerFactory.getLogger(OrderEventConsumer.class);

    private final OrderRepository orderRepository;
    private final Counter persistedCounter;
    private final Counter confirmedCounter;
    private final Counter compensatedCounter;

    public OrderEventConsumer(OrderRepository orderRepository, MeterRegistry meterRegistry) {
        this.orderRepository = orderRepository;
        this.persistedCounter = Counter.builder("flashsale.orders.persisted")
                .description("Orders persisted to MySQL with status RESERVED")
                .register(meterRegistry);
        this.confirmedCounter = Counter.builder("flashsale.orders.confirmed")
                .description("Orders updated to CONFIRMED in MySQL")
                .register(meterRegistry);
        this.compensatedCounter = Counter.builder("flashsale.orders.compensated")
                .description("Orders marked EXPIRED or CANCELLED via Saga compensation")
                .register(meterRegistry);
    }

    @KafkaListener(
            topics = FlashSaleConstants.TOPIC_ORDER_RESERVED,
            groupId = "order-saga-consumers",
            containerFactory = "kafkaListenerContainerFactory"
    )
    @Transactional
    public void onOrderReserved(OrderReservedEvent event, Acknowledgment ack) {
        String orderId = event.orderId().toString();

        if (orderRepository.existsById(orderId) || orderRepository.existsByIdempotencyKey(event.idempotencyKey())) {
            log.debug("Idempotent skip for already persisted orderId={} idempKey={}", orderId, event.idempotencyKey());
            ack.acknowledge();
            return;
        }

        try {
            OrderEntity entity = new OrderEntity(
                    event.orderId(),
                    event.userId(),
                    event.productId(),
                    OrderEntity.OrderStatus.RESERVED,
                    event.idempotencyKey(),
                    event.reservedAt()
            );
            orderRepository.save(entity);
            persistedCounter.increment();
            ack.acknowledge();
        } catch (DataIntegrityViolationException dupEx) {
            // Concurrent delivery of identical idempotency key; safe to acknowledge
            log.warn("Duplicate idempotency_key intercepted at MySQL UNIQUE constraint: {}", event.idempotencyKey());
            ack.acknowledge();
        }
    }

    @KafkaListener(
            topics = FlashSaleConstants.TOPIC_ORDER_CONFIRMED,
            groupId = "order-saga-consumers",
            containerFactory = "kafkaListenerContainerFactory"
    )
    @Transactional
    public void onOrderConfirmed(OrderConfirmedEvent event, Acknowledgment ack) {
        orderRepository.findById(event.orderId().toString()).ifPresent(order -> {
            if (order.getStatus() == OrderEntity.OrderStatus.RESERVED) {
                order.setStatus(OrderEntity.OrderStatus.CONFIRMED);
                orderRepository.save(order);
                confirmedCounter.increment();
            }
        });
        ack.acknowledge();
    }

    @KafkaListener(
            topics = FlashSaleConstants.TOPIC_ORDER_COMPENSATION,
            groupId = "order-saga-consumers",
            containerFactory = "kafkaListenerContainerFactory"
    )
    @Transactional
    public void onOrderCompensated(OrderCompensationEvent event, Acknowledgment ack) {
        orderRepository.findById(event.orderId().toString()).ifPresent(order -> {
            if (order.getStatus() == OrderEntity.OrderStatus.RESERVED) {
                OrderEntity.OrderStatus targetStatus =
                        event.reason() == OrderCompensationEvent.CompensationReason.HOLD_TTL_EXPIRED
                                ? OrderEntity.OrderStatus.EXPIRED
                                : OrderEntity.OrderStatus.CANCELLED;
                order.setStatus(targetStatus);
                orderRepository.save(order);
                compensatedCounter.increment();
                log.info("Order {} transitioned to {} ({})", order.getOrderId(), targetStatus, event.reason());
            }
        });
        ack.acknowledge();
    }
}
