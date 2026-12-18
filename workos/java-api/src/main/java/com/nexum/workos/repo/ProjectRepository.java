package com.nexum.workos.repo;

import com.nexum.workos.domain.Project;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ProjectRepository extends JpaRepository<Project, UUID> {
  Optional<Project> findByIdAndDeletedAtIsNull(UUID id);

  List<Project> findByOrganizationIdAndDeletedAtIsNull(UUID organizationId);

  boolean existsByWorkspaceIdAndCodeAndDeletedAtIsNull(UUID workspaceId, String code);

  long countByOrganizationIdAndDeletedAtIsNull(UUID organizationId);
}
