package com.nexum.workos.knowledge.repo;

import com.nexum.workos.knowledge.domain.KnowledgePage;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface KnowledgePageRepository extends JpaRepository<KnowledgePage, UUID> {
  Optional<KnowledgePage> findByIdAndDeletedAtIsNull(UUID id);

  List<KnowledgePage> findBySpaceIdAndDeletedAtIsNullOrderBySortOrderAscCreatedAtAsc(UUID spaceId);

  List<KnowledgePage> findByParentPageIdAndDeletedAtIsNullOrderBySortOrderAscCreatedAtAsc(UUID parentPageId);

  long countBySpaceIdAndDeletedAtIsNull(UUID spaceId);
}
