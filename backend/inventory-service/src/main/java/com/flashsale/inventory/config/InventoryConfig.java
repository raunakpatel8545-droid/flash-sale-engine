package com.flashsale.inventory.config;

import com.flashsale.events.FlashSaleConstants;
import com.flashsale.inventory.service.HoldExpirationListener;
import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.data.redis.listener.PatternTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.scripting.support.ResourceScriptSource;

@Configuration
public class InventoryConfig {

    @Bean
    public DefaultRedisScript<Long> reserveInventoryScript() {
        DefaultRedisScript<Long> script = new DefaultRedisScript<>();
        script.setScriptSource(new ResourceScriptSource(new ClassPathResource("lua/reserve_inventory.lua")));
        script.setResultType(Long.class);
        return script;
    }

    @Bean
    public DefaultRedisScript<Long> releaseInventoryScript() {
        DefaultRedisScript<Long> script = new DefaultRedisScript<>();
        script.setScriptSource(new ResourceScriptSource(new ClassPathResource("lua/release_inventory.lua")));
        script.setResultType(Long.class);
        return script;
    }

    @Bean
    public RedisMessageListenerContainer redisKeyExpirationListenerContainer(
            RedisConnectionFactory connectionFactory,
            HoldExpirationListener holdExpirationListener) {
        RedisMessageListenerContainer container = new RedisMessageListenerContainer();
        container.setConnectionFactory(connectionFactory);
        container.addMessageListener(holdExpirationListener, new PatternTopic("__keyevent@*__:expired"));
        return container;
    }

    @Bean
    public NewTopic orderReservedTopic() {
        return TopicBuilder.name(FlashSaleConstants.TOPIC_ORDER_RESERVED)
                .partitions(6)
                .replicas(1)
                .build();
    }

    @Bean
    public NewTopic orderConfirmedTopic() {
        return TopicBuilder.name(FlashSaleConstants.TOPIC_ORDER_CONFIRMED)
                .partitions(6)
                .replicas(1)
                .build();
    }

    @Bean
    public NewTopic orderCompensationTopic() {
        return TopicBuilder.name(FlashSaleConstants.TOPIC_ORDER_COMPENSATION)
                .partitions(6)
                .replicas(1)
                .build();
    }

    @Bean
    public NewTopic orderReservedDlqTopic() {
        return TopicBuilder.name(FlashSaleConstants.TOPIC_ORDER_RESERVED_DLQ)
                .partitions(3)
                .replicas(1)
                .build();
    }
}
