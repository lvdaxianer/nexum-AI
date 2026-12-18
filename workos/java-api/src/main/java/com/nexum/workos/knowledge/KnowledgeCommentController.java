package com.nexum.workos.knowledge;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.security.AuthInterceptor;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

/** 知识页面评论：/api/knowledge/pages/{id}/comments。 */
@RestController
@RequestMapping("/api/knowledge")
public class KnowledgeCommentController {
  private final KnowledgeCommentService comments;

  public KnowledgeCommentController(KnowledgeCommentService comments) {
    this.comments = comments;
  }

  public record CreateCommentRequest(@NotBlank String content, UUID parentCommentId) {}

  @GetMapping("/pages/{id}/comments")
  public ApiResponse<List<KnowledgeCommentService.CommentView>> list(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(comments.list(user, id));
  }

  @PostMapping("/pages/{id}/comments")
  public ApiResponse<KnowledgeCommentService.CommentView> create(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @Valid @RequestBody CreateCommentRequest request) {
    return ApiResponse.ok(comments.create(user, id, request.content(), request.parentCommentId()));
  }

  @DeleteMapping("/comments/{id}")
  public ApiResponse<Void> delete(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    comments.delete(user, id);
    return ApiResponse.ok();
  }
}
