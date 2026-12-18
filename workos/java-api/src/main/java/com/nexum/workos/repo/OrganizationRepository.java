package com.nexum.workos.repo;

import com.nexum.workos.domain.Organization;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OrganizationRepository extends JpaRepository<Organization, UUID> {
  Optional<Organization> findByIdAndDeletedAtIsNull(UUID id);

  boolean existsByCodeAndDeletedAtIsNull(String code);
}
