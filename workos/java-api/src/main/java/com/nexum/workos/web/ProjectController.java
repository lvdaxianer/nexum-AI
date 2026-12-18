package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.domain.Project;
import com.nexum.workos.security.AuthInterceptor;
import com.nexum.workos.security.Perm;
import com.nexum.workos.service.ProjectService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/projects")
public class ProjectController {
  private final ProjectService projects;

  public ProjectController(ProjectService projects) {
    this.projects = projects;
  }

  public record CreateProjectRequest(@NotBlank String name, @NotBlank String code, UUID workspaceId,
      String description, String color, UUID ownerUserId,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate) {}

  public record AddMemberRequest(UUID userId, String roleCode) {}

  @GetMapping
  public ApiResponse<List<ProjectService.ProjectView>> list(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) String keyword) {
    return ApiResponse.ok(projects.list(user, organizationId, keyword));
  }

  @PostMapping
  public ApiResponse<ProjectService.ProjectView> create(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @Valid @RequestBody CreateProjectRequest request) {
    if (request.workspaceId() == null) {
      throw new com.nexum.workos.common.ApiException(com.nexum.workos.common.ErrorCode.VALIDATION_FAILED, "workspaceId 不能为空");
    }
    return ApiResponse.ok(projects.create(user, organizationId, request.workspaceId(), request.name(), request.code(),
        request.description(), request.color(), request.ownerUserId(), request.startDate(), request.endDate()));
  }

  @GetMapping("/{id}")
  public ApiResponse<Map<String, Object>> detail(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    return ApiResponse.ok(projects.detail(user, id));
  }

  @PutMapping("/{id}")
  public ApiResponse<Map<String, Object>> update(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @RequestBody Map<String, Object> patch) {
    Project project = projects.update(user, id, patch);
    return ApiResponse.ok(Map.of("id", project.getId(), "name", project.getName(), "status", project.getStatus()));
  }

  @PostMapping("/{id}/archive")
  public ApiResponse<Void> archive(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    projects.archive(user, id);
    return ApiResponse.ok();
  }

  @DeleteMapping("/{id}")
  public ApiResponse<Void> delete(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    projects.delete(user, id);
    return ApiResponse.ok();
  }

  @GetMapping("/{id}/members")
  public ApiResponse<List<ProjectService.MemberView>> members(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(projects.members(user, id));
  }

  @PostMapping("/{id}/members")
  public ApiResponse<ProjectService.MemberView> addMember(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @RequestBody AddMemberRequest request) {
    return ApiResponse.ok(projects.addMember(user, id, request.userId(), request.roleCode()));
  }

  @DeleteMapping("/{id}/members/{userId}")
  public ApiResponse<Void> removeMember(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @PathVariable UUID userId) {
    projects.removeMember(user, id, userId);
    return ApiResponse.ok();
  }

  @GetMapping("/{id}/workflow")
  public ApiResponse<List<ProjectService.StateView>> workflow(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    projects.requireProject(user, id, Perm.PROJECT_VIEW);
    return ApiResponse.ok(projects.workflowStates(id));
  }

  @GetMapping("/{id}/statistics")
  public ApiResponse<Map<String, Object>> statistics(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    return ApiResponse.ok(projects.statistics(user, id));
  }
}
