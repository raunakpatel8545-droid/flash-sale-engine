package com.flashsale.inventory.service;

import com.flashsale.events.FlashSaleConstants;
import com.flashsale.events.OrderCompensationEvent;
import com.flashsale.events.OrderReservedEvent;
import com.flashsale.inventory.dto.ProductMetadata;
import com.flashsale.inventory.dto.ReserveResponse;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class InventoryReservationServiceTest {

    @Mock
    private StringRedisTemplate redisTemplate;
    @Mock
    private ValueOperations<String, String> valueOperations;
    @Mock
    private DefaultRedisScript<Long> reserveScript;
    @Mock
    private DefaultRedisScript<Long> releaseScript;
    @Mock
    private KafkaTemplate<String, Object> kafkaTemplate;
    @Mock
    private InventoryWarmupService warmupService;

    private InventoryReservationService service;

    @BeforeEach
    void setUp() {
        service = new InventoryReservationService(
                redisTemplate,
                reserveScript,
                releaseScript,
                kafkaTemplate,
                warmupService,
                new SimpleMeterRegistry()
        );
        ReflectionTestUtils.setField(service, "holdTtlSeconds", 600L);
    }

    private void stubActiveProduct() {
        when(warmupService.getCachedProductMetadata("prod_cyber_titan_x"))
                .thenReturn(new ProductMetadata(
                        "prod_cyber_titan_x",
                        "Quantum Titan X",
                        100,
                        new BigDecimal("19999.00"),
                        Instant.now().minusSeconds(3600),
                        Instant.now().plusSeconds(3600)
                ));
    }

    @Test
    void reserveSucceedsAndPublishesKafkaEvent() {
        stubActiveProduct();
        when(redisTemplate.execute(eq(reserveScript), anyList(), any(), any(), any(), any()))
                .thenReturn(99L);

        ReserveResponse response = service.reserve("prod_cyber_titan_x", "user_1", "idemp_1");

        assertThat(response.success()).isTrue();
        assertThat(response.status()).isEqualTo("RESERVED");
        assertThat(response.remainingStock()).isEqualTo(99L);
        assertThat(response.holdExpiresInSeconds()).isEqualTo(600L);

        ArgumentCaptor<OrderReservedEvent> eventCaptor = ArgumentCaptor.forClass(OrderReservedEvent.class);
        verify(kafkaTemplate).send(eq(FlashSaleConstants.TOPIC_ORDER_RESERVED), eq("prod_cyber_titan_x"), eventCaptor.capture());
        assertThat(eventCaptor.getValue().userId()).isEqualTo("user_1");
        assertThat(eventCaptor.getValue().idempotencyKey()).isEqualTo("idemp_1");
    }

    @Test
    void reserveRejectsWhenOutOfStockWithoutCallingKafka() {
        stubActiveProduct();
        when(redisTemplate.execute(eq(reserveScript), anyList(), any(), any(), any(), any()))
                .thenReturn(-1L);

        ReserveResponse response = service.reserve("prod_cyber_titan_x", "user_2", "idemp_2");

        assertThat(response.success()).isFalse();
        assertThat(response.status()).isEqualTo("OUT_OF_STOCK");
        verifyNoInteractions(kafkaTemplate);
    }

    @Test
    void reserveEnforcesOneUnitPerUserPolicy() {
        stubActiveProduct();
        when(redisTemplate.execute(eq(reserveScript), anyList(), any(), any(), any(), any()))
                .thenReturn(-2L);
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        when(valueOperations.get(FlashSaleConstants.REDIS_STOCK_KEY_PREFIX + "prod_cyber_titan_x"))
                .thenReturn("42");

        ReserveResponse response = service.reserve("prod_cyber_titan_x", "user_1", "idemp_3");

        assertThat(response.success()).isFalse();
        assertThat(response.status()).isEqualTo("ALREADY_PURCHASED");
        verifyNoInteractions(kafkaTemplate);
    }

    @Test
    void sagaCompensationPublishesEventWhenHoldReleased() {
        UUID orderId = UUID.randomUUID();
        when(redisTemplate.execute(eq(releaseScript), anyList(), eq("user_1"))).thenReturn(50L);

        boolean released = service.releaseHoldAndCompensate(
                orderId,
                "prod_cyber_titan_x",
                "user_1",
                OrderCompensationEvent.CompensationReason.HOLD_TTL_EXPIRED
        );

        assertThat(released).isTrue();
        verify(kafkaTemplate).send(eq(FlashSaleConstants.TOPIC_ORDER_COMPENSATION), eq("prod_cyber_titan_x"), any(OrderCompensationEvent.class));
    }
}
