package com.phova.licenseload.auth;

import com.phova.licenseload.user.UserDtos.UserView;

import jakarta.validation.constraints.NotBlank;

public final class AuthDtos {
    private AuthDtos() {}

    public record LoginRequest(@NotBlank String username, @NotBlank String password) {}

    public record AuthResponse(String accessToken, long expiresIn, UserView user) {}

    /** What the service hands to the controller: the response body plus the new refresh token for the cookie. */
    public record Tokens(AuthResponse body, String refreshToken) {}
}
