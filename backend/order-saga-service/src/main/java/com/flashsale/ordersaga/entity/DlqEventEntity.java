package com.flashsale.ordersaga.entity;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "dlq_events")
public class DlqEventEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "source_topic", length = 128, nullable = false)
    private String sourceTopic;

    @Column(name = "partition_id", nullable = false)
    private int partitionId;

    @Column(name = "offset_value", nullable = false)
    private long offsetValue;

    @Column(name = "payload", columnDefinition = "TEXT", nullable = false)
    private String payload;

    @Column(name = "error_reason", length = 512)
    private String errorReason;

    @Column(name = "received_at", nullable = false)
    private Instant receivedAt;

    protected DlqEventEntity() {
    }

    public DlqEventEntity(String sourceTopic, int partitionId, long offsetValue, String payload, String errorReason, Instant receivedAt) {
        this.sourceTopic = sourceTopic;
        this.partitionId = partitionId;
        this.offsetValue = offsetValue;
        this.payload = payload;
        this.errorReason = errorReason;
        this.receivedAt = receivedAt;
    }

    public Long getId() {
        return id;
    }

    public String getSourceTopic() {
        return sourceTopic;
    }

    public int getPartitionId() {
        return partitionId;
    }

    public long getOffsetValue() {
        return offsetValue;
    }

    public String getPayload() {
        return payload;
    }

    public String getErrorReason() {
        return errorReason;
    }

    public Instant getReceivedAt() {
        return receivedAt;
    }
}
