package com.nexum.workos.resource;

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
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 工时、容量、资源分配与成本 REST 接口，遵循 agent-contract 3.2。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@RestController
@RequestMapping("/api")
public class ResourceController {
  private final ResourceService resources;

  public ResourceController(ResourceService resources) {
    this.resources = resources;
  }

  public record WorklogRequest(UUID projectId, UUID taskId,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate workDate, Integer minutes, String description,
      String workType, String costCenter, Boolean billable, String overflowReason) {}

  public record SubmitRequest(List<UUID> ids) {}

  public record ApproveRequest(String decision, String comment) {}

  public record ReverseRequest(String reason) {}

  public record AllocationRequest(UUID userId, UUID projectId,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate, Integer plannedMinutes, String role) {}

  public record RateCardRequest(UUID userId, UUID teamId, BigDecimal hourlyRate, String currency,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate effectiveFrom) {}

  @PostMapping("/worklogs")
  public ApiResponse<Map<String, Object>> createWorklog(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
      @RequestBody WorklogRequest request) {
    return ApiResponse.ok(resources.createWorklog(user, organizationId, request.projectId(), request.taskId(),
        request.workDate(), request.minutes(), request.description(), request.workType(), request.costCenter(),
        request.billable(), request.overflowReason(), idempotencyKey));
  }

  @GetMapping("/worklogs")
  public ApiResponse<PageResult<Map<String, Object>>> listWorklogs(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) UUID projectId, @RequestParam(required = false) UUID userId,
      @RequestParam(required = false) String status,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(resources.listWorklogs(user, organizationId, projectId, userId, status, from, to, page, size));
  }

  @PostMapping("/worklogs/submit")
  public ApiResponse<Map<String, Object>> submit(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @RequestBody SubmitRequest request) {
    return ApiResponse.ok(resources.submit(user, organizationId, request.ids()));
  }

  @PostMapping("/worklogs/{id}/approve")
  public ApiResponse<Map<String, Object>> approve(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id, @RequestBody ApproveRequest request) {
    return ApiResponse.ok(resources.approve(user, organizationId, id, request.decision(), request.comment()));
  }

  @PostMapping("/worklogs/{id}/reverse")
  public ApiResponse<Map<String, Object>> reverse(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id, @RequestBody ReverseRequest request) {
    return ApiResponse.ok(resources.reverse(user, organizationId, id, request.reason()));
  }

  @GetMapping("/capacity")
  public ApiResponse<Map<String, Object>> capacity(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId,
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
      @RequestParam(required = false) UUID teamId) {
    return ApiResponse.ok(resources.capacity(user, organizationId, from, to, teamId));
  }

  @GetMapping("/allocations")
  public ApiResponse<List<Map<String, Object>>> listAllocations(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) UUID projectId, @RequestParam(required = false) UUID userId) {
    return ApiResponse.ok(resources.listAllocations(user, organizationId, projectId, userId));
  }

  @PostMapping("/allocations")
  public ApiResponse<Map<String, Object>> createAllocation(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody AllocationRequest request) {
    return ApiResponse.ok(resources.createAllocation(user, organizationId, request.userId(), request.projectId(),
        request.startDate(), request.endDate(), request.plannedMinutes(), request.role()));
  }

  @PatchMapping("/allocations/{id}")
  public ApiResponse<Map<String, Object>> updateAllocation(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(resources.updateAllocation(user, organizationId, id, patch));
  }

  @PostMapping("/rate-cards")
  public ApiResponse<Map<String, Object>> createRateCard(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody RateCardRequest request) {
    return ApiResponse.ok(resources.createRateCard(user, organizationId, request.userId(), request.teamId(),
        request.hourlyRate(), request.currency(), request.effectiveFrom()));
  }

  @GetMapping("/projects/{id}/cost")
  public ApiResponse<Map<String, Object>> projectCost(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(resources.projectCost(user, organizationId, id));
  }
}
