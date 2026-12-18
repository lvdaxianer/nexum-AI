package com.nexum.workos.repo;

import com.nexum.workos.domain.LoginLog;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LoginLogRepository extends JpaRepository<LoginLog, UUID> {}
