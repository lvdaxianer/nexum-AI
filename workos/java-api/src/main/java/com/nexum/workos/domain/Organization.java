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
@Table(name = "organizations")
@Getter
@Setter
public class Organization {
  @Id
  @GeneratedValue
  private UUID id;
  private String name;
  private String code;
  @Column(name = "logo_url")
  private String logoUrl;
  @Column(name = "contact_name")
  private String contactName;
  @Column(name = "contact_email")
  private String contactEmail;
  private String industry;
  private String timezone;
  private String locale;
  private String plan;
  @Column(name = "max_users")
  private int maxUsers;
  @Column(name = "max_projects")
  private int maxProjects;
  @Column(name = "max_storage_bytes")
  private long maxStorageBytes;
  private String status;
  @Column(name = "owner_user_id")
  private UUID ownerUserId;
  @Column(name = "created_by")
  private UUID createdBy;
  @Column(name = "expires_at")
  private Instant expiresAt;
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
