package com.phova.licenseload.user;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public final class UserDtos {
    private UserDtos() {}

    public record UserView(long id, String username, String displayName, Role role, boolean active, String planningName) {
        public static UserView of(AppUser u) {
            return new UserView(u.getId(), u.getUsername(), u.getDisplayName(), u.getRole(), u.isActive(), u.getPlanningName());
        }
    }

    public record UserRef(long id, String displayName) {
        public static UserRef of(AppUser u) { return new UserRef(u.getId(), u.getDisplayName()); }
    }

    public record CreateUser(
            @NotBlank @Size(max = 60) @Pattern(regexp = "[a-zA-Z0-9._-]+", message = "use letters, digits, dots, dashes or underscores") String username,
            @NotBlank @Size(max = 120) String displayName,
            @NotBlank @Size(min = 8, max = 100) String password,
            @NotNull Role role,
            @Size(max = 160) String planningName) {}

    public record UpdateUser(
            @Size(max = 120) String displayName,
            Role role,
            Boolean active,
            @Size(min = 8, max = 100) String password,
            @Size(max = 160) String planningName) {}
}
