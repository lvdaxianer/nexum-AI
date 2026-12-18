package com.nexum.workos.repo;

import com.nexum.workos.domain.WorkflowState;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorkflowStateRepository extends JpaRepository<WorkflowState, UUID> {
  List<WorkflowState> findByProjectIdOrderBySortOrderAsc(UUID projectId);

  Optional<WorkflowState> findByProjectIdAndCode(UUID projectId, String code);

  /** 项目工作流的初始状态，用于恢复任务时兜底 */
  Optional<WorkflowState> findFirstByProjectIdAndInitialTrueOrderBySortOrderAsc(UUID projectId);

  /** 重建工作流前清空项目状态定义 */
  void deleteByProjectId(UUID projectId);
}
