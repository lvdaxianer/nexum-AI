package com.nexum.workos.repo;

import com.nexum.workos.domain.JobExecution;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface JobExecutionRepository extends JpaRepository<JobExecution, UUID> {
  List<JobExecution> findTop100ByOrderByCreatedAtDesc();
}
