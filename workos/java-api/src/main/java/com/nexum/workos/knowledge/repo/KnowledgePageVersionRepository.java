package com.nexum.workos.knowledge.repo;

import com.nexum.workos.knowledge.domain.KnowledgePageVersion;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface KnowledgePageVersionRepository extends JpaRepository<KnowledgePageVersion, UUID> {
  List<KnowledgePageVersion> findByPageIdOrderByVersionNoDesc(UUID pageId);

  Optional<KnowledgePageVersion> findByPageIdAndVersionNo(UUID pageId, int versionNo);

  Optional<KnowledgePageVersion> findFirstByPageIdOrderByVersionNoDesc(UUID pageId);

  long countByPageId(UUID pageId);
}
