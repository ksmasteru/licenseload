package com.phova.licenseload.auth;

import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.phova.licenseload.auth.AuthDtos.AuthResponse;
import com.phova.licenseload.auth.AuthDtos.LoginRequest;
import com.phova.licenseload.auth.AuthDtos.Tokens;
import com.phova.licenseload.common.ApiException;
import com.phova.licenseload.config.AppProperties;
import com.phova.licenseload.security.AuthUser;
import com.phova.licenseload.user.UserDtos.UserView;
import com.phova.licenseload.user.UserRepository;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    static final String COOKIE = "ll_refresh";

    private final AuthService auth;
    private final UserRepository users;
    private final AppProperties props;

    public AuthController(AuthService auth, UserRepository users, AppProperties props) {
        this.auth = auth;
        this.users = users;
        this.props = props;
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest body) {
        return withCookie(auth.login(body.username(), body.password()));
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthResponse> refresh(@CookieValue(name = COOKIE, required = false) String token) {
        return withCookie(auth.refresh(token));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@CookieValue(name = COOKIE, required = false) String token) {
        auth.logout(token);
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie("", 0).toString()).build();
    }

    @GetMapping("/me")
    public UserView me() {
        return users.findById(AuthUser.current().id()).map(UserView::of).orElseThrow(() -> ApiException.notFound("User"));
    }

    private ResponseEntity<AuthResponse> withCookie(Tokens tokens) {
        long maxAge = props.jwt().refreshTtl().toSeconds();
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, cookie(tokens.refreshToken(), maxAge).toString()).body(tokens.body());
    }

    private ResponseCookie cookie(String value, long maxAge) {
        return ResponseCookie.from(COOKIE, value)
                .httpOnly(true)
                .secure(props.cookie().secure())
                .sameSite(props.cookie().sameSite())
                .path("/api/auth")
                .maxAge(maxAge)
                .build();
    }
}
