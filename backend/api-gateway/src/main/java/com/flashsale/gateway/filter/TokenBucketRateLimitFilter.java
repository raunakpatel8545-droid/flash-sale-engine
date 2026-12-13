package com.flashsale.gateway.filter;

import com.flashsale.events.FlashSaleConstants;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.util.List;

/**
 * Edge Protection Filter: Enforces per-user and per-IP Token Bucket rate limiting
 * via atomic Redis Lua scripting on checkout endpoints.
 */
@Component
public class TokenBucketRateLimitFilter implements GlobalFilter, Ordered {

    private final ReactiveStringRedisTemplate redisTemplate;
    @SuppressWarnings("rawtypes")
    private final DefaultRedisScript<List> tokenBucketScript;
    private final Counter rateLimitRejectedCounter;

    @Value("${flashsale.ratelimit.user.capacity:5}")
    private int userCapacity;

    @Value("${flashsale.ratelimit.user.refill-per-sec:2}")
    private int userRefillRate;

    @Value("${flashsale.ratelimit.ip.capacity:50}")
    private int ipCapacity;

    @Value("${flashsale.ratelimit.ip.refill-per-sec:20}")
    private int ipRefillRate;

    @Value("${flashsale.ratelimit.enabled:true}")
    private boolean enabled;

    public TokenBucketRateLimitFilter(
            ReactiveStringRedisTemplate redisTemplate,
            @SuppressWarnings("rawtypes") DefaultRedisScript<List> tokenBucketScript,
            MeterRegistry meterRegistry) {
        this.redisTemplate = redisTemplate;
        this.tokenBucketScript = tokenBucketScript;
        this.rateLimitRejectedCounter = Counter.builder("flashsale.gateway.ratelimit.rejected")
                .description("Requests blocked by Token Bucket edge rate limiter")
                .register(meterRegistry);
    }

    @Override
    public int getOrder() {
        return -20; // Execute before Idempotency and Routing filters
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        if (!enabled) {
            return chain.filter(exchange);
        }

        String path = exchange.getRequest().getURI().getPath();
        HttpMethod method = exchange.getRequest().getMethod();
        // Enforce strict Token Bucket on checkout reserve mutations
        if (!HttpMethod.POST.equals(method) || !path.startsWith("/api/v1/checkout/reserve")) {
            return chain.filter(exchange);
        }

        String clientIp = resolveClientIp(exchange);
        String userId = exchange.getRequest().getHeaders().getFirst(FlashSaleConstants.HEADER_USER_ID);
        if (userId == null || userId.isBlank()) {
            userId = "anon:" + clientIp;
        }

        String ipBucketKey = FlashSaleConstants.REDIS_RATE_LIMIT_PREFIX + "ip:" + clientIp;
        String userBucketKey = FlashSaleConstants.REDIS_RATE_LIMIT_PREFIX + "user:" + userId;
        String nowMs = String.valueOf(System.currentTimeMillis());

        return redisTemplate.execute(
                        tokenBucketScript,
                        List.of(ipBucketKey, userBucketKey),
                        List.of(
                                String.valueOf(ipCapacity),
                                String.valueOf(ipRefillRate),
                                String.valueOf(userCapacity),
                                String.valueOf(userRefillRate),
                                nowMs,
                                "60"
                        ))
                .next()
                .map(result -> {
                    long allowed = toLong(result.get(0));
                    long remaining = toLong(result.get(1));
                    long retryAfterMs = toLong(result.get(2));
                    long reasonCode = result.size() > 3 ? toLong(result.get(3)) : 0L;
                    return new BucketDecision(allowed == 1L, remaining, retryAfterMs, reasonCode);
                })
                .defaultIfEmpty(new BucketDecision(true, userCapacity, 0L, 0L))
                .flatMap(decision -> {
                    if (!decision.allowed()) {
                        String reason = decision.reasonCode() == 1L
                                ? "IP_RATE_LIMIT_EXCEEDED"
                                : "USER_RATE_LIMIT_EXCEEDED";
                        return rejectTooManyRequests(exchange, reason, decision);
                    }
                    exchange.getResponse().getHeaders().set("X-RateLimit-Remaining",
                            String.valueOf(decision.remainingTokens()));
                    return chain.filter(exchange);
                });
    }

    private Mono<Void> rejectTooManyRequests(ServerWebExchange exchange, String reason, BucketDecision decision) {
        rateLimitRejectedCounter.increment();
        exchange.getResponse().setStatusCode(HttpStatus.TOO_MANY_REQUESTS);
        exchange.getResponse().getHeaders().setContentType(MediaType.APPLICATION_JSON);
        long retrySeconds = Math.max(1L, (long) Math.ceil(decision.retryAfterMs() / 1000.0));
        exchange.getResponse().getHeaders().set("Retry-After", String.valueOf(retrySeconds));
        exchange.getResponse().getHeaders().set("X-RateLimit-Remaining", "0");

        String payload = """
                {"success":false,"status":"RATE_LIMITED","reason":"%s","retryAfterMs":%d,"message":"Token bucket exhausted. Bot/burst traffic throttled at API Gateway."}
                """.formatted(reason, decision.retryAfterMs()).trim();

        DataBuffer buffer = exchange.getResponse().bufferFactory()
                .wrap(payload.getBytes(StandardCharsets.UTF_8));
        return exchange.getResponse().writeWith(Mono.just(buffer));
    }

    private String resolveClientIp(ServerWebExchange exchange) {
        String forwarded = exchange.getRequest().getHeaders().getFirst("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        if (exchange.getRequest().getRemoteAddress() != null
                && exchange.getRequest().getRemoteAddress().getAddress() != null) {
            return exchange.getRequest().getRemoteAddress().getAddress().getHostAddress();
        }
        return "127.0.0.1";
    }

    private long toLong(Object obj) {
        if (obj instanceof Number n) {
            return n.longValue();
        }
        return Long.parseLong(String.valueOf(obj));
    }

    private record BucketDecision(boolean allowed, long remainingTokens, long retryAfterMs, long reasonCode) {
    }
}
