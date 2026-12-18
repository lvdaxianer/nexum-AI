package com.nexum.workos.repo;

import com.nexum.workos.domain.Announcement;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AnnouncementRepository extends JpaRepository<Announcement, UUID> {
  List<Announcement> findByStatusOrderByPinnedDescPublishAtDesc(String status);
}
