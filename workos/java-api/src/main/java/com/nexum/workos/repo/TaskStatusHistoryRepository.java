package com.nexum.workos.repo;

import com.nexum.workos.domain.TaskStatusHistory;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TaskStatusHistoryRepository extends JpaRepository<TaskStatusHistory, UUID> {
}
