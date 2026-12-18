package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

@Entity
@Table(name = "job_executions")
@Getter
@Setter
public class JobExecution {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "job_name")
  private String jobName;
  @Column(name = "job_key")
  private String jobKey;
  private String status;
  private int attempts;
  @Column(name = "max_attempts")
  private int maxAttempts;
  @Column(name = "last_error")
  private String lastError;
  @Column(name = "scheduled_at")
  private Instant scheduledAt;
  @Column(name = "started_at")
  private Instant startedAt;
  @Column(name = "finished_at")
  private Instant finishedAt;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
}
