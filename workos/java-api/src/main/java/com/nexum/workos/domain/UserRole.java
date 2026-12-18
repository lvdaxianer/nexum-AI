package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

@Entity
@Table(name = "user_roles")
@Getter
@Setter
public class UserRole {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "user_id")
  private UUID userId;
  @Column(name = "role_id")
  private UUID roleId;
  @Column(name = "organization_id")
  private UUID organizationId;
  @Column(name = "workspace_id")
  private UUID workspaceId;
  @Column(name = "project_id")
  private UUID projectId;
  @Column(name = "granted_by")
  private UUID grantedBy;
  @Column(name = "granted_at")
  private Instant grantedAt;
  @Column(name = "expires_at")
  private Instant expiresAt;
  @Column(name = "deleted_at")
  private Instant deletedAt;
}
