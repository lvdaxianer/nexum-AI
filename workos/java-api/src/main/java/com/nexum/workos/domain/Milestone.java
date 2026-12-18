package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;
import org.hibernate.annotations.UpdateTimestamp;

/** 里程碑：项目内的交付节点，任务可归属到里程碑。 */
@Entity
@Table(name = "milestones")
@Getter
@Setter
public class Milestone {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "organization_id")
  private UUID organizationId;
  @Column(name = "project_id")
  private UUID projectId;
  private String name;
  private String description;
  @Column(name = "due_at")
  private Instant dueAt;
  private String status;
  @Column(name = "sort_order")
  private int sortOrder;
  @Column(name = "created_by")
  private UUID createdBy;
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
