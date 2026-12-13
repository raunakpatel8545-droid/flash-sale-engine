package com.flashsale.ordersaga.consumer;

import com.flashsale.events.OrderCompensationEvent;
import com.flashsale.events.OrderReservedEvent;
import com.flashsale.ordersaga.entity.OrderEntity;
import com.flashsale.ordersaga.repository.OrderRepository;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.kafka.support.Acknowledgment;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class OrderEventConsumerTest {

    @Mock
    private OrderRepository orderRepository;
    @Mock
    private Acknowledgment acknowledgment;

    private OrderEventConsumer consumer;

    @BeforeEach
    void setUp() {
        consumer = new OrderEventConsumer(orderRepository, new SimpleMeterRegistry());
    }

    @Test
    void persistsReservedOrderAndAcknowledgesManually() {
        UUID orderId = UUID.randomUUID();
        OrderReservedEvent event = new OrderReservedEvent(
                orderId,
                "prod_cyber_titan_x",
                "user_1",
                "idemp_1",
                new BigDecimal("19999.00"),
                99,
                Instant.now(),
                Instant.now().plusSeconds(600)
        );

        when(orderRepository.existsById(orderId.toString())).thenReturn(false);
        when(orderRepository.existsByIdempotencyKey("idemp_1")).thenReturn(false);

        consumer.onOrderReserved(event, acknowledgment);

        ArgumentCaptor<OrderEntity> captor = ArgumentCaptor.forClass(OrderEntity.class);
        verify(orderRepository).save(captor.capture());
        assertThat(captor.getValue().getStatus()).isEqualTo(OrderEntity.OrderStatus.RESERVED);
        verify(acknowledgment).acknowledge();
    }

    @Test
    void marksOrderExpiredOnHoldTtlCompensationEvent() {
        UUID orderId = UUID.randomUUID();
        OrderEntity existing = new OrderEntity(
                orderId,
                "user_1",
                "prod_cyber_titan_x",
                OrderEntity.OrderStatus.RESERVED,
                "idemp_1",
                Instant.now()
        );
        when(orderRepository.findById(orderId.toString())).thenReturn(Optional.of(existing));

        OrderCompensationEvent event = new OrderCompensationEvent(
                orderId,
                "prod_cyber_titan_x",
                "user_1",
                OrderCompensationEvent.CompensationReason.HOLD_TTL_EXPIRED,
                Instant.now()
        );

        consumer.onOrderCompensated(event, acknowledgment);

        assertThat(existing.getStatus()).isEqualTo(OrderEntity.OrderStatus.EXPIRED);
        verify(orderRepository).save(existing);
        verify(acknowledgment).acknowledge();
    }
}
