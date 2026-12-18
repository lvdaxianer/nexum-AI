package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.security.AuthInterceptor;
import com.nexum.workos.service.MilestoneService;
import com.nexum.workos.service.WorkflowConfigService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

/**
 * 项目交付配置接口：里程碑与可配置状态流。
 *
 * @author lvdaxianer@yeah.net
 */
@RestController
@RequestMapping("/api")
public class DeliveryConfigController {
  private final MilestoneService milestones;
  private final WorkflowConfigService workflow;

  public DeliveryConfigController(MilestoneService milestones, WorkflowConfigService workflow) {
    this.milestones = milestones;
    this.workflow = workflow;
  }

  public record MilestoneRequest(@NotBlank String name, String description, Instant dueAt, Integer sortOrder) {}

  @GetMapping("/projects/{projectId}/milestones")
  public ApiResponse<List<MilestoneService.MilestoneView>> milestones(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID projectId) {
    return ApiResponse.ok(milestones.list(user, projectId));
  }

  @PostMapping("/projects/{projectId}/milestones")
  public ApiResponse<MilestoneService.MilestoneView> createMilestone(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID projectId,
      @Valid @RequestBody MilestoneRequest request) {
    return ApiResponse.ok(milestones.create(user, projectId, request.name(), request.description(),
        request.dueAt(), request.sortOrder()));
  }

  @PutMapping("/milestones/{id}")
  public ApiResponse<MilestoneService.MilestoneView> updateMilestone(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(milestones.update(user, id, patch));
  }

  @DeleteMapping("/milestones/{id}")
  public ApiResponse<Void> deleteMilestone(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    milestones.delete(user, id);
    return ApiResponse.ok(null);
  }

  @GetMapping("/projects/{projectId}/workflow-config")
  public ApiResponse<WorkflowConfigService.WorkflowDef> workflow(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID projectId) {
    return ApiResponse.ok(workflow.get(user, projectId));
  }

  @PutMapping("/projects/{projectId}/workflow-config")
  public ApiResponse<WorkflowConfigService.WorkflowDef> replaceWorkflow(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID projectId,
      @RequestBody WorkflowConfigService.WorkflowDef def) {
    return ApiResponse.ok(workflow.replace(user, projectId, def));
  }
}
