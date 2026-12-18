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
@Table(name = "tasks")
@Getter
@Setter
public class Task {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "organization_id")
  private UUID organizationId;
  @Column(name = "workspace_id")
  private UUID workspaceId;
  @Column(name = "project_id")
  private UUID projectId;
  private String number;
  private String title;
  private String description;
  private String type;
  private String status;
  private String priority;
  @Column(name = "creator_id")
  private UUID creatorId;
  @Column(name = "assignee_id")
  private UUID assigneeId;
  @Column(name = "parent_id")
  private UUID parentId;
  /** 所属里程碑（可空） */
  @Column(name = "milestone_id")
  private UUID milestoneId;
  @Column(name = "start_at")
  private Instant startAt;
  @Column(name = "due_at")
  private Instant dueAt;
  @Column(name = "completed_at")
  private Instant completedAt;
  @Column(name = "estimate_minutes")
  private Integer estimateMinutes;
  @Column(name = "spent_minutes")
  private int spentMinutes;
  private int progress;
  private int position;
  @Column(name = "is_favorite")
  private boolean favorite;
  @Column(name = "blocked_reason")
  private String blockedReason;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
  @UpdateTimestamp
  @Column(name = "updated_at")
  private Instant updatedAt;
  @Column(name = "deleted_at")
  private Instant deletedAt;
  @Column(name = "archived_at")
  private Instant archivedAt;
  @Version
  private long version;
}
