package com.nexum.workos.repo;

import com.nexum.workos.domain.User;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<User, UUID> {
  Optional<User> findByUsernameIgnoreCaseAndDeletedAtIsNull(String username);

  Optional<User> findByEmailIgnoreCaseAndDeletedAtIsNull(String email);

  Optional<User> findByPhoneAndDeletedAtIsNull(String phone);

  Optional<User> findByIdAndDeletedAtIsNull(UUID id);

  boolean existsByUsernameIgnoreCaseAndDeletedAtIsNull(String username);

  boolean existsByEmailIgnoreCaseAndDeletedAtIsNull(String email);

  boolean existsByPhoneAndDeletedAtIsNull(String phone);
}
