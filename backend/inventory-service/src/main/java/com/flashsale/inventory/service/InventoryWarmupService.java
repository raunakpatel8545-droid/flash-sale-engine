package com.flashsale.inventory.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.flashsale.events.FlashSaleConstants;
import com.flashsale.inventory.dto.ProductMetadata;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Pre-Sale Warmup Service: loads exact inventory counts and catalog metadata
 * from MySQL into Redis RAM prior to sale launch.
 */
@Service
public class InventoryWarmupService {

    private static final Logger log = LoggerFactory.getLogger(InventoryWarmupService.class);
    public static final String REDIS_PRODUCT_META_PREFIX = "flash:product:";
    private static final long LOCAL_CACHE_TTL_MS = 30_000L;

    private record LocalCacheEntry(ProductMetadata metadata, long expiresAtMs) {
    }

    private final Map<String, LocalCacheEntry> localProductCache = new ConcurrentHashMap<>();
    private final JdbcTemplate jdbcTemplate;
    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;

    public InventoryWarmupService(
            JdbcTemplate jdbcTemplate,
            StringRedisTemplate redisTemplate,
            ObjectMapper objectMapper) {
        this.jdbcTemplate = jdbcTemplate;
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void warmUpOnStartupIfMissing() {
        try {
            List<String> productIds = jdbcTemplate.queryForList("SELECT id FROM products", String.class);
            for (String productId : productIds) {
                String stockKey = FlashSaleConstants.REDIS_STOCK_KEY_PREFIX + productId;
                if (Boolean.FALSE.equals(redisTemplate.hasKey(stockKey))) {
                    warmupProduct(productId, null, false);
                }
            }
        } catch (Exception ex) {
            log.warn("Startup warmup skipped or delayed: {}", ex.getMessage());
        }
    }

    public ProductMetadata warmupProduct(String productId, Integer overrideStock, boolean resetState) {
        ProductMetadata product = jdbcTemplate.queryForObject(
                "SELECT id, name, total_stock, price, sale_start, sale_end FROM products WHERE id = ?",
                (rs, rowNum) -> {
                    Timestamp startTs = rs.getTimestamp("sale_start");
                    Timestamp endTs = rs.getTimestamp("sale_end");
                    return new ProductMetadata(
                            rs.getString("id"),
                            rs.getString("name"),
                            rs.getInt("total_stock"),
                            rs.getBigDecimal("price"),
                            startTs != null ? startTs.toInstant() : null,
                            endTs != null ? endTs.toInstant() : null
                    );
                },
                productId
        );

        if (product == null) {
            throw new IllegalArgumentException("Product not found in MySQL: " + productId);
        }

        int targetStock = product.totalStock();
        if (overrideStock != null && overrideStock > 0) {
            jdbcTemplate.update("UPDATE products SET total_stock = ? WHERE id = ?", overrideStock, productId);
            targetStock = overrideStock;
            product = new ProductMetadata(
                    product.id(),
                    product.name(),
                    targetStock,
                    product.price(),
                    product.saleStart(),
                    product.saleEnd()
            );
        }

        if (resetState) {
            jdbcTemplate.update("DELETE FROM orders WHERE product_id = ?", productId);
            redisTemplate.delete(FlashSaleConstants.REDIS_BUYERS_KEY_PREFIX + productId);
            Set<String> idempKeys = redisTemplate.keys(FlashSaleConstants.REDIS_IDEMPOTENCY_PREFIX + "*");
            if (idempKeys != null && !idempKeys.isEmpty()) {
                redisTemplate.delete(idempKeys);
            }
            Set<String> holdKeys = redisTemplate.keys(FlashSaleConstants.REDIS_HOLD_KEY_PREFIX + "*");
            if (holdKeys != null && !holdKeys.isEmpty()) {
                redisTemplate.delete(holdKeys);
            }
        }

        String stockKey = FlashSaleConstants.REDIS_STOCK_KEY_PREFIX + productId;
        redisTemplate.opsForValue().set(stockKey, String.valueOf(targetStock));

        try {
            String metaJson = objectMapper.writeValueAsString(product);
            redisTemplate.opsForValue().set(REDIS_PRODUCT_META_PREFIX + productId, metaJson);
            localProductCache.put(productId, new LocalCacheEntry(product, System.currentTimeMillis() + LOCAL_CACHE_TTL_MS));
        } catch (Exception e) {
            throw new IllegalStateException("Failed to serialize product metadata", e);
        }

        log.info("Pre-sale warmup completed for productId={} with stock={}", productId, targetStock);
        return product;
    }

    public ProductMetadata getCachedProductMetadata(String productId) {
        long now = System.currentTimeMillis();
        LocalCacheEntry cached = localProductCache.get(productId);
        if (cached != null && now < cached.expiresAtMs()) {
            return cached.metadata();
        }
        String metaJson = redisTemplate.opsForValue().get(REDIS_PRODUCT_META_PREFIX + productId);
        if (metaJson == null) {
            return warmupProduct(productId, null, false);
        }
        try {
            ProductMetadata parsed = objectMapper.readValue(metaJson, ProductMetadata.class);
            localProductCache.put(productId, new LocalCacheEntry(parsed, now + LOCAL_CACHE_TTL_MS));
            return parsed;
        } catch (Exception e) {
            return warmupProduct(productId, null, false);
        }
    }
}
