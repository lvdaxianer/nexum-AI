package com.nexum.workos.repo;

import com.nexum.workos.domain.Tag;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface TagRepository extends JpaRepository<Tag, UUID> {
  @Query("select t from Tag t where t.organizationId = :organizationId and t.deletedAt is null order by t.usageCount desc, t.name asc")
  List<Tag> findActive(UUID organizationId);

  Optional<Tag> findByIdAndDeletedAtIsNull(UUID id);
}
