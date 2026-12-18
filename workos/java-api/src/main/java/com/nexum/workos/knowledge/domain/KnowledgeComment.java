package com.nexum.workos.knowledge.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;
import org.hibernate.annotations.UpdateTimestamp;

/** 页面评论：支持父评论（一层或多层），已删除页面不可再产生新评论。 */
@Entity
@Table(name = "knowledge_comment")
@Getter
@Setter
public class KnowledgeComment {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "organization_id")
  private UUID organizationId;
  @Column(name = "page_id")
  private UUID pageId;
  @Column(name = "parent_comment_id")
  private UUID parentCommentId;
  @Column(name = "author_id")
  private UUID authorId;
  private String content;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
  @UpdateTimestamp
  @Column(name = "updated_at")
  private Instant updatedAt;
  @Column(name = "deleted_at")
  private Instant deletedAt;
}
