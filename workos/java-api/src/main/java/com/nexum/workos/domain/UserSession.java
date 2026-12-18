package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

@Entity
@Table(name = "user_sessions")
@Getter
@Setter
public class UserSession {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "user_id")
  private UUID userId;
  @Column(name = "token_hash")
  private String tokenHash;
  private String device;
  @Column(name = "user_agent")
  private String userAgent;
  private String ip;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
  @Column(name = "last_seen_at")
  private Instant lastSeenAt;
  @Column(name = "expires_at")
  private Instant expiresAt;
  @Column(name = "revoked_at")
  private Instant revokedAt;
}
