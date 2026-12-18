package com.nexum.workos.repo;

import com.nexum.workos.domain.TaskDependency;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TaskDependencyRepository extends JpaRepository<TaskDependency, UUID> {
  List<TaskDependency> findByTaskId(UUID taskId);

  List<TaskDependency> findByDependsOnTaskId(UUID dependsOnTaskId);

  boolean existsByTaskIdAndDependsOnTaskId(UUID taskId, UUID dependsOnTaskId);
}
