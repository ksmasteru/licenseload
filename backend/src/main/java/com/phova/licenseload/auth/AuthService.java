package com.phova.licenseload.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.phova.licenseload.auth.AuthDtos.AuthResponse;
import com.phova.licenseload.auth.AuthDtos.Tokens;
import com.phova.licenseload.common.ApiException;
import com.phova.licenseload.config.AppProperties;
import com.phova.licenseload.security.JwtService;
import com.phova.licenseload.user.AppUser;
import com.phova.licenseload.user.UserDtos.UserView;
import com.phova.licenseload.user.UserRepository;

/**
 * Login and refresh token rotation. Each refresh replaces the token; presenting a token that was
 * already replaced means it leaked, so the whole login (token family) is revoked.
 */
@Service
public class AuthService {
    private static final SecureRandom RANDOM = new SecureRandom();

    private final UserRepository users;
    private final RefreshTokenRepository tokens;
    private final PasswordEncoder encoder;
    private final JwtService jwt;
    private final AppProperties props;
    private final Clock clock;

    public AuthService(UserRepository users, RefreshTokenRepository tokens, PasswordEncoder encoder, JwtService jwt,
                       AppProperties props, Clock clock) {
        this.users = users;
        this.tokens = tokens;
        this.encoder = encoder;
        this.jwt = jwt;
        this.props = props;
        this.clock = clock;
    }

    @Transactional
    public Tokens login(String username, String password) {
        AppUser user = users.findByUsernameIgnoreCase(username.trim())
                .filter(AppUser::isActive)
                .filter(u -> encoder.matches(password, u.getPasswordHash()))
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "The username or password is wrong."));
        return issue(user, UUID.randomUUID()).tokens();
    }

    @Transactional(noRollbackFor = ApiException.class)
    public Tokens refresh(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) throw expired();
        RefreshToken current = tokens.findByTokenHash(hash(rawToken)).orElseThrow(this::expired);
        Instant now = clock.instant();
        if (current.getRevokedAt() != null) {
            tokens.revokeFamily(current.getFamilyId(), now);
            throw expired();
        }
        if (current.getExpiresAt().isBefore(now) || !current.getUser().isActive()) throw expired();
        Issued next = issue(current.getUser(), current.getFamilyId());
        current.revoke(now, next.stored().getId());
        return next.tokens();
    }

    @Transactional
    public void logout(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) return;
        tokens.findByTokenHash(hash(rawToken)).ifPresent(t -> tokens.revokeFamily(t.getFamilyId(), clock.instant()));
    }

    private record Issued(Tokens tokens, RefreshToken stored) {}

    private Issued issue(AppUser user, UUID family) {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String raw = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant now = clock.instant();
        RefreshToken stored = tokens.save(new RefreshToken(user, hash(raw), family, now, now.plus(props.jwt().refreshTtl())));
        var body = new AuthResponse(jwt.issue(user), jwt.accessTtlSeconds(), UserView.of(user));
        return new Issued(new Tokens(body, raw), stored);
    }

    private ApiException expired() {
        return new ApiException(HttpStatus.UNAUTHORIZED, "Your session has ended. Log in again.");
    }

    static String hash(String raw) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(d);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
