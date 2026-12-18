package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

@Entity
@Table(name = "role_permissions")
@Getter
@Setter
public class RolePermission {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "role_id")
  private UUID roleId;
  @Column(name = "permission_code")
  private String permissionCode;
  @Column(name = "data_scope")
  private String dataScope;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
}
