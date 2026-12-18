package com.nexum.workos.knowledge;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.security.AuthInterceptor;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

/** 知识空间与空间内页面树：/api/knowledge/spaces。 */
@RestController
@RequestMapping("/api/knowledge/spaces")
public class KnowledgeSpaceController {
  private final KnowledgeService knowledge;

  public KnowledgeSpaceController(KnowledgeService knowledge) {
    this.knowledge = knowledge;
  }

  public record CreateSpaceRequest(@NotBlank String name, String description, String visibility) {}

  public record CreatePageRequest(@NotBlank String title, String content, UUID parentPageId, List<String> labels,
      Integer sortOrder) {}

  @GetMapping
  public ApiResponse<List<KnowledgeService.SpaceView>> list(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) String keyword) {
    return ApiResponse.ok(knowledge.listSpaces(user, organizationId, keyword));
  }

  @PostMapping
  public ApiResponse<KnowledgeService.SpaceView> create(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @Valid @RequestBody CreateSpaceRequest request) {
    return ApiResponse.ok(knowledge.createSpace(user, organizationId, request.name(), request.description(),
        request.visibility()));
  }

  @GetMapping("/{id}")
  public ApiResponse<KnowledgeService.SpaceView> detail(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(knowledge.spaceDetail(user, id));
  }

  @PutMapping("/{id}")
  public ApiResponse<KnowledgeService.SpaceView> update(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(knowledge.updateSpace(user, id, patch));
  }

  @DeleteMapping("/{id}")
  public ApiResponse<Void> delete(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    knowledge.deleteSpace(user, id);
    return ApiResponse.ok();
  }

  @GetMapping("/{id}/pages")
  public ApiResponse<List<KnowledgeService.PageSummary>> pages(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @RequestParam(required = false) String status, @RequestParam(required = false) String keyword) {
    return ApiResponse.ok(knowledge.listPages(user, id, status, keyword));
  }

  @GetMapping("/{id}/tree")
  public ApiResponse<List<KnowledgeService.PageNode>> tree(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(knowledge.spaceTree(user, id));
  }

  @PostMapping("/{id}/pages")
  public ApiResponse<KnowledgeService.PageDetail> createPage(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @Valid @RequestBody CreatePageRequest request) {
    return ApiResponse.ok(knowledge.createPage(user, id, request.title(), request.content(), request.parentPageId(),
        request.labels(), request.sortOrder()));
  }
}
