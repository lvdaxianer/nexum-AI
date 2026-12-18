package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

/** 任务状态历史：SLA、审批耗时、吞吐与失败率的计算基础。 */
@Entity
@Table(name = "task_status_history")
@Getter
@Setter
public class TaskStatusHistory {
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
  @Column(name = "actor_id")
  private UUID actorId;
  @Column(name = "actor_name")
  private String actorName;
  private String reason;
  private String source;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
}
