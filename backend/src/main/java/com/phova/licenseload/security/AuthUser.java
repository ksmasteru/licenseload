package com.phova.licenseload.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import com.phova.licenseload.common.ApiException;
import com.phova.licenseload.user.Role;

import org.springframework.http.HttpStatus;

/** The logged-in person, taken from the access token. */
public record AuthUser(long id, String username, String displayName, Role role) {

    public boolean isLeadOrAdmin() {
        return role == Role.LEAD || role == Role.ADMIN;
    }

    public static AuthUser current() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthUser user) {
            return user;
        }
        throw new ApiException(HttpStatus.UNAUTHORIZED, "Log in to continue.");
    }
}
