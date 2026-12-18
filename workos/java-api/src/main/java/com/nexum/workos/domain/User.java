package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;
import org.hibernate.annotations.UpdateTimestamp;

@Entity
@Table(name = "users")
@Getter
@Setter
public class User {
  @Id
  @GeneratedValue
  private UUID id;

  private String username;
  private String email;
  private String phone;
  @Column(name = "password_hash")
  private String passwordHash;
  private String nickname;
  @Column(name = "avatar_url")
  private String avatarUrl;
  private String bio;
  private String timezone;
  private String locale;
  private String status;
  @Column(name = "failed_login_count")
  private int failedLoginCount;
  @Column(name = "locked_until")
  private Instant lockedUntil;
  @Column(name = "last_login_at")
  private Instant lastLoginAt;
  @Column(name = "default_organization_id")
  private UUID defaultOrganizationId;
  @Column(name = "default_workspace_id")
  private UUID defaultWorkspaceId;
  @Column(name = "task_view")
  private String taskView;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
  @UpdateTimestamp
  @Column(name = "updated_at")
  private Instant updatedAt;
  @Column(name = "deleted_at")
  private Instant deletedAt;
  @Version
  private long version;
}
