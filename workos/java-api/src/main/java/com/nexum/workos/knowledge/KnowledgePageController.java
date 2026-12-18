package com.nexum.workos.knowledge;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.knowledge.domain.KnowledgePage;
import com.nexum.workos.security.AuthInterceptor;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

/** 知识页面：详情、编辑、状态机、回收站、版本与搜索。 */
@RestController
@RequestMapping("/api/knowledge")
public class KnowledgePageController {
  private final KnowledgeService knowledge;

  public KnowledgePageController(KnowledgeService knowledge) {
    this.knowledge = knowledge;
  }

  @GetMapping("/pages/{id}")
  public ApiResponse<KnowledgeService.PageDetail> detail(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(knowledge.pageDetail(user, id));
  }

  @PutMapping("/pages/{id}")
  public ApiResponse<KnowledgeService.PageDetail> update(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(knowledge.updatePage(user, id, patch));
  }

  @DeleteMapping("/pages/{id}")
  public ApiResponse<Void> delete(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    knowledge.deletePage(user, id);
    return ApiResponse.ok();
  }

  @PostMapping("/pages/{id}/restore")
  public ApiResponse<KnowledgeService.PageDetail> restore(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(knowledge.restorePage(user, id));
  }

  @DeleteMapping("/pages/{id}/purge")
  public ApiResponse<Void> purge(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    knowledge.purgePage(user, id);
    return ApiResponse.ok();
  }

  @PostMapping("/pages/{id}/submit-review")
  public ApiResponse<KnowledgeService.PageDetail> submitReview(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @RequestBody(required = false) Map<String, String> body) {
    return ApiResponse.ok(knowledge.transition(user, id, KnowledgePage.STATUS_IN_REVIEW, note(body)));
  }

  @PostMapping("/pages/{id}/publish")
  public ApiResponse<KnowledgeService.PageDetail> publish(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @RequestBody(required = false) Map<String, String> body) {
    return ApiResponse.ok(knowledge.transition(user, id, KnowledgePage.STATUS_PUBLISHED, note(body)));
  }

  @PostMapping("/pages/{id}/deprecate")
  public ApiResponse<KnowledgeService.PageDetail> deprecate(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @RequestBody(required = false) Map<String, String> body) {
    return ApiResponse.ok(knowledge.transition(user, id, KnowledgePage.STATUS_DEPRECATED, note(body)));
  }

  @PostMapping("/pages/{id}/archive")
  public ApiResponse<KnowledgeService.PageDetail> archive(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @RequestBody(required = false) Map<String, String> body) {
    return ApiResponse.ok(knowledge.transition(user, id, KnowledgePage.STATUS_ARCHIVED, note(body)));
  }

  @PostMapping("/pages/{id}/transition")
  public ApiResponse<KnowledgeService.PageDetail> transition(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @RequestBody Map<String, String> body) {
    return ApiResponse.ok(knowledge.transition(user, id, body == null ? null : body.get("to"), note(body)));
  }

  @GetMapping("/pages/{id}/versions")
  public ApiResponse<List<KnowledgeService.VersionSummary>> versions(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(knowledge.versionHistory(user, id));
  }

  @GetMapping("/pages/{id}/versions/{versionNo}")
  public ApiResponse<KnowledgeService.VersionDetail> version(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @PathVariable int versionNo) {
    return ApiResponse.ok(knowledge.versionDetail(user, id, versionNo));
  }

  @GetMapping("/search")
  public ApiResponse<PageResult<KnowledgeService.SearchHit>> search(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam String keyword, @RequestParam(required = false) UUID spaceId,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(knowledge.search(user, organizationId, keyword, spaceId, page, size));
  }

  @GetMapping("/recycle-bin")
  public ApiResponse<PageResult<KnowledgeService.RecycleEntry>> recycleBin(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) UUID spaceId,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(knowledge.recycleBin(user, organizationId, spaceId, page, size));
  }

  private static String note(Map<String, String> body) {
    if (body == null) return null;
    String note = body.get("note");
    return note == null ? body.get("changeNote") : note;
  }
}
