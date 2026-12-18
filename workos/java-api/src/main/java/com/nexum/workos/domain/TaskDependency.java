package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

@Entity
@Table(name = "task_dependencies")
@Getter
@Setter
public class TaskDependency {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "task_id")
  private UUID taskId;
  @Column(name = "depends_on_task_id")
  private UUID dependsOnTaskId;
  private String type;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
}
