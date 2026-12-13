package com.flashsale.inventory.service;

import com.flashsale.events.FlashSaleConstants;
import com.flashsale.events.OrderCompensationEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

/**
 * Backup compensation listener: ensures Redis stock is reclaimed even if
 * the MySQL HoldExpirySweeperJob triggered compensation after an inventory-service restart.
 * Idempotent via release_inventory.lua (no-op if HoldExpirationListener already reclaimed it).
 */
@Component
public class CompensationRedisSyncListener {

    private static final Logger log = LoggerFactory.getLogger(CompensationRedisSyncListener.class);
    private final InventoryReservationService reservationService;

    public CompensationRedisSyncListener(InventoryReservationService reservationService) {
        this.reservationService = reservationService;
    }

    @KafkaListener(
            topics = FlashSaleConstants.TOPIC_ORDER_COMPENSATION,
            groupId = "inventory-compensation-sync"
    )
    public void onCompensationEvent(OrderCompensationEvent event) {
        boolean reclaimed = reservationService.rollbackRedisSlotOnly(
                event.orderId(),
                event.productId(),
                event.userId()
        );
        if (reclaimed) {
            log.info("Backup Kafka compensation listener reclaimed Redis slot for orderId={} ({})",
                    event.orderId(), event.reason());
        }
    }
}
