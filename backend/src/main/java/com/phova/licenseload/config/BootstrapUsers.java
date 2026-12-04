package com.phova.licenseload.config;

import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.phova.licenseload.user.AppUser;
import com.phova.licenseload.user.Role;
import com.phova.licenseload.user.UserRepository;

/** Creates the first admin from environment variables, and optional demo engineers. */
@Component
public class BootstrapUsers implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(BootstrapUsers.class);

    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final AppProperties props;
    private final ReferenceData reference;

    public BootstrapUsers(UserRepository users, PasswordEncoder encoder, AppProperties props, ReferenceData reference) {
        this.users = users;
        this.encoder = encoder;
        this.props = props;
        this.reference = reference;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        var admin = props.admin();
        if (users.count() == 0) {
            if (admin.password() == null || admin.password().length() < 10) {
                log.warn("No users exist and ADMIN_PASSWORD is not set (10+ characters). Nobody can log in yet.");
            } else {
                users.save(new AppUser(admin.username(), admin.displayName(), encoder.encode(admin.password()), Role.ADMIN));
                log.info("Created admin user '{}'", admin.username());
            }
        }
        var demo = props.demo();
        if (demo != null && demo.enabled() && demo.password() != null && demo.password().length() >= 8) {
            for (Map.Entry<String, String> e : reference.team().entrySet()) {
                String username = e.getKey().toLowerCase().replace("-", "");
                if (users.findByUsernameIgnoreCase(username).isEmpty()) {
                    users.save(new AppUser(username, e.getValue(), encoder.encode(demo.password()), Role.ENGINEER));
                }
            }
            log.info("Demo engineers available (usernames e001 to e00{})", reference.team().size());
        }
    }
}
