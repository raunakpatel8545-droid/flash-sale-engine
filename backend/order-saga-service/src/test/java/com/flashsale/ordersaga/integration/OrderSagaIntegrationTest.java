package com.flashsale.ordersaga.integration;

import com.flashsale.events.FlashSaleConstants;
import com.flashsale.events.OrderCompensationEvent;
import com.flashsale.events.OrderReservedEvent;
import com.flashsale.ordersaga.entity.OrderEntity;
import com.flashsale.ordersaga.repository.OrderRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.KafkaContainer;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

@SpringBootTest
@Testcontainers(disabledWithoutDocker = true)
class OrderSagaIntegrationTest {

    @Container
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>(DockerImageName.parse("mysql:8.4"))
            .withDatabaseName("flashsale")
            .withUsername("flashsale")
            .withPassword("flashsale123");

    @Container
    static final KafkaContainer KAFKA = new KafkaContainer(
            DockerImageName.parse("confluentinc/cp-kafka:7.6.1"));

    @Container
    static final GenericContainer<?> REDIS = new GenericContainer<>(DockerImageName.parse("redis:7.4-alpine"))
            .withExposedPorts(6379);

    @DynamicPropertySource
    static void registerProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
        registry.add("spring.datasource.username", MYSQL::getUsername);
        registry.add("spring.datasource.password", MYSQL::getPassword);
        registry.add("spring.kafka.bootstrap-servers", KAFKA::getBootstrapServers);
        registry.add("spring.data.redis.host", REDIS::getHost);
        registry.add("spring.data.redis.port", () -> REDIS.getMappedPort(6379));
        registry.add("management.zipkin.tracing.endpoint", () -> "http://localhost:9411/api/v2/spans");
    }

    @Autowired
    private KafkaTemplate<String, Object> kafkaTemplate;

    @Autowired
    private OrderRepository orderRepository;

    @Autowired
    private StringRedisTemplate redisTemplate;

    @Test
    void consumesReservedAndCompensationEventsIntoMysql() {
        redisTemplate.opsForValue().set(FlashSaleConstants.REDIS_STOCK_KEY_PREFIX + "prod_cyber_titan_x", "99");

        UUID orderId = UUID.randomUUID();
        OrderReservedEvent reserved = new OrderReservedEvent(
                orderId,
                "prod_cyber_titan_x",
                "tc_user_1",
                "tc_idemp_" + orderId,
                new BigDecimal("19999.00"),
                99L,
                Instant.now(),
                Instant.now().plusSeconds(600)
        );
        kafkaTemplate.send(FlashSaleConstants.TOPIC_ORDER_RESERVED, "prod_cyber_titan_x", reserved);

        await().atMost(Duration.ofSeconds(15)).untilAsserted(() -> {
            var order = orderRepository.findById(orderId.toString());
            assertThat(order).isPresent();
            assertThat(order.get().getStatus()).isEqualTo(OrderEntity.OrderStatus.RESERVED);
        });

        OrderCompensationEvent expired = new OrderCompensationEvent(
                orderId,
                "prod_cyber_titan_x",
                "tc_user_1",
                OrderCompensationEvent.CompensationReason.HOLD_TTL_EXPIRED,
                Instant.now()
        );
        kafkaTemplate.send(FlashSaleConstants.TOPIC_ORDER_COMPENSATION, "prod_cyber_titan_x", expired);

        await().atMost(Duration.ofSeconds(15)).untilAsserted(() -> {
            var order = orderRepository.findById(orderId.toString());
            assertThat(order).isPresent();
            assertThat(order.get().getStatus()).isEqualTo(OrderEntity.OrderStatus.EXPIRED);
        });
    }
}
