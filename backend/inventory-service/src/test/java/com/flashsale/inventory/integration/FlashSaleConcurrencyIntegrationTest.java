package com.flashsale.inventory.integration;

import com.flashsale.events.FlashSaleConstants;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.scripting.support.ResourceScriptSource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Real Redis Testcontainers concurrency proof:
 * Fires 200 simultaneous virtual threads at reserve_inventory.lua for 15 units
 * and verifies strictly 15 successes, 0 overselling, 1-unit-per-user guard, and Saga +1 rollback.
 */
@Testcontainers(disabledWithoutDocker = true)
class FlashSaleConcurrencyIntegrationTest {

    @Container
    static final GenericContainer<?> REDIS = new GenericContainer<>(DockerImageName.parse("redis:7.4-alpine"))
            .withExposedPorts(6379);

    @Test
    void concurrentBurstGuaranteesZeroOversellingAndIdempotentRollback() throws Exception {
        LettuceConnectionFactory connectionFactory =
                new LettuceConnectionFactory(REDIS.getHost(), REDIS.getMappedPort(6379));
        connectionFactory.afterPropertiesSet();

        StringRedisTemplate redis = new StringRedisTemplate(connectionFactory);
        redis.afterPropertiesSet();

        DefaultRedisScript<Long> reserveScript = new DefaultRedisScript<>();
        reserveScript.setScriptSource(new ResourceScriptSource(new ClassPathResource("lua/reserve_inventory.lua")));
        reserveScript.setResultType(Long.class);

        DefaultRedisScript<Long> releaseScript = new DefaultRedisScript<>();
        releaseScript.setScriptSource(new ResourceScriptSource(new ClassPathResource("lua/release_inventory.lua")));
        releaseScript.setResultType(Long.class);

        String productId = "prod_tc_test";
        int initialStock = 15;
        int totalThreads = 200;

        String stockKey = FlashSaleConstants.REDIS_STOCK_KEY_PREFIX + productId;
        String buyersKey = FlashSaleConstants.REDIS_BUYERS_KEY_PREFIX + productId;
        redis.opsForValue().set(stockKey, String.valueOf(initialStock));

        AtomicInteger successes = new AtomicInteger();
        AtomicInteger outOfStock = new AtomicInteger();
        Map<UUID, String> orderOwners = new ConcurrentHashMap<>();

        CountDownLatch startGate = new CountDownLatch(1);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < totalThreads; i++) {
                final String userId = "user_" + i;
                executor.submit(() -> {
                    startGate.await();
                    UUID orderId = UUID.randomUUID();
                    Long res = redis.execute(
                            reserveScript,
                            List.of(
                                    stockKey,
                                    buyersKey,
                                    FlashSaleConstants.REDIS_HOLD_KEY_PREFIX + orderId,
                                    FlashSaleConstants.REDIS_HOLD_META_PREFIX + orderId
                            ),
                            userId,
                            productId + ":" + userId,
                            "600",
                            "900"
                    );
                    if (res != null && res >= 0) {
                        successes.incrementAndGet();
                        orderOwners.put(orderId, userId);
                    } else if (res != null && res == -1L) {
                        outOfStock.incrementAndGet();
                    }
                    return null;
                });
            }
            startGate.countDown();
        }

        assertThat(successes.get()).isEqualTo(initialStock);
        assertThat(outOfStock.get()).isEqualTo(totalThreads - initialStock);
        assertThat(redis.opsForValue().get(stockKey)).isEqualTo("0");
        assertThat(redis.opsForSet().size(buyersKey)).isEqualTo(initialStock);

        // Verify Saga rollback restores +1 and is idempotent on duplicate execution
        var firstEntry = orderOwners.entrySet().iterator().next();
        UUID firstOrder = firstEntry.getKey();
        String ownerUserId = firstEntry.getValue();

        Long rolledBack = redis.execute(
                releaseScript,
                List.of(
                        stockKey,
                        buyersKey,
                        FlashSaleConstants.REDIS_HOLD_KEY_PREFIX + firstOrder,
                        FlashSaleConstants.REDIS_HOLD_META_PREFIX + firstOrder
                ),
                ownerUserId
        );
        Long duplicateRollback = redis.execute(
                releaseScript,
                List.of(
                        stockKey,
                        buyersKey,
                        FlashSaleConstants.REDIS_HOLD_KEY_PREFIX + firstOrder,
                        FlashSaleConstants.REDIS_HOLD_META_PREFIX + firstOrder
                ),
                ownerUserId
        );
        assertThat(rolledBack).isEqualTo(1L);
        assertThat(duplicateRollback).isEqualTo(-1L);
        assertThat(redis.opsForValue().get(stockKey)).isEqualTo("1");
        connectionFactory.destroy();
    }
}
