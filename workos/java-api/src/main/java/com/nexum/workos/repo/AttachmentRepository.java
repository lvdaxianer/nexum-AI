package com.nexum.workos.repo;

import com.nexum.workos.domain.Attachment;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AttachmentRepository extends JpaRepository<Attachment, UUID> {
  Optional<Attachment> findByIdAndDeletedAtIsNull(UUID id);
}
