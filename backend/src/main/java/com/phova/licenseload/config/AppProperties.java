package com.phova.licenseload.config;

import java.time.Duration;
import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("app")
public record AppProperties(
        Jwt jwt,
        Cookie cookie,
        Ingest ingest,
        Admin admin,
        Demo demo,
        double hoursPerDay,
        List<String> corsOrigins) {

    public record Jwt(String secret, Duration accessTtl, Duration refreshTtl) {}

    public record Cookie(boolean secure, String sameSite) {}

    public record Ingest(String baseUrl) {}

    public record Admin(String username, String password, String displayName) {}

    public record Demo(boolean enabled, String password) {}
}
