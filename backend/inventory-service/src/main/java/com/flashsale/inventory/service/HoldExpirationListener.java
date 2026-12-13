package com.flashsale.inventory.service;

import com.flashsale.events.FlashSaleConstants;
import com.flashsale.events.OrderCompensationEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.data.redis.connection.Message;
import org.springframework.data.redis.connection.MessageListener;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/**
 * Listens for Redis keyspace TTL expiration events on flash:hold:{orderId}.
 * When a 10-minute payment window expires, triggers automated Saga stock rollback (+1)
 * and publishes OrderCompensationEvent so MySQL marks the order EXPIRED.
 */
@Component
public class HoldExpirationListener implements MessageListener {

    private static final Logger log = LoggerFactory.getLogger(HoldExpirationListener.class);
    private final InventoryReservationService reservationService;

    public HoldExpirationListener(@Lazy InventoryReservationService reservationService) {
        this.reservationService = reservationService;
    }

    @Override
    public void onMessage(Message message, byte[] pattern) {
        String expiredKey = new String(message.getBody(), StandardCharsets.UTF_8);
        if (!expiredKey.startsWith(FlashSaleConstants.REDIS_HOLD_KEY_PREFIX)) {
            return;
        }
        // Ignore meta key expirations
        if (expiredKey.startsWith(FlashSaleConstants.REDIS_HOLD_META_PREFIX)) {
            return;
        }

        String orderIdRaw = expiredKey.substring(FlashSaleConstants.REDIS_HOLD_KEY_PREFIX.length());
        try {
            UUID orderId = UUID.fromString(orderIdRaw);
            boolean rolledBack = reservationService.releaseHoldAndCompensate(
                    orderId,
                    OrderCompensationEvent.CompensationReason.HOLD_TTL_EXPIRED
            );
            if (rolledBack) {
                log.info("Auto-reclaimed expired hold for orderId={} after TTL expiration", orderId);
            }
        } catch (IllegalArgumentException ex) {
            log.debug("Ignoring non-UUID expired hold key: {}", expiredKey);
        }
    }
}
