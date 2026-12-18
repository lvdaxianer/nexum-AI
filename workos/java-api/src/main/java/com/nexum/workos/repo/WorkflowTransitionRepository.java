package com.nexum.workos.repo;

import com.nexum.workos.domain.WorkflowTransition;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorkflowTransitionRepository extends JpaRepository<WorkflowTransition, UUID> {
  List<WorkflowTransition> findByProjectId(UUID projectId);

  Optional<WorkflowTransition> findByProjectIdAndFromStateAndToState(UUID projectId, String fromState, String toState);

  /** 重建工作流前清空项目迁移定义 */
  void deleteByProjectId(UUID projectId);
}
