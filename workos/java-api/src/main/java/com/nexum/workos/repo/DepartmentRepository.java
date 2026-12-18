package com.nexum.workos.repo;

import com.nexum.workos.domain.Department;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DepartmentRepository extends JpaRepository<Department, UUID> {
  List<Department> findByOrganizationIdAndDeletedAtIsNullOrderByNameAsc(UUID organizationId);
}
