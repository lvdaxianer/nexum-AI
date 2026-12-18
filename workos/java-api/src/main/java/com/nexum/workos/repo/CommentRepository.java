package com.nexum.workos.repo;

import com.nexum.workos.domain.Comment;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CommentRepository extends JpaRepository<Comment, UUID> {
  List<Comment> findByTaskIdAndDeletedAtIsNullOrderByPinnedDescCreatedAtAsc(UUID taskId);
}
