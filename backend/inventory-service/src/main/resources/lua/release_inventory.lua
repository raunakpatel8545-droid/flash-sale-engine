-- Idempotent Saga Compensation Script
-- Releases a reserved unit back into Redis stock when a 10-minute hold expires or payment fails.
--
-- KEYS[1] = flash:stock:{productId}
-- KEYS[2] = flash:buyers:{productId}
-- KEYS[3] = flash:hold:{orderId}
-- KEYS[4] = flash:hold:meta:{orderId}
-- ARGV[1] = userId
--
-- Return values:
--   >= 0 : Stock successfully incremented (+1) and buyer slot freed
--   -1   : Already released or confirmed (no-op idempotency guard)

redis.call('DEL', KEYS[3])
local removedMeta = redis.call('DEL', KEYS[4])
if removedMeta == 0 then
    return -1
end

local newStock = redis.call('INCR', KEYS[1])
redis.call('SREM', KEYS[2], ARGV[1])

return newStock
