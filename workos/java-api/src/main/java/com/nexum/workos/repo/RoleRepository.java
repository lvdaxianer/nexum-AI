package com.nexum.workos.repo;

import com.nexum.workos.domain.Role;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RoleRepository extends JpaRepository<Role, UUID> {
  List<Role> findByOrganizationIdAndDeletedAtIsNullOrderByNameAsc(UUID organizationId);

  Optional<Role> findByOrganizationIdIsNullAndCodeAndDeletedAtIsNull(String code);

  Optional<Role> findByIdAndDeletedAtIsNull(UUID id);
}
