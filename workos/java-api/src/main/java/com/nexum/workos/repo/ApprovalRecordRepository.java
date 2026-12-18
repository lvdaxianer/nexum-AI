package com.nexum.workos.repo;

import com.nexum.workos.domain.ApprovalRecord;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ApprovalRecordRepository extends JpaRepository<ApprovalRecord, UUID> {
  Optional<ApprovalRecord> findByProjectIdAndIdempotencyKey(UUID projectId, String idempotencyKey);
}
