package com.nexum.workos.repo;

import com.nexum.workos.domain.Team;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TeamRepository extends JpaRepository<Team, UUID> {
  List<Team> findByOrganizationIdAndDeletedAtIsNullOrderByNameAsc(UUID organizationId);
}
