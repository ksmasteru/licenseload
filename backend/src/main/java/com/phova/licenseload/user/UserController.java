package com.phova.licenseload.user;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.phova.licenseload.common.ApiException;
import com.phova.licenseload.security.AuthUser;
import com.phova.licenseload.user.UserDtos.CreateUser;
import com.phova.licenseload.user.UserDtos.UpdateUser;
import com.phova.licenseload.user.UserDtos.UserView;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/users")
@PreAuthorize("hasRole('ADMIN')")
public class UserController {
    private final UserRepository users;
    private final PasswordEncoder encoder;

    public UserController(UserRepository users, PasswordEncoder encoder) {
        this.users = users;
        this.encoder = encoder;
    }

    @GetMapping
    public List<UserView> list() {
        return users.findAllByOrderByDisplayNameAsc().stream().map(UserView::of).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public UserView create(@Valid @RequestBody CreateUser body) {
        if (users.findByUsernameIgnoreCase(body.username()).isPresent()) {
            throw ApiException.conflict("The username " + body.username() + " is already taken.");
        }
        var user = new AppUser(body.username().trim(), body.displayName().trim(), encoder.encode(body.password()), body.role());
        if (body.planningName() != null && !body.planningName().isBlank()) user.setPlanningName(body.planningName().trim());
        return UserView.of(users.save(user));
    }

    @PatchMapping("/{id}")
    @Transactional
    public UserView update(@PathVariable long id, @Valid @RequestBody UpdateUser body) {
        var user = users.findById(id).orElseThrow(() -> ApiException.notFound("User"));
        if (body.displayName() != null && !body.displayName().isBlank()) user.setDisplayName(body.displayName().trim());
        if (body.role() != null) user.setRole(body.role());
        if (body.active() != null) {
            if (!body.active() && user.getId().equals(AuthUser.current().id())) {
                throw ApiException.badRequest("You cannot deactivate your own account.");
            }
            user.setActive(body.active());
        }
        if (body.password() != null) user.setPasswordHash(encoder.encode(body.password()));
        if (body.planningName() != null) user.setPlanningName(body.planningName().isBlank() ? null : body.planningName().trim());
        return UserView.of(user);
    }
}
