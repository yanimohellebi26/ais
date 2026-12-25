package com.iem.backend.config;

import com.iem.backend.repository.RoleRepository;
import com.iem.backend.repository.UserRepository;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Refuses to start in production with a JWT secret published in this repository, and locks the
 * development accounts left in a database that was first used with the dev profile.
 */
@Slf4j
@Component
@Profile("prod")
public class ProductionGuard {

    /** Present in every sample secret of the repository (.env.example, application-dev.properties). */
    private static final String SAMPLE_MARKER = "change-me";

    private final RoleRepository roleRepository;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public ProductionGuard(
            @Value("${jwt.secret}") String jwtSecret,
            RoleRepository roleRepository,
            UserRepository userRepository,
            PasswordEncoder passwordEncoder
    ) {
        if (jwtSecret.isBlank() || jwtSecret.contains(SAMPLE_MARKER)) {
            throw new IllegalStateException(
                    "JWT_SECRET is empty or still has its sample value. Generate one with: openssl rand -base64 48");
        }
        this.roleRepository = roleRepository;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @PostConstruct
    void lockDevAccounts() {
        roleRepository.findAll().forEach(role ->
                userRepository.findByEmailIgnoreCase(DevApiKeyInitializer.emailFor(role))
                        .filter(user -> passwordEncoder.matches(DevApiKeyInitializer.DEV_PASSWORD, user.getPasswordHash()))
                        .ifPresent(user -> {
                            user.setPasswordHash(passwordEncoder.encode(UUID.randomUUID().toString()));
                            userRepository.save(user);
                            log.warn("Development account {} locked: its password is public", user.getEmail());
                        }));
    }
}
