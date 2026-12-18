package com.nexum.workos.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "workos.auth")
public record AuthProperties(String jwtSecret, int accessTokenMinutes, int maxFailedLogins, int lockMinutes) {}
