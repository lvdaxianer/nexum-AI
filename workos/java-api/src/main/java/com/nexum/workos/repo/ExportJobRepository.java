package com.nexum.workos.repo;

import com.nexum.workos.domain.ExportJob;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExportJobRepository extends JpaRepository<ExportJob, UUID> {
  Optional<ExportJob> findByProjectIdAndIdempotencyKey(UUID projectId, String idempotencyKey);
}
