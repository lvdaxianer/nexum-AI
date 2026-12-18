package com.nexum.workos.repo;

import com.nexum.workos.domain.Workspace;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorkspaceRepository extends JpaRepository<Workspace, UUID> {
  List<Workspace> findByOrganizationIdAndDeletedAtIsNullOrderByCreatedAtAsc(UUID organizationId);

  Optional<Workspace> findByIdAndDeletedAtIsNull(UUID id);

  boolean existsByOrganizationIdAndCodeAndDeletedAtIsNull(UUID organizationId, String code);
}
