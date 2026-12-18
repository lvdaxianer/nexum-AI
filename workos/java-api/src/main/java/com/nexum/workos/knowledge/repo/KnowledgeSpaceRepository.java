package com.nexum.workos.knowledge.repo;

import com.nexum.workos.knowledge.domain.KnowledgeSpace;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface KnowledgeSpaceRepository extends JpaRepository<KnowledgeSpace, UUID> {
  Optional<KnowledgeSpace> findByIdAndDeletedAtIsNull(UUID id);

  List<KnowledgeSpace> findByOrganizationIdAndDeletedAtIsNullOrderBySortOrderAscCreatedAtAsc(UUID organizationId);

  long countByOrganizationIdAndDeletedAtIsNull(UUID organizationId);
}
