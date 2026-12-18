package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

@Entity
@Table(name = "tags")
@Getter
@Setter
public class Tag {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "organization_id")
  private UUID organizationId;
  @Column(name = "project_id")
  private UUID projectId;
  private String name;
  private String color;
  private String status;
  @Column(name = "usage_count")
  private int usageCount;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
  @Column(name = "deleted_at")
  private Instant deletedAt;
}
