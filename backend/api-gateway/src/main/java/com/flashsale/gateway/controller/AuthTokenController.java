package com.flashsale.gateway.controller;

import com.flashsale.gateway.security.HmacJwtService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthTokenController {

    private final HmacJwtService jwtService;

    public AuthTokenController(HmacJwtService jwtService) {
        this.jwtService = jwtService;
    }

    public record TokenRequest(String userId) {
    }

    @PostMapping("/token")
    public ResponseEntity<Map<String, Object>> issueToken(@RequestBody TokenRequest request) {
        String userId = (request != null && request.userId() != null && !request.userId().isBlank())
                ? request.userId().trim()
                : "user_" + System.currentTimeMillis();
        String token = jwtService.issueToken(userId, 3600);
        return ResponseEntity.ok(Map.of(
                "tokenType", "Bearer",
                "userId", userId,
                "expiresInSeconds", 3600,
                "accessToken", token
        ));
    }
}
