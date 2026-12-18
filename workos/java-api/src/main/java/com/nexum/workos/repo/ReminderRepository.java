package com.nexum.workos.repo;

import com.nexum.workos.domain.Reminder;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ReminderRepository extends JpaRepository<Reminder, UUID> {
  List<Reminder> findByUserIdAndStatusOrderByRemindAtAsc(UUID userId, String status);
}
