package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

@Entity
@Table(name = "organization_members")
@Getter
@Setter
public class OrganizationMember {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "organization_id")
  private UUID organizationId;
  @Column(name = "user_id")
  private UUID userId;
  private String title;
  @Column(name = "role_code")
  private String roleCode;
  /** 数据范围：self / project / team / department / organization，默认组织级 */
  @Column(name = "data_scope", nullable = false)
  private String dataScope = "organization";
  private String status;
  @Column(name = "joined_at")
  private Instant joinedAt;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
  @Column(name = "deleted_at")
  private Instant deletedAt;
}
