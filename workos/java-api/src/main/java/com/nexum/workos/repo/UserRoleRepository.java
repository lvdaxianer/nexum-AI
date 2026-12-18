package com.nexum.workos.repo;

import com.nexum.workos.domain.UserRole;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRoleRepository extends JpaRepository<UserRole, UUID> {
  List<UserRole> findByUserIdAndDeletedAtIsNull(UUID userId);
}
