package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

/** 附件元数据：只保存对象存储键与校验值，不落二进制。 */
@Entity
@Table(name = "attachments")
@Getter
@Setter
public class Attachment {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "organization_id")
  private UUID organizationId;
  @Column(name = "task_id")
  private UUID taskId;
  @Column(name = "file_name")
  private String fileName;
  @Column(name = "mime_type")
  private String mimeType;
  @Column(name = "size_bytes")
  private long sizeBytes;
  @Column(name = "storage_key")
  private String storageKey;
  @Column(name = "checksum_sha256")
  private String checksumSha256;
  @Column(name = "uploaded_by")
  private UUID uploadedBy;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
  @Column(name = "deleted_at")
  private Instant deletedAt;
}
