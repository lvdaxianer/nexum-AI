package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

@Entity
@Table(name = "notifications")
@Getter
@Setter
public class Notification {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "user_id")
  private UUID userId;
  @Column(name = "organization_id")
  private UUID organizationId;
  private String type;
  private String title;
  private String content;
  @Column(name = "resource_type")
  private String resourceType;
  @Column(name = "resource_id")
  private UUID resourceId;
  @Column(name = "is_read")
  private boolean read;
  /** 事件去重键：同一事件只投递一次 */
  @Column(name = "dedupe_key")
  private String dedupeKey;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
  @Column(name = "read_at")
  private Instant readAt;
}
