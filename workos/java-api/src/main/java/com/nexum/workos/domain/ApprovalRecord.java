package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

/** 审批记录：一次审批决策（通过 / 驳回 / 验收 / 验收退回）。 */
@Entity
@Table(name = "approval_records")
@Getter
@Setter
public class ApprovalRecord {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "organization_id")
  private UUID organizationId;
  @Column(name = "project_id")
  private UUID projectId;
  @Column(name = "task_id")
  private UUID taskId;
  @Column(name = "from_status")
  private String fromStatus;
  @Column(name = "to_status")
  private String toStatus;
  private String action;
  @Column(name = "actor_id")
  private UUID actorId;
  @Column(name = "actor_name")
  private String actorName;
  private String reason;
  @Column(name = "idempotency_key")
  private String idempotencyKey;
  @Column(name = "duration_ms")
  private Long durationMs;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
}
