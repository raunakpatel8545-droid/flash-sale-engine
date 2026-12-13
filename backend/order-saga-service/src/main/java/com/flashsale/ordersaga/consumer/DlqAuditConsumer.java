package com.flashsale.ordersaga.consumer;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.flashsale.events.FlashSaleConstants;
import com.flashsale.ordersaga.entity.DlqEventEntity;
import com.flashsale.ordersaga.repository.DlqEventRepository;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.time.Instant;

/**
 * Persists Dead-Letter-Queue messages into MySQL dlq_events for operational visibility & replay.
 */
@Component
public class DlqAuditConsumer {

    private static final Logger log = LoggerFactory.getLogger(DlqAuditConsumer.class);
    private final DlqEventRepository dlqEventRepository;
    private final ObjectMapper objectMapper;

    public DlqAuditConsumer(DlqEventRepository dlqEventRepository, ObjectMapper objectMapper) {
        this.dlqEventRepository = dlqEventRepository;
        this.objectMapper = objectMapper;
    }

    @KafkaListener(
            topics = FlashSaleConstants.TOPIC_ORDER_RESERVED_DLQ,
            groupId = "order-saga-dlq-auditor",
            containerFactory = "kafkaListenerContainerFactory"
    )
    public void onDeadLetter(ConsumerRecord<String, Object> record, Acknowledgment ack) {
        String payload;
        try {
            payload = record.value() instanceof String s ? s : objectMapper.writeValueAsString(record.value());
        } catch (Exception e) {
            payload = String.valueOf(record.value());
        }

        var exceptionHeader = record.headers().lastHeader("kafka_dlt-exception-message");
        String reason = exceptionHeader != null
                ? new String(exceptionHeader.value(), StandardCharsets.UTF_8)
                : "Retry exhaustion";

        if (reason.length() > 500) {
            reason = reason.substring(0, 500);
        }

        dlqEventRepository.save(new DlqEventEntity(
                record.topic(),
                record.partition(),
                record.offset(),
                payload,
                reason,
                Instant.now()
        ));
        log.warn("DLQ event persisted from topic={} partition={} offset={}", record.topic(), record.partition(), record.offset());
        ack.acknowledge();
    }
}
