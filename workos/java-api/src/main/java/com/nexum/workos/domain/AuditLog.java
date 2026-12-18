package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

@Entity
@Table(name = "audit_logs")
@Getter
@Setter
public class AuditLog {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "organization_id")
  private UUID organizationId;
  @Column(name = "actor_id")
  private UUID actorId;
  @Column(name = "actor_name")
  private String actorName;
  private String module;
  private String action;
  @Column(name = "object_type")
  private String objectType;
  @Column(name = "object_id")
  private String objectId;
  @Column(name = "before_summary")
  private String beforeSummary;
  @Column(name = "after_summary")
  private String afterSummary;
  private String ip;
  @Column(name = "user_agent")
  private String userAgent;
  @Column(name = "request_id")
  private String requestId;
  private String result;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
}
