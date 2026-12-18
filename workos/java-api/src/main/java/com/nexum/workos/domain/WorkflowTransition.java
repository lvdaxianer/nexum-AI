package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

@Entity
@Table(name = "workflow_transitions")
@Getter
@Setter
public class WorkflowTransition {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "project_id")
  private UUID projectId;
  @Column(name = "from_state")
  private String fromState;
  @Column(name = "to_state")
  private String toState;
  @Column(name = "require_comment")
  private boolean requireComment;
  /** 该迁移必须通过审批接口落地，普通状态更新返回业务错误 */
  @Column(name = "requires_approval")
  private boolean requiresApproval;
  /** 审批动作：approve / reject / accept */
  @Column(name = "approval_action")
  private String approvalAction;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
}
