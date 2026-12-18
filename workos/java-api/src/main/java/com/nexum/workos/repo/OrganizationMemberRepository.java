package com.nexum.workos.repo;

import com.nexum.workos.domain.OrganizationMember;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OrganizationMemberRepository extends JpaRepository<OrganizationMember, UUID> {
  Optional<OrganizationMember> findByOrganizationIdAndUserIdAndDeletedAtIsNull(UUID organizationId, UUID userId);

  List<OrganizationMember> findByUserIdAndDeletedAtIsNull(UUID userId);

  List<OrganizationMember> findByOrganizationIdAndDeletedAtIsNullOrderByJoinedAtAsc(UUID organizationId);

  long countByOrganizationIdAndDeletedAtIsNull(UUID organizationId);
}
