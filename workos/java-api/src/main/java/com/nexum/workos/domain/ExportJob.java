package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

/** 异步导出任务：结果写文件，数据库只保存状态与进度。 */
@Entity
@Table(name = "export_jobs")
@Getter
@Setter
public class ExportJob {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "organization_id")
  private UUID organizationId;
  @Column(name = "project_id")
  private UUID projectId;
  private String type;
  private String format;
  private String status;
  /** jsonb 参数（时间范围等）：用 Hibernate JSON 类型绑定，避免 varchar 与 jsonb 不匹配 */
  @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.JSON)
  @Column(name = "params", columnDefinition = "jsonb")
  private String params;
  @Column(name = "total_rows")
  private long totalRows;
  @Column(name = "exported_rows")
  private long exportedRows;
  @Column(name = "file_path")
  private String filePath;
  @Column(name = "file_size_bytes")
  private Long fileSizeBytes;
  private int attempts;
  @Column(name = "max_attempts")
  private int maxAttempts;
  @Column(name = "error_message")
  private String errorMessage;
  @Column(name = "requested_by")
  private UUID requestedBy;
  @Column(name = "requested_by_name")
  private String requestedByName;
  @Column(name = "idempotency_key")
  private String idempotencyKey;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
  @Column(name = "started_at")
  private Instant startedAt;
  @Column(name = "finished_at")
  private Instant finishedAt;
  @Column(name = "heartbeat_at")
  private Instant heartbeatAt;
}
