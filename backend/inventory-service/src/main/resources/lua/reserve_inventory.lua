-- Atomic Flash-Sale Reservation Script
-- Guarantees zero overselling and strict one-unit-per-user policy in a single thread-safe Redis operation.
--
-- KEYS[1] = flash:stock:{productId}
-- KEYS[2] = flash:buyers:{productId}
-- KEYS[3] = flash:hold:{orderId}
-- KEYS[4] = flash:hold:meta:{orderId}
-- ARGV[1] = userId
-- ARGV[2] = holdPayload ("productId:userId")
-- ARGV[3] = holdTtlSeconds (600)
-- ARGV[4] = metaTtlSeconds (900)
--
-- Return values:
--   >= 0 : Success! Remaining stock after decrement
--   -1   : Out of stock (stock <= 0 or not warmed up)
--   -2   : User already purchased / holds a unit (1-unit-per-user violated)

if redis.call('SISMEMBER', KEYS[2], ARGV[1]) == 1 then
    return -2
end

local stockRaw = redis.call('GET', KEYS[1])
if not stockRaw then
    return -1
end

local stock = tonumber(stockRaw)
if not stock or stock <= 0 then
    return -1
end

local remaining = redis.call('DECR', KEYS[1])
redis.call('SADD', KEYS[2], ARGV[1])
redis.call('SET', KEYS[3], ARGV[2], 'EX', tonumber(ARGV[3]))
redis.call('SET', KEYS[4], ARGV[2], 'EX', tonumber(ARGV[4]))

return remaining
