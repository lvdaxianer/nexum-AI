package com.nexum.workos.okr;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.AuthInterceptor;
import java.math.BigDecimal;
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
 * 目标与 OKR REST 接口，路径与字段遵循 workos/docs/agent-contract.md 3.1。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@RestController
@RequestMapping("/api")
public class OkrController {
  private final OkrService okr;

  public OkrController(OkrService okr) {
    this.okr = okr;
  }

  public record CycleRequest(String name, String periodType,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate) {}

  public record CycleStatusRequest(String status, String comment) {}

  public record GoalRequest(UUID cycleId, UUID parentGoalId, String title, String description, String level,
      UUID ownerId, String visibility, String priority,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate, BigDecimal budget, String riskLevel) {}

  public record KeyResultRequest(String title, String metricType, BigDecimal startValue, BigDecimal targetValue,
      BigDecimal currentValue, String unit, String trend, Integer confidence, BigDecimal weight,
      UUID linkedTaskId, UUID linkedProjectId) {}

  public record ProgressRequest(BigDecimal currentValue, String note) {}

  public record CheckInRequest(String summary, Integer confidence, String risks, String actions) {}

  public record ScoreRequest(BigDecimal score, String comment) {}

  @PostMapping("/okr-cycles")
  public ApiResponse<Map<String, Object>> createCycle(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody CycleRequest request) {
    return ApiResponse.ok(okr.createCycle(user, organizationId, request.name(), request.periodType(),
        request.startDate(), request.endDate()));
  }

  @GetMapping("/okr-cycles")
  public ApiResponse<List<Map<String, Object>>> listCycles(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(okr.listCycles(user, organizationId));
  }

  @PostMapping("/okr-cycles/{id}/status")
  public ApiResponse<Map<String, Object>> updateCycleStatus(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody CycleStatusRequest request) {
    return ApiResponse.ok(okr.updateCycleStatus(user, organizationId, id, request.status(), request.comment()));
  }

  @PostMapping("/goals")
  public ApiResponse<Map<String, Object>> createGoal(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody GoalRequest request) {
    return ApiResponse.ok(okr.createGoal(user, organizationId, request.cycleId(), request.parentGoalId(),
        request.title(), request.description(), request.level(), request.ownerId(), request.visibility(),
        request.priority(), request.startDate(), request.endDate(), request.budget(), request.riskLevel()));
  }

  @GetMapping("/goals")
  public ApiResponse<PageResult<Map<String, Object>>> listGoals(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) UUID cycleId, @RequestParam(required = false) String level,
      @RequestParam(required = false) UUID ownerId, @RequestParam(required = false) String keyword,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(okr.listGoals(user, organizationId, cycleId, level, ownerId, keyword, page, size));
  }

  @GetMapping("/goals/tree")
  public ApiResponse<List<Map<String, Object>>> goalTree(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) UUID cycleId) {
    return ApiResponse.ok(okr.goalTree(user, organizationId, cycleId));
  }

  @GetMapping("/goals/{id}")
  public ApiResponse<Map<String, Object>> goalDetail(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(okr.goalDetail(user, organizationId, id));
  }

  @PatchMapping("/goals/{id}")
  public ApiResponse<Map<String, Object>> updateGoal(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(okr.updateGoal(user, organizationId, id, patch));
  }

  @DeleteMapping("/goals/{id}")
  public ApiResponse<Void> deleteGoal(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id) {
    okr.deleteGoal(user, organizationId, id);
    return ApiResponse.ok();
  }

  @PostMapping("/goals/{id}/key-results")
  public ApiResponse<Map<String, Object>> createKeyResult(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody KeyResultRequest request) {
    return ApiResponse.ok(okr.createKeyResult(user, organizationId, id, request.title(), request.metricType(),
        request.startValue(), request.targetValue(), request.currentValue(), request.unit(), request.trend(),
        request.confidence(), request.weight(), request.linkedTaskId(), request.linkedProjectId()));
  }

  @PatchMapping("/key-results/{id}/progress")
  public ApiResponse<Map<String, Object>> updateProgress(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody ProgressRequest request) {
    return ApiResponse.ok(okr.updateKeyResultProgress(user, organizationId, id, request.currentValue(), request.note()));
  }

  @PostMapping("/goals/{id}/check-ins")
  public ApiResponse<Map<String, Object>> checkIn(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody CheckInRequest request) {
    return ApiResponse.ok(okr.checkIn(user, organizationId, id, request.summary(), request.confidence(),
        request.risks(), request.actions()));
  }

  @PostMapping("/goals/{id}/score")
  public ApiResponse<Map<String, Object>> score(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody ScoreRequest request) {
    return ApiResponse.ok(okr.score(user, organizationId, id, request.score(), request.comment()));
  }

  @PostMapping("/goals/{id}/review")
  public ApiResponse<Map<String, Object>> review(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody Map<String, Object> body) {
    return ApiResponse.ok(okr.review(user, organizationId, id, body));
  }
}
