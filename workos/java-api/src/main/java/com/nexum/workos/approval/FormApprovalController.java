package com.nexum.workos.approval;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.AuthInterceptor;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 表单与审批 REST 接口，遵循 agent-contract 3.3。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@RestController
@RequestMapping("/api")
public class FormApprovalController {
  private final FormApprovalService forms;

  public FormApprovalController(FormApprovalService forms) {
    this.forms = forms;
  }

  public record FormRequest(String name, String description, String category, UUID approverId) {}

  public record VersionRequest(List<Map<String, Object>> fields) {}

  public record PublishRequest(UUID versionId) {}

  public record RequestRequest(UUID formId, String title, Map<String, Object> values) {}

  public record ApproveRequest(String comment) {}

  public record RejectRequest(String comment, Boolean requireSupplement) {}

  public record DelegateRequest(UUID toUserId, String comment) {}

  @PostMapping("/forms")
  public ApiResponse<Map<String, Object>> createForm(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody FormRequest request) {
    return ApiResponse.ok(forms.createForm(user, organizationId, request.name(), request.description(),
        request.category(), request.approverId()));
  }

  @GetMapping("/forms")
  public ApiResponse<List<Map<String, Object>>> listForms(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(forms.listForms(user, organizationId));
  }

  @GetMapping("/forms/{id}")
  public ApiResponse<Map<String, Object>> formDetail(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id) {
    return ApiResponse.ok(forms.formDetail(user, organizationId, id));
  }

  @PostMapping("/forms/{id}/versions")
  public ApiResponse<Map<String, Object>> createVersion(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody VersionRequest request) {
    return ApiResponse.ok(forms.createVersion(user, organizationId, id, request.fields()));
  }

  @PostMapping("/forms/{id}/publish")
  public ApiResponse<Map<String, Object>> publish(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id, @RequestBody PublishRequest request) {
    return ApiResponse.ok(forms.publish(user, organizationId, id, request.versionId()));
  }

  @PostMapping("/requests")
  public ApiResponse<Map<String, Object>> createRequest(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody RequestRequest request) {
    return ApiResponse.ok(forms.createRequest(user, organizationId, request.formId(), request.title(),
        request.values()));
  }

  @GetMapping("/requests")
  public ApiResponse<PageResult<Map<String, Object>>> listRequests(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(defaultValue = "false") boolean mine, @RequestParam(required = false) String status,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(forms.listRequests(user, organizationId, mine, status, page, size));
  }

  @GetMapping("/requests/{id}")
  public ApiResponse<Map<String, Object>> requestDetail(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(forms.requestDetail(user, organizationId, id));
  }

  @PostMapping("/requests/{id}/submit")
  public ApiResponse<Map<String, Object>> submit(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id) {
    return ApiResponse.ok(forms.submit(user, organizationId, id));
  }

  @PostMapping("/requests/{id}/withdraw")
  public ApiResponse<Map<String, Object>> withdraw(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id) {
    return ApiResponse.ok(forms.withdraw(user, organizationId, id));
  }

  @GetMapping("/approvals")
  public ApiResponse<PageResult<Map<String, Object>>> pendingApprovals(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) String status,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(forms.pendingApprovals(user, organizationId, status, page, size));
  }

  @GetMapping("/approvals/{id}/history")
  public ApiResponse<Map<String, Object>> history(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id) {
    return ApiResponse.ok(forms.approvalHistory(user, organizationId, id));
  }

  @PostMapping("/approvals/{id}/approve")
  public ApiResponse<Map<String, Object>> approve(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id, @RequestBody(required = false) ApproveRequest request) {
    return ApiResponse.ok(forms.approve(user, organizationId, id, request == null ? null : request.comment()));
  }

  @PostMapping("/approvals/{id}/reject")
  public ApiResponse<Map<String, Object>> reject(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id, @RequestBody RejectRequest request) {
    return ApiResponse.ok(forms.reject(user, organizationId, id, request.comment(), request.requireSupplement()));
  }

  @PostMapping("/approvals/{id}/delegate")
  public ApiResponse<Map<String, Object>> delegate(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id, @RequestBody DelegateRequest request) {
    return ApiResponse.ok(forms.delegate(user, organizationId, id, request.toUserId(), request.comment()));
  }
}
