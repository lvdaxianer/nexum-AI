package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.AuthInterceptor;
import com.nexum.workos.service.CommentService;
import com.nexum.workos.service.IdempotencyService;
import com.nexum.workos.service.TagService;
import com.nexum.workos.service.TaskService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class TaskController {
  private final TaskService tasks;
  private final CommentService comments;
  private final TagService tags;
  private final IdempotencyService idempotency;

  public TaskController(TaskService tasks, CommentService comments, TagService tags,
      IdempotencyService idempotency) {
    this.tasks = tasks;
    this.comments = comments;
    this.tags = tags;
    this.idempotency = idempotency;
  }

  public record CreateTaskRequest(@NotBlank String title, String description, String type, String priority,
      UUID assigneeId, UUID parentId, Instant startAt, Instant dueAt, Integer estimateMinutes, UUID milestoneId) {}

  public record AssignRequest(UUID assigneeId) {}

  public record DependencyRequest(UUID dependsOnTaskId) {}

  public record BatchRequest(List<UUID> taskIds, Map<String, Object> patch) {}

  public record CommentRequest(@NotBlank String content, UUID parentId) {}

  @GetMapping("/tasks")
  public ApiResponse<PageResult<TaskService.TaskView>> list(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID projectId,
      @RequestParam Map<String, String> params) {
    int page = Integer.parseInt(params.getOrDefault("page", "0"));
    int size = Math.min(Integer.parseInt(params.getOrDefault("size", "20")), 100);
    Map<String, String> filters = new HashMap<>(params);
    filters.remove("page");
    filters.remove("size");
    filters.remove("projectId");
    return ApiResponse.ok(tasks.list(user, projectId, filters, page, size));
  }

  @PostMapping("/tasks")
  public ResponseEntity<Object> create(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID projectId, @Valid @RequestBody CreateTaskRequest request,
      @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
    // 携带 Idempotency-Key 时保证重复提交不会创建重复任务
    return idempotency.once(user.id(), "task.create", idempotencyKey, idempotency.fingerprint(request),
        () -> tasks.create(user, projectId, request.title(), request.description(), request.type(),
            request.priority(), request.assigneeId(), request.parentId(), request.startAt(), request.dueAt(),
            request.estimateMinutes(), request.milestoneId()));
  }

  @GetMapping("/tasks/{id}")
  public ApiResponse<TaskService.TaskView> detail(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    return ApiResponse.ok(tasks.detail(user, id));
  }

  @PutMapping("/tasks/{id}")
  public ApiResponse<TaskService.TaskView> update(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(tasks.update(user, id, patch));
  }

  @DeleteMapping("/tasks/{id}")
  public ApiResponse<Void> delete(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    tasks.delete(user, id);
    return ApiResponse.ok();
  }

  @PostMapping("/tasks/{id}/complete")
  public ApiResponse<TaskService.TaskView> complete(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    return ApiResponse.ok(tasks.complete(user, id));
  }

  @PostMapping("/tasks/{id}/restore")
  public ApiResponse<TaskService.TaskView> restore(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    return ApiResponse.ok(tasks.restore(user, id));
  }

  @PostMapping("/tasks/{id}/assign")
  public ApiResponse<TaskService.TaskView> assign(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @RequestBody AssignRequest request) {
    Map<String, Object> patch = new HashMap<>();
    patch.put("assigneeId", request.assigneeId());
    return ApiResponse.ok(tasks.update(user, id, patch));
  }

  @PostMapping("/tasks/{id}/subtasks")
  public ResponseEntity<Object> createSubtask(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @Valid @RequestBody CreateTaskRequest request,
      @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
    var parent = tasks.requireTask(user, id, com.nexum.workos.security.Perm.TASK_VIEW);
    // 子任务创建同样支持幂等，避免重复点击生成多条子任务
    return idempotency.once(user.id(), "task.create.subtask:" + id, idempotencyKey,
        idempotency.fingerprint(request),
        () -> tasks.create(user, parent.getProjectId(), request.title(), request.description(),
            request.type(), request.priority(), request.assigneeId(), id, request.startAt(), request.dueAt(),
            request.estimateMinutes(), request.milestoneId()));
  }

  @GetMapping("/tasks/{id}/dependencies")
  public ApiResponse<List<Map<String, Object>>> dependencies(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(tasks.listDependencies(user, id));
  }

  @PostMapping("/tasks/{id}/dependencies")
  public ApiResponse<Void> addDependency(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @RequestBody DependencyRequest request) {
    tasks.addDependency(user, id, request.dependsOnTaskId());
    return ApiResponse.ok();
  }

  @GetMapping("/tasks/{id}/activity")
  public ApiResponse<List<Map<String, Object>>> activity(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(tasks.activity(user, id));
  }

  @PostMapping("/tasks/batch-update")
  public ApiResponse<Integer> batchUpdate(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID projectId, @RequestBody BatchRequest request) {
    return ApiResponse.ok(tasks.batchUpdate(user, projectId, request.taskIds(), request.patch()));
  }

  @GetMapping("/tasks/{id}/comments")
  public ApiResponse<List<CommentService.CommentView>> listComments(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(comments.list(user, id));
  }

  @PostMapping("/tasks/{id}/comments")
  public ResponseEntity<Object> addComment(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @Valid @RequestBody CommentRequest request,
      @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
    // 评论同样支持幂等，避免移动端重试产生重复评论
    return idempotency.once(user.id(), "comment.create:" + id, idempotencyKey,
        idempotency.fingerprint(request),
        () -> comments.create(user, id, request.content(), request.parentId()));
  }

  @DeleteMapping("/comments/{id}")
  public ApiResponse<Void> deleteComment(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    comments.delete(user, id);
    return ApiResponse.ok();
  }

  @GetMapping("/tasks/{id}/tags")
  public ApiResponse<List<TagService.TagView>> taskTags(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(tags.ofTask(user, id));
  }

  @PostMapping("/tasks/{id}/tags/{tagId}")
  public ApiResponse<Void> attachTag(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @PathVariable UUID tagId) {
    tags.addToTask(user, id, tagId);
    return ApiResponse.ok();
  }

  @DeleteMapping("/tasks/{id}/tags/{tagId}")
  public ApiResponse<Void> detachTag(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @PathVariable UUID tagId) {
    tags.removeFromTask(user, id, tagId);
    return ApiResponse.ok();
  }
}
