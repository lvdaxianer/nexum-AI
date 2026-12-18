package com.nexum.workos.knowledge.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SourceType;
import org.hibernate.annotations.UpdateTimestamp;

/**
 * 知识页面：属于某个知识空间，通过 parentPageId 组成页面树。
 *
 * <p>状态机 draft → in_review → published → deprecated → archived；
 * labels 以 JSON 数组文本存储。</p>
 */
@Entity
@Table(name = "knowledge_page")
@Getter
@Setter
public class KnowledgePage {
  public static final String STATUS_DRAFT = "draft";
  public static final String STATUS_IN_REVIEW = "in_review";
  public static final String STATUS_PUBLISHED = "published";
  public static final String STATUS_DEPRECATED = "deprecated";
  public static final String STATUS_ARCHIVED = "archived";

  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "organization_id")
  private UUID organizationId;
  @Column(name = "space_id")
  private UUID spaceId;
  @Column(name = "parent_page_id")
  private UUID parentPageId;
  private String title;
  private String content;
  @Column(name = "labels")
  private String labels;
  private String status;
  /** 当前内容对应的版本序号；0 表示尚无任何不可变版本 */
  @Column(name = "content_version")
  private int contentVersion;
  /** 最近一次发布对应的版本序号 */
  @Column(name = "published_version")
  private Integer publishedVersion;
  @Column(name = "sort_order")
  private int sortOrder;
  @Column(name = "created_by")
  private UUID createdBy;
  @Column(name = "updated_by")
  private UUID updatedBy;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
  @UpdateTimestamp
  @Column(name = "updated_at")
  private Instant updatedAt;
  @Column(name = "deleted_at")
  private Instant deletedAt;
  @Column(name = "deleted_by")
  private UUID deletedBy;
  @Version
  private long version;
}
