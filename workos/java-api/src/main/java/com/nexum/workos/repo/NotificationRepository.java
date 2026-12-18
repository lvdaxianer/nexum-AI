package com.nexum.workos.repo;

import com.nexum.workos.domain.Notification;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NotificationRepository extends JpaRepository<Notification, UUID> {
  long countByUserIdAndReadFalse(UUID userId);
}
