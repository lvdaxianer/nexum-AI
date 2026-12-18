package com.nexum.workos.repo;

import com.nexum.workos.domain.WorkspaceMember;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorkspaceMemberRepository extends JpaRepository<WorkspaceMember, UUID> {
  boolean existsByWorkspaceIdAndUserId(UUID workspaceId, UUID userId);

  List<WorkspaceMember> findByWorkspaceId(UUID workspaceId);

  Optional<WorkspaceMember> findByWorkspaceIdAndUserId(UUID workspaceId, UUID userId);
}
