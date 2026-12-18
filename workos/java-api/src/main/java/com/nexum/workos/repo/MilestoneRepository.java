package com.nexum.workos.repo;

import com.nexum.workos.domain.Milestone;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MilestoneRepository extends JpaRepository<Milestone, UUID> {
  List<Milestone> findByProjectIdAndDeletedAtIsNullOrderBySortOrderAscDueAtAsc(UUID projectId);

  Optional<Milestone> findByIdAndDeletedAtIsNull(UUID id);

  boolean existsByProjectIdAndNameAndDeletedAtIsNull(UUID projectId, String name);
}
