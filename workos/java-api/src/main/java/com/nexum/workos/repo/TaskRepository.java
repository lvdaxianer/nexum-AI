package com.nexum.workos.repo;

import com.nexum.workos.domain.Task;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TaskRepository extends JpaRepository<Task, UUID> {
  Optional<Task> findByIdAndDeletedAtIsNull(UUID id);

  List<Task> findByParentIdAndDeletedAtIsNull(UUID parentId);

  long countByProjectIdAndDeletedAtIsNull(UUID projectId);

  long countByProjectIdAndStatusAndDeletedAtIsNull(UUID projectId, String status);
}
