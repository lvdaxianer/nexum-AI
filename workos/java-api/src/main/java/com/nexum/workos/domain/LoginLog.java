package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

@Entity
@Table(name = "login_logs")
@Getter
@Setter
public class LoginLog {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "user_id")
  private UUID userId;
  private String username;
  private String ip;
  @Column(name = "user_agent")
  private String userAgent;
  private String device;
  private boolean success;
  @Column(name = "failure_reason")
  private String failureReason;
  @Column(name = "risk_level")
  private String riskLevel;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
}
