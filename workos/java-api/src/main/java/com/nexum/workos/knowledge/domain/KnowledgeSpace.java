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
 * 知识空间：组织内的一组页面集合。
 *
 * <p>visibility=organization 时组织内具备 knowledge.view 的成员均可见；
 * visibility=private 时仅空间创建者与具备 knowledge.publish 的用户可见。</p>
 */
@Entity
@Table(name = "knowledge_space")
@Getter
@Setter
public class KnowledgeSpace {
  @Id
  @GeneratedValue
  private UUID id;
  @Column(name = "organization_id")
  private UUID organizationId;
  private String name;
  private String description;
  private String visibility;
  @Column(name = "sort_order")
  private int sortOrder;
  @Column(name = "created_by")
  private UUID createdBy;
  @CreationTimestamp(source = SourceType.DB)
  @Column(name = "created_at", updatable = false)
  private Instant createdAt;
  @UpdateTimestamp
  @Column(name = "updated_at")
  private Instant updatedAt;
  @Column(name = "deleted_at")
  private Instant deletedAt;
  @Version
  private long version;
}
