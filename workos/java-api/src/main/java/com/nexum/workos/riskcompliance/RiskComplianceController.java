package com.nexum.workos.riskcompliance;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.AuthInterceptor;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 风险合规 REST 接口：风险登记册、控制项、合规证据、访问复核与合规统计。
 *
 * <p>组织上下文统一通过 query param {@code organizationId} 传入；读接口需要 risk.view，
 * 写接口需要 risk.manage。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@RestController
@RequestMapping("/api")
public class RiskComplianceController {
  private final RiskService risks;
  private final ControlEvidenceService controls;
  private final AccessReviewService accessReviews;
  private final ComplianceStatisticsService statistics;

  public RiskComplianceController(RiskService risks, ControlEvidenceService controls,
      AccessReviewService accessReviews, ComplianceStatisticsService statistics) {
    this.risks = risks;
    this.controls = controls;
    this.accessReviews = accessReviews;
    this.statistics = statistics;
  }

  /** 创建/登记风险请求；等级由后端计算，不接受前端传入。 */
  public record RiskRequest(String code, String title, String description, String category, Integer probability,
      Integer impact, Integer residualProbability, Integer residualImpact, UUID ownerId, String mitigation,
      String contingency, @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dueDate, UUID linkedProjectId,
      UUID linkedGoalId) {}

  /** 风险状态流转请求。 */
  public record RiskStatusRequest(String status, String comment) {}

  /** 控制项请求。 */
  public record ControlRequest(String code, String title, String objective, String frequency, UUID ownerId,
      UUID reviewerId, String evidenceType,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate effectiveFrom,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate effectiveTo, String status) {}

  /** 合规证据请求。 */
  public record EvidenceRequest(String title, String source, String fileRef, String sha256, Instant collectedAt,
      UUID collectedBy, @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate retentionUntil) {}

  /** 访问复核请求。 */
  public record AccessReviewRequest(String name, String scope,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dueDate, UUID reviewerId, String status) {}

  /** 复核项请求。 */
  public record AccessReviewItemRequest(UUID subjectUserId, String permissionCode) {}

  /** 复核决定请求。 */
  public record DecideRequest(String decision, String reason) {}

  @PostMapping("/risks")
  public ApiResponse<Map<String, Object>> createRisk(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody RiskRequest request) {
    return ApiResponse.ok(risks.createRisk(user, organizationId, request.code(), request.title(),
        request.description(), request.category(), request.probability(), request.impact(),
        request.residualProbability(), request.residualImpact(), request.ownerId(), request.mitigation(),
        request.contingency(), request.dueDate(), request.linkedProjectId(), request.linkedGoalId()));
  }

  @GetMapping("/risks")
  public ApiResponse<PageResult<Map<String, Object>>> listRisks(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) String status, @RequestParam(required = false) String level,
      @RequestParam(required = false) UUID ownerId, @RequestParam(required = false) String category,
      @RequestParam(required = false) String keyword, @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(risks.listRisks(user, organizationId, status, level, ownerId, category, keyword, page,
        size));
  }

  @GetMapping("/risks/{id}")
  public ApiResponse<Map<String, Object>> riskDetail(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(risks.riskDetail(user, organizationId, id));
  }

  @PatchMapping("/risks/{id}")
  public ApiResponse<Map<String, Object>> updateRisk(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(risks.updateRisk(user, organizationId, id, patch));
  }

  @DeleteMapping("/risks/{id}")
  public ApiResponse<Void> deleteRisk(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id) {
    risks.deleteRisk(user, organizationId, id);
    return ApiResponse.ok();
  }

  @PostMapping("/risks/{id}/status")
  public ApiResponse<Map<String, Object>> changeRiskStatus(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody RiskStatusRequest request) {
    return ApiResponse.ok(risks.changeStatus(user, organizationId, id, request.status(), request.comment()));
  }

  @PostMapping("/risks/{id}/controls")
  public ApiResponse<Map<String, Object>> createControl(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody ControlRequest request) {
    return ApiResponse.ok(controls.createControl(user, organizationId, id, request.code(), request.title(),
        request.objective(), request.frequency(), request.ownerId(), request.reviewerId(), request.evidenceType(),
        request.effectiveFrom(), request.effectiveTo(), request.status()));
  }

  @GetMapping("/risks/{id}/controls")
  public ApiResponse<List<Map<String, Object>>> listControls(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(controls.listControls(user, organizationId, id));
  }

  @PatchMapping("/controls/{id}")
  public ApiResponse<Map<String, Object>> updateControl(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(controls.updateControl(user, organizationId, id, patch));
  }

  @PostMapping("/controls/{id}/evidence")
  public ApiResponse<Map<String, Object>> addEvidence(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody EvidenceRequest request) {
    return ApiResponse.ok(controls.addEvidence(user, organizationId, id, request.title(), request.source(),
        request.fileRef(), request.sha256(), request.collectedAt(), request.collectedBy(), request.retentionUntil()));
  }

  @GetMapping("/controls/{id}/evidence")
  public ApiResponse<List<Map<String, Object>>> listEvidence(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(controls.listEvidence(user, organizationId, id));
  }

  @PostMapping("/evidence/{id}/lock")
  public ApiResponse<Map<String, Object>> lockEvidence(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(controls.lockEvidence(user, organizationId, id));
  }

  @PatchMapping("/evidence/{id}")
  public ApiResponse<Map<String, Object>> updateEvidence(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(controls.updateEvidence(user, organizationId, id, patch));
  }

  @DeleteMapping("/evidence/{id}")
  public ApiResponse<Void> deleteEvidence(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id) {
    controls.deleteEvidence(user, organizationId, id);
    return ApiResponse.ok();
  }

  @PostMapping("/access-reviews")
  public ApiResponse<Map<String, Object>> createAccessReview(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody AccessReviewRequest request) {
    return ApiResponse.ok(accessReviews.createReview(user, organizationId, request.name(), request.scope(),
        request.dueDate(), request.reviewerId(), request.status()));
  }

  @GetMapping("/access-reviews")
  public ApiResponse<List<Map<String, Object>>> listAccessReviews(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) String status) {
    return ApiResponse.ok(accessReviews.listReviews(user, organizationId, status));
  }

  @GetMapping("/access-reviews/{id}")
  public ApiResponse<Map<String, Object>> accessReviewDetail(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(accessReviews.reviewDetail(user, organizationId, id));
  }

  @PostMapping("/access-reviews/{id}/items")
  public ApiResponse<Map<String, Object>> addAccessReviewItem(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody AccessReviewItemRequest request) {
    return ApiResponse.ok(accessReviews.addItem(user, organizationId, id, request.subjectUserId(),
        request.permissionCode()));
  }

  @PostMapping("/access-review-items/{id}/decide")
  public ApiResponse<Map<String, Object>> decideAccessReviewItem(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody DecideRequest request) {
    return ApiResponse.ok(accessReviews.decide(user, organizationId, id, request.decision(), request.reason()));
  }

  @GetMapping("/compliance/statistics")
  public ApiResponse<Map<String, Object>> complianceStatistics(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(statistics.statistics(user, organizationId));
  }
}
