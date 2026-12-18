package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

@Entity
@Table(name = "project_members")
@Getter
@Setter
public class ProjectMember {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "project_id")
  private UUID projectId;
  @Column(name = "user_id")
  private UUID userId;
  @Column(name = "role_code")
  private String roleCode;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
  @Column(name = "deleted_at")
  private Instant deletedAt;
}
