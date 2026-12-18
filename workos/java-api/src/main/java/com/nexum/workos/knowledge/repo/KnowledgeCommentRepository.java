package com.nexum.workos.knowledge.repo;

import com.nexum.workos.knowledge.domain.KnowledgeComment;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface KnowledgeCommentRepository extends JpaRepository<KnowledgeComment, UUID> {
  Optional<KnowledgeComment> findByIdAndDeletedAtIsNull(UUID id);

  List<KnowledgeComment> findByPageIdAndDeletedAtIsNullOrderByCreatedAtAsc(UUID pageId);

  long countByPageId(UUID pageId);
}
