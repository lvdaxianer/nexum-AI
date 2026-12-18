package com.nexum.workos.knowledge.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;

/**
 * 页面版本：发布或内容变更时写入的不可变快照。
 *
 * <p>不提供任何更新入口；唯一约束 (page_id, version_no) 保证序号单调且不重复。</p>
 */
@Entity
@Table(name = "knowledge_page_version")
@Getter
@Setter
public class KnowledgePageVersion {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "organization_id")
  private UUID organizationId;
  @Column(name = "page_id")
  private UUID pageId;
  @Column(name = "version_no")
  private int versionNo;
  private String title;
  private String content;
  @Column(name = "labels")
  private String labels;
  private String status;
  @Column(name = "change_note")
  private String changeNote;
  @Column(name = "created_by")
  private UUID createdBy;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
}
