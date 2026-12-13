package com.flashsale.gateway.filter;

import com.flashsale.events.FlashSaleConstants;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.reactivestreams.Publisher;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.core.io.buffer.DataBufferFactory;
import org.springframework.core.io.buffer.DataBufferUtils;
import org.springframework.data.redis.core.ReactiveStringRedisTemplate;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpResponseDecorator;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.time.Duration;

/**
 * Validates X-Idempotency-Key on checkout reservation endpoints so duplicate network retries
 * return the original outcome without executing duplicate inventory decrements or creating duplicate orders.
 */
@Component
public class IdempotencyGatewayFilter implements GlobalFilter, Ordered {

    private static final String IN_PROGRESS_MARKER = "IN_PROGRESS";
    private static final String DONE_PREFIX = "DONE:";
    private static final Duration LOCK_TTL = Duration.ofSeconds(30);
    private static final Duration CACHE_TTL = Duration.ofHours(24);

    private final ReactiveStringRedisTemplate redisTemplate;
    private final Counter idempotencyReplayCounter;
    private final Counter idempotencyMissingCounter;

    public IdempotencyGatewayFilter(
            ReactiveStringRedisTemplate redisTemplate,
            MeterRegistry meterRegistry) {
        this.redisTemplate = redisTemplate;
        this.idempotencyReplayCounter = Counter.builder("flashsale.gateway.idempotency.replays")
                .description("Duplicate checkout requests served from Redis idempotency cache")
                .register(meterRegistry);
        this.idempotencyMissingCounter = Counter.builder("flashsale.gateway.idempotency.missing")
                .description("Checkout requests rejected due to missing X-Idempotency-Key")
                .register(meterRegistry);
    }

    @Override
    public int getOrder() {
        return -10; // Run after TokenBucketRateLimitFilter (-20) and before NettyRoutingFilter
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        String path = exchange.getRequest().getURI().getPath();
        HttpMethod method = exchange.getRequest().getMethod();

        if (!HttpMethod.POST.equals(method) || !path.startsWith("/api/v1/checkout/reserve")) {
            return chain.filter(exchange);
        }

        String idempotencyKey = exchange.getRequest().getHeaders().getFirst(FlashSaleConstants.HEADER_IDEMPOTENCY_KEY);
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            idempotencyMissingCounter.increment();
            return writeJsonError(
                    exchange,
                    HttpStatus.BAD_REQUEST,
                    "MISSING_IDEMPOTENCY_KEY",
                    "Header X-Idempotency-Key is required for checkout requests.");
        }

        String redisKey = FlashSaleConstants.REDIS_IDEMPOTENCY_PREFIX + idempotencyKey.trim();

        return redisTemplate.opsForValue()
                .setIfAbsent(redisKey, IN_PROGRESS_MARKER, LOCK_TTL)
                .flatMap(acquired -> {
                    if (Boolean.TRUE.equals(acquired)) {
                        return forwardAndCacheResponse(exchange, chain, redisKey);
                    }
                    return handleExistingIdempotencyEntry(exchange, redisKey);
                });
    }

    private Mono<Void> handleExistingIdempotencyEntry(ServerWebExchange exchange, String redisKey) {
        return redisTemplate.opsForValue().get(redisKey)
                .flatMap(cachedValue -> {
                    if (IN_PROGRESS_MARKER.equals(cachedValue)) {
                        return writeJsonError(
                                exchange,
                                HttpStatus.CONFLICT,
                                "IDEMPOTENCY_IN_FLIGHT",
                                "A request with this X-Idempotency-Key is currently being processed.");
                    }
                    if (cachedValue != null && cachedValue.startsWith(DONE_PREFIX)) {
                        idempotencyReplayCounter.increment();
                        String rest = cachedValue.substring(DONE_PREFIX.length());
                        int sep = rest.indexOf(':');
                        int statusCode = sep > 0 ? Integer.parseInt(rest.substring(0, sep)) : 202;
                        String body = sep > 0 ? rest.substring(sep + 1) : rest;

                        exchange.getResponse().setStatusCode(HttpStatusCode.valueOf(statusCode));
                        exchange.getResponse().getHeaders().setContentType(MediaType.APPLICATION_JSON);
                        exchange.getResponse().getHeaders().set("X-Idempotency-Replay", "true");

                        DataBuffer buffer = exchange.getResponse().bufferFactory()
                                .wrap(body.getBytes(StandardCharsets.UTF_8));
                        return exchange.getResponse().writeWith(Mono.just(buffer));
                    }
                    return writeJsonError(
                            exchange,
                            HttpStatus.CONFLICT,
                            "IDEMPOTENCY_CONFLICT",
                            "Duplicate X-Idempotency-Key detected.");
                })
                .switchIfEmpty(writeJsonError(
                        exchange,
                        HttpStatus.CONFLICT,
                        "IDEMPOTENCY_EXPIRED",
                        "Previous idempotency lock released; please retry with a fresh key."));
    }

    private Mono<Void> forwardAndCacheResponse(
            ServerWebExchange exchange,
            GatewayFilterChain chain,
            String redisKey) {

        DataBufferFactory bufferFactory = exchange.getResponse().bufferFactory();
        ServerHttpResponseDecorator decoratedResponse = new ServerHttpResponseDecorator(exchange.getResponse()) {
            @Override
            public Mono<Void> writeWith(Publisher<? extends DataBuffer> body) {
                if (body instanceof Flux<? extends DataBuffer> fluxBody) {
                    return super.writeWith(fluxBody.collectList().flatMap(dataBuffers -> {
                        DataBuffer joined = bufferFactory.join(dataBuffers);
                        byte[] content = new byte[joined.readableByteCount()];
                        joined.read(content);
                        DataBufferUtils.release(joined);

                        String responseBody = new String(content, StandardCharsets.UTF_8);
                        HttpStatusCode status = getStatusCode();
                        int statusCode = status != null ? status.value() : 200;

                        Mono<Boolean> cacheOp;
                        if (statusCode >= 500) {
                            // Release lock on transient 5xx so client retry can succeed
                            cacheOp = redisTemplate.delete(redisKey).map(cnt -> true);
                        } else {
                            String serialized = DONE_PREFIX + statusCode + ":" + responseBody;
                            cacheOp = redisTemplate.opsForValue().set(redisKey, serialized, CACHE_TTL);
                        }

                        return cacheOp.onErrorReturn(false)
                                .thenReturn(bufferFactory.wrap(content));
                    }));
                }
                return super.writeWith(body);
            }
        };

        return chain.filter(exchange.mutate().response(decoratedResponse).build())
                .onErrorResume(err -> redisTemplate.delete(redisKey).then(Mono.error(err)));
    }

    private Mono<Void> writeJsonError(
            ServerWebExchange exchange,
            HttpStatus status,
            String code,
            String message) {
        exchange.getResponse().setStatusCode(status);
        exchange.getResponse().getHeaders().setContentType(MediaType.APPLICATION_JSON);
        String payload = """
                {"success":false,"status":"%s","message":"%s"}
                """.formatted(code, message).trim();
        DataBuffer buffer = exchange.getResponse().bufferFactory()
                .wrap(payload.getBytes(StandardCharsets.UTF_8));
        return exchange.getResponse().writeWith(Mono.just(buffer));
    }
}
