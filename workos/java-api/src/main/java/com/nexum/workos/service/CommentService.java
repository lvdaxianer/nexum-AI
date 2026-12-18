package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.domain.Comment;
import com.nexum.workos.domain.Task;
import com.nexum.workos.repo.CommentRepository;
import com.nexum.workos.security.Perm;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CommentService {
  private static final Pattern MENTION = Pattern.compile("@([a-zA-Z0-9_.\\-\\u4e00-\\u9fa5]{2,32})");

  private final CommentRepository comments;
  private final TaskService tasks;
  private final NotificationService notifications;
  private final AuditService audit;
  private final NamedParameterJdbcTemplate jdbc;

  public CommentService(CommentRepository comments, TaskService tasks, NotificationService notifications,
      AuditService audit, NamedParameterJdbcTemplate jdbc) {
    this.comments = comments;
    this.tasks = tasks;
    this.notifications = notifications;
    this.audit = audit;
    this.jdbc = jdbc;
  }

  public record CommentView(UUID id, UUID taskId, UUID parentId, UUID authorId, String authorName, String content,
      boolean isPinned, List<String> mentions, Instant createdAt) {}

  public List<CommentView> list(CurrentUser user, UUID taskId) {
    tasks.requireTask(user, taskId, Perm.TASK_VIEW);
    return jdbc.query("""
        select c.*, u.nickname as author_name from comments c
        join users u on u.id = c.author_id
        where c.task_id = :taskId and c.deleted_at is null
        order by c.is_pinned desc, c.created_at asc
        """, Map.of("taskId", taskId), (rs, i) -> new CommentView(
        rs.getObject("id", UUID.class), rs.getObject("task_id", UUID.class),
        rs.getObject("parent_id", UUID.class), rs.getObject("author_id", UUID.class),
        rs.getString("author_name"), rs.getString("content"), rs.getBoolean("is_pinned"),
        List.of(), rs.getTimestamp("created_at").toInstant()));
  }

  @Transactional
  public CommentView create(CurrentUser user, UUID taskId, String content, UUID parentId) {
    Task task = tasks.requireTask(user, taskId, Perm.TASK_COMMENT);
    if (content == null || content.isBlank()) {
      throw new ApiException(com.nexum.workos.common.ErrorCode.VALIDATION_FAILED, "评论内容不能为空");
    }
    if (content.length() > 10000) {
      throw new ApiException(com.nexum.workos.common.ErrorCode.VALIDATION_FAILED, "评论内容过长");
    }
    Comment comment = new Comment();
    comment.setTaskId(taskId);
    comment.setParentId(parentId);
    comment.setAuthorId(user.id());
    comment.setContent(content.trim());
    comments.save(comment);

    List<String> mentioned = notifyMentions(user, task, comment.getId(), comment.getContent());
    audit.log(task.getOrganizationId(), user, "comment", "comment.create", "task", taskId, "success");
    return new CommentView(comment.getId(), taskId, parentId, user.id(), user.nickname(), comment.getContent(),
        false, mentioned, comment.getCreatedAt());
  }

  private List<String> notifyMentions(CurrentUser author, Task task, UUID commentId, String content) {
    Matcher matcher = MENTION.matcher(content);
    List<String> mentioned = new java.util.ArrayList<>();
    while (matcher.find()) {
      String name = matcher.group(1);
      mentioned.add(name);
      List<UUID> userIds = jdbc.queryForList("""
          select id from users where deleted_at is null and (lower(username) = lower(:name) or lower(nickname) = lower(:name))
          """, Map.of("name", name), UUID.class);
      userIds.stream()
          .filter(id -> !id.equals(author.id()))
          .forEach(id -> notifications.notifyEvent(id, task.getOrganizationId(), "comment.mention",
              author.nickname() + " 在评论中提到了你", task.getNumber() + " " + task.getTitle(), "task", task.getId(),
              // 同一条评论对同一用户的提及只投递一次
              "mention:" + commentId + ":" + id));
    }
    return mentioned;
  }

  @Transactional
  public void delete(CurrentUser user, UUID commentId) {
    Comment comment = comments.findById(commentId).orElseThrow(() -> ApiException.notFound("评论不存在"));
    Task task = tasks.requireTask(user, comment.getTaskId(), Perm.TASK_VIEW);
    boolean own = comment.getAuthorId().equals(user.id());
    boolean moderator = user.can(task.getOrganizationId(), Perm.TASK_DELETE);
    if (!own && !moderator) throw ApiException.forbidden("只能删除自己的评论");
    comment.setDeletedAt(Instant.now());
    comments.save(comment);
    audit.log(task.getOrganizationId(), user, "comment", "comment.delete", "comment", commentId, "success");
  }

  @Transactional
  public void pin(CurrentUser user, UUID commentId, boolean pinned) {
    Comment comment = comments.findById(commentId).orElseThrow(() -> ApiException.notFound("评论不存在"));
    Task task = tasks.requireTask(user, comment.getTaskId(), Perm.TASK_UPDATE);
    comment.setPinned(pinned);
    comments.save(comment);
    audit.log(task.getOrganizationId(), user, "comment", "comment.pin", "comment", commentId, "success");
  }
}
