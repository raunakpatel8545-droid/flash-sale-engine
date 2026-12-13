-- Atomic Dual Token Bucket Rate Limiter (Per-IP & Per-User in 1 Redis RTT)
-- KEYS[1] = ip bucket key
-- KEYS[2] = user bucket key
-- ARGV[1] = ip_capacity
-- ARGV[2] = ip_refill_rate
-- ARGV[3] = user_capacity
-- ARGV[4] = user_refill_rate
-- ARGV[5] = now_ms
-- ARGV[6] = ttl_seconds
--
-- Returns: { allowed (1 or 0), remaining_user_tokens, retry_after_ms, reason_code (0=OK, 1=IP, 2=USER) }

local function take_token(key, capacity, refill_rate, now_ms, ttl_sec)
    local data = redis.call('HMGET', key, 'tokens', 'last_refill_ms')
    local tokens = tonumber(data[1])
    local last_refill_ms = tonumber(data[2])

    if tokens == nil or last_refill_ms == nil then
        tokens = capacity
        last_refill_ms = now_ms
    else
        local elapsed_ms = math.max(0, now_ms - last_refill_ms)
        local refilled = (elapsed_ms / 1000.0) * refill_rate
        tokens = math.min(capacity, tokens + refilled)
        last_refill_ms = now_ms
    end

    if tokens >= 1 then
        tokens = tokens - 1
        redis.call('HSET', key, 'tokens', tostring(tokens), 'last_refill_ms', tostring(last_refill_ms))
        redis.call('EXPIRE', key, ttl_sec)
        return 1, math.floor(tokens), 0
    else
        local retry_ms = math.ceil(((1 - tokens) / refill_rate) * 1000.0)
        redis.call('HSET', key, 'tokens', tostring(tokens), 'last_refill_ms', tostring(last_refill_ms))
        redis.call('EXPIRE', key, ttl_sec)
        return 0, 0, retry_ms
    end
end

local now_ms = tonumber(ARGV[5])
local ttl_sec = tonumber(ARGV[6])

local ip_ok, _, ip_retry = take_token(KEYS[1], tonumber(ARGV[1]), tonumber(ARGV[2]), now_ms, ttl_sec)
if ip_ok == 0 then
    return { 0, 0, ip_retry, 1 }
end

local user_ok, user_rem, user_retry = take_token(KEYS[2], tonumber(ARGV[3]), tonumber(ARGV[4]), now_ms, ttl_sec)
if user_ok == 0 then
    return { 0, 0, user_retry, 2 }
end

return { 1, user_rem, 0, 0 }
