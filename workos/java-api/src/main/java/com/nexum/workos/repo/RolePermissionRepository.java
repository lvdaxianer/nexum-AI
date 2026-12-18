package com.nexum.workos.repo;

import com.nexum.workos.domain.RolePermission;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RolePermissionRepository extends JpaRepository<RolePermission, UUID> {
  List<RolePermission> findByRoleId(UUID roleId);

  void deleteByRoleId(UUID roleId);
}
