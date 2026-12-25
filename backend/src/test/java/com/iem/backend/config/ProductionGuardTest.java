package com.iem.backend.config;

import com.iem.backend.entity.Role;
import com.iem.backend.entity.User;
import com.iem.backend.repository.RoleRepository;
import com.iem.backend.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ProductionGuardTest {

    private final RoleRepository roles = mock(RoleRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final PasswordEncoder encoder = new BCryptPasswordEncoder(4);

    private ProductionGuard guard(String secret) {
        return new ProductionGuard(secret, roles, users, encoder);
    }

    private User devAdmin(String password) {
        Role admin = new Role();
        admin.setName("ADMIN");
        User user = new User();
        user.setEmail("dev_admin@sea.com");
        user.setPasswordHash(encoder.encode(password));
        when(roles.findAll()).thenReturn(List.of(admin));
        when(users.findByEmailIgnoreCase("dev_admin@sea.com")).thenReturn(Optional.of(user));
        return user;
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "",
            "change-me-dev-only-jwt-secret-at-least-32-chars",
            "dev-only-insecure-jwt-secret-change-me-0123456789"
    })
    @DisplayName("should refuse a sample JWT secret")
    void refusesSampleSecrets(String secret) {
        assertThatThrownBy(() -> guard(secret))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("JWT_SECRET");
    }

    @Test
    @DisplayName("should lock a development account that kept its public password")
    void locksDevAccounts() {
        User user = devAdmin(DevApiKeyInitializer.DEV_PASSWORD);
        guard("a-private-value-generated-for-this-server").lockDevAccounts();
        assertThat(encoder.matches(DevApiKeyInitializer.DEV_PASSWORD, user.getPasswordHash())).isFalse();
        verify(users).save(user);
    }

    @Test
    @DisplayName("should leave an account alone once its password was changed")
    void keepsChangedPasswords() {
        User user = devAdmin("another-Password#1");
        guard("a-private-value-generated-for-this-server").lockDevAccounts();
        verify(users, never()).save(user);
    }
}
