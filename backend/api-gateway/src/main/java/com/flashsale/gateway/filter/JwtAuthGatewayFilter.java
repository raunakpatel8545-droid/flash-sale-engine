package com.flashsale.gateway.filter;

import com.flashsale.events.FlashSaleConstants;
import com.flashsale.gateway.security.HmacJwtService;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

/**
 * Validates Bearer JWT tokens at the API Gateway and injects verified X-User-Id downstream
 * to prevent user-identity spoofing on the 1-unit-per-user policy.
 */
@Component
public class JwtAuthGatewayFilter implements GlobalFilter, Ordered {

    private final HmacJwtService jwtService;
    private final Counter authRejectedCounter;

    @Value("${flashsale.security.jwt-enabled:false}")
    private boolean jwtRequired;

    public JwtAuthGatewayFilter(HmacJwtService jwtService, MeterRegistry meterRegistry) {
        this.jwtService = jwtService;
        this.authRejectedCounter = Counter.builder("flashsale.gateway.auth.rejected")
                .description("Checkout requests rejected due to missing or invalid JWT")
                .register(meterRegistry);
    }

    @Override
    public int getOrder() {
        return -25; // After CorrelationIdFilter (-30), before TokenBucketRateLimitFilter (-20)
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        String path = exchange.getRequest().getURI().getPath();
        HttpMethod method = exchange.getRequest().getMethod();

        if (!HttpMethod.POST.equals(method) || !path.startsWith("/api/v1/checkout/reserve")) {
            return chain.filter(exchange);
        }

        String authHeader = exchange.getRequest().getHeaders().getFirst(HttpHeaders.AUTHORIZATION);
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            String token = authHeader.substring(7).trim();
            Optional<String> subject = jwtService.verifyAndExtractSubject(token);
            if (subject.isEmpty()) {
                return unauthorized(exchange, "INVALID_JWT", "Bearer JWT signature invalid or expired.");
            }
            ServerHttpRequest mutated = exchange.getRequest().mutate()
                    .header(FlashSaleConstants.HEADER_USER_ID, subject.get())
                    .build();
            return chain.filter(exchange.mutate().request(mutated).build());
        }

        if (jwtRequired) {
            return unauthorized(exchange, "MISSING_JWT", "Authorization: Bearer <token> header is required.");
        }

        return chain.filter(exchange);
    }

    private Mono<Void> unauthorized(ServerWebExchange exchange, String code, String message) {
        authRejectedCounter.increment();
        exchange.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
        exchange.getResponse().getHeaders().setContentType(MediaType.APPLICATION_JSON);
        String payload = """
                {"success":false,"status":"%s","message":"%s"}
                """.formatted(code, message).trim();
        DataBuffer buffer = exchange.getResponse().bufferFactory()
                .wrap(payload.getBytes(StandardCharsets.UTF_8));
        return exchange.getResponse().writeWith(Mono.just(buffer));
    }
}
