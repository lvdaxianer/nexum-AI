package com.nexum.workos.knowledge;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.knowledge.domain.KnowledgeComment;
import com.nexum.workos.knowledge.domain.KnowledgePage;
import com.nexum.workos.knowledge.repo.KnowledgeCommentRepository;
import com.nexum.workos.security.Perm;
import com.nexum.workos.service.AuditService;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 知识页面评论：需要 knowledge.view；已删除（在回收站）的页面不可查询也不可评论。
 */
@Service
public class KnowledgeCommentService {
  private final KnowledgeCommentRepository comments;
  private final KnowledgeService knowledge;
  private final AuditService audit;
  private final NamedParameterJdbcTemplate jdbc;

  public KnowledgeCommentService(KnowledgeCommentRepository comments, KnowledgeService knowledge,
      AuditService audit, NamedParameterJdbcTemplate jdbc) {
    this.comments = comments;
    this.knowledge = knowledge;
    this.audit = audit;
    this.jdbc = jdbc;
  }

  public record CommentView(UUID id, UUID pageId, UUID parentCommentId, UUID authorId, String authorName,
      String content, Instant createdAt) {}

  public List<CommentView> list(CurrentUser user, UUID pageId) {
    knowledge.requirePageView(user, pageId);
    return jdbc.query("""
        select c.id, c.page_id, c.parent_comment_id, c.author_id, c.content, c.created_at,
               coalesce(u.nickname, u.username) as author_name
        from knowledge_comment c left join users u on u.id = c.author_id
        where c.page_id = :pageId and c.deleted_at is null
        order by c.created_at asc
        """, Map.of("pageId", pageId), (rs, i) -> new CommentView(rs.getObject("id", UUID.class),
        rs.getObject("page_id", UUID.class), rs.getObject("parent_comment_id", UUID.class),
        rs.getObject("author_id", UUID.class), rs.getString("author_name"), rs.getString("content"),
        rs.getTimestamp("created_at").toInstant()));
  }

  @Transactional
  public CommentView create(CurrentUser user, UUID pageId, String content, UUID parentCommentId) {
    KnowledgePage page = knowledge.requirePageView(user, pageId);
    user.require(page.getOrganizationId(), Perm.KNOWLEDGE_VIEW);
    String text = content == null ? "" : content.trim();
    if (text.isEmpty()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "评论内容不能为空");
    if (text.length() > 10_000) throw new ApiException(ErrorCode.VALIDATION_FAILED, "评论内容过长");
    if (parentCommentId != null) {
      KnowledgeComment parent = comments.findByIdAndDeletedAtIsNull(parentCommentId)
          .orElseThrow(() -> ApiException.notFound("父评论不存在"));
      if (!parent.getPageId().equals(pageId)) throw ApiException.conflict("父评论不属于该页面");
    }

    KnowledgeComment comment = new KnowledgeComment();
    comment.setOrganizationId(page.getOrganizationId());
    comment.setPageId(pageId);
    comment.setParentCommentId(parentCommentId);
    comment.setAuthorId(user.id());
    comment.setContent(text);
    comments.save(comment);

    audit.log(page.getOrganizationId(), user, "knowledge", "knowledge.comment.create", "knowledge_comment",
        comment.getId(), "success");
    return new CommentView(comment.getId(), pageId, parentCommentId, user.id(), user.nickname(), text,
        comment.getCreatedAt());
  }

  @Transactional
  public void delete(CurrentUser user, UUID commentId) {
    KnowledgeComment comment = comments.findByIdAndDeletedAtIsNull(commentId)
        .orElseThrow(() -> ApiException.notFound("评论不存在"));
    KnowledgePage page = knowledge.requirePageView(user, comment.getPageId());
    boolean own = comment.getAuthorId().equals(user.id());
    boolean moderator = user.can(page.getOrganizationId(), Perm.KNOWLEDGE_DELETE);
    if (!own && !moderator) throw ApiException.forbidden("只能删除自己的评论");
    comment.setDeletedAt(Instant.now());
    comments.save(comment);
    audit.log(page.getOrganizationId(), user, "knowledge", "knowledge.comment.delete", "knowledge_comment",
        commentId, "success");
  }
}
