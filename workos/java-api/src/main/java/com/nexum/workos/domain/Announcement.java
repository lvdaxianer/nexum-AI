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
@Table(name = "announcements")
@Getter
@Setter
public class Announcement {
  @Id
  @GeneratedValue
  private UUID id;
  private String title;
  private String content;
  private String level;
  private String audience;
  private String status;
  private boolean pinned;
  @Column(name = "publish_at")
  private Instant publishAt;
  @Column(name = "expire_at")
  private Instant expireAt;
  @Column(name = "created_by")
  private UUID createdBy;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
  @UpdateTimestamp
  @Column(name = "updated_at")
  private Instant updatedAt;
}
