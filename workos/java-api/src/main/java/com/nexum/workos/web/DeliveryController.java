package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.AuthInterceptor;
import com.nexum.workos.service.ApprovalService;
import com.nexum.workos.service.AttachmentService;
import com.nexum.workos.service.ExportService;
import com.nexum.workos.service.OpsService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * 交付中心接口：审批、附件元数据、运营摘要、异步导出。
 *
 * <p>所有接口都要求登录，并在服务层走 {@code ProjectService.requireProject} 完成组织隔离 + 项目权限校验。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@RestController
@RequestMapping("/api")
public class DeliveryController {
  private final ApprovalService approvals;
  private final AttachmentService attachments;
  private final OpsService ops;
  private final ExportService exports;

  public DeliveryController(ApprovalService approvals, AttachmentService attachments, OpsService ops,
      ExportService exports) {
    this.approvals = approvals;
    this.attachments = attachments;
    this.ops = ops;
    this.exports = exports;
  }

  public record ApprovalRequest(@NotBlank String action, String reason) {}

  public record AttachmentRequest(@NotBlank String fileName, String mimeType, @Positive long sizeBytes,
      @NotBlank String storageKey, String checksumSha256) {}

  public record ExportRequest(@NotBlank String type, Instant from, Instant to) {}

  @PostMapping("/tasks/{id}/approvals")
  public ApiResponse<ApprovalService.ApprovalView> decide(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @Valid @RequestBody ApprovalRequest request,
      @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
    return ApiResponse.ok(approvals.decide(user, id, request.action(), request.reason(), idempotencyKey));
  }

  @GetMapping("/tasks/{id}/approvals")
  public ApiResponse<List<ApprovalService.ApprovalView>> approvals(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(approvals.listByTask(user, id));
  }

  @GetMapping("/projects/{projectId}/approvals/pending")
  public ApiResponse<PageResult<ApprovalService.PendingView>> pending(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID projectId,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(approvals.pending(user, projectId, page, Math.min(size, 100)));
  }

  @GetMapping("/tasks/{id}/attachments")
  public ApiResponse<List<AttachmentService.AttachmentView>> attachments(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(attachments.list(user, id));
  }

  @PostMapping("/tasks/{id}/attachments")
  public ApiResponse<AttachmentService.AttachmentView> addAttachment(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @Valid @RequestBody AttachmentRequest request) {
    return ApiResponse.ok(attachments.register(user, id, request.fileName(), request.mimeType(),
        request.sizeBytes(), request.storageKey(), request.checksumSha256()));
  }

  @DeleteMapping("/attachments/{id}")
  public ApiResponse<Void> deleteAttachment(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    attachments.delete(user, id);
    return ApiResponse.ok(null);
  }

  @GetMapping("/projects/{projectId}/ops-summary")
  public ApiResponse<OpsService.OpsView> opsSummary(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID projectId,
      @RequestParam(required = false) Instant from, @RequestParam(required = false) Instant to,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    // 默认时间窗对齐到整分钟：运营看板不需要毫秒精度，而对齐后同一分钟内的请求共享同一份缓存，
    // 否则每次请求的 now() 都不同，缓存键永远不命中，摘要聚合会全部打到数据库。
    Instant end = to == null ? Instant.now().truncatedTo(ChronoUnit.MINUTES) : to;
    Instant start = from == null ? end.minusSeconds(30L * 24 * 3600) : from;
    return ApiResponse.ok(ops.summary(user, projectId, start, end, page, Math.min(size, 100)));
  }

  @PostMapping("/projects/{projectId}/exports")
  public ApiResponse<ExportService.ExportView> createExport(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID projectId,
      @Valid @RequestBody ExportRequest request,
      @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
    return ApiResponse.ok(exports.create(user, projectId, request.type(), request.from(), request.to(),
        idempotencyKey));
  }

  @GetMapping("/projects/{projectId}/exports")
  public ApiResponse<PageResult<ExportService.ExportView>> listExports(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID projectId,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(exports.list(user, projectId, page, Math.min(size, 100)));
  }

  @GetMapping("/exports/{id}")
  public ApiResponse<ExportService.ExportView> exportDetail(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(exports.detail(user, id));
  }

  @PostMapping("/exports/{id}/retry")
  public ApiResponse<ExportService.ExportView> retryExport(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(exports.retry(user, id));
  }

  @GetMapping("/exports/{id}/download")
  public ResponseEntity<Resource> download(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    ExportService.ExportedFile file = exports.download(user, id);
    return ResponseEntity.ok()
        .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + file.fileName() + "\"")
        .contentType(MediaType.parseMediaType("text/csv; charset=UTF-8"))
        .body(new FileSystemResource(file.path()));
  }
}
