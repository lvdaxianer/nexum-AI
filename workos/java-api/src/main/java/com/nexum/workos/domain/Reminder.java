package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

@Entity
@Table(name = "reminders")
@Getter
@Setter
public class Reminder {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "task_id")
  private UUID taskId;
  @Column(name = "user_id")
  private UUID userId;
  @Column(name = "organization_id")
  private UUID organizationId;
  private String kind;
  @Column(name = "remind_at")
  private Instant remindAt;
  private String status;
  private int attempts;
  @Column(name = "last_error")
  private String lastError;
  @Column(name = "sent_at")
  private Instant sentAt;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
}
