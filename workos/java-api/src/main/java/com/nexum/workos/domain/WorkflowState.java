package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

@Entity
@Table(name = "workflow_states")
@Getter
@Setter
public class WorkflowState {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "project_id")
  private UUID projectId;
  private String code;
  private String name;
  private String color;
  private String category;
  @Column(name = "sort_order")
  private int sortOrder;
  @Column(name = "is_initial")
  private boolean initial;
  @Column(name = "is_final")
  private boolean finalState;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
}
