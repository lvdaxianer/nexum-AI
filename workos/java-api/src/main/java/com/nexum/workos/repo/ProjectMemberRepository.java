package com.nexum.workos.repo;

import com.nexum.workos.domain.ProjectMember;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ProjectMemberRepository extends JpaRepository<ProjectMember, UUID> {
  Optional<ProjectMember> findByProjectIdAndUserIdAndDeletedAtIsNull(UUID projectId, UUID userId);

  List<ProjectMember> findByProjectIdAndDeletedAtIsNull(UUID projectId);

  List<ProjectMember> findByUserIdAndDeletedAtIsNull(UUID userId);
}
