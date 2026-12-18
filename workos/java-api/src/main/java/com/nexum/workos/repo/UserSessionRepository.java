package com.nexum.workos.repo;

import com.nexum.workos.domain.UserSession;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserSessionRepository extends JpaRepository<UserSession, UUID> {
  Optional<UserSession> findByTokenHashAndRevokedAtIsNull(String tokenHash);

  List<UserSession> findByUserIdAndRevokedAtIsNullOrderByCreatedAtDesc(UUID userId);

  List<UserSession> findByUserIdAndRevokedAtIsNull(UUID userId);
}
