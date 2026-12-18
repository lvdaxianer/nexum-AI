package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.security.AuthInterceptor;
import com.nexum.workos.service.OrgService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class OrgController {
  private final OrgService orgs;

  public OrgController(OrgService orgs) {
    this.orgs = orgs;
  }

  public record CreateOrgRequest(@NotBlank @Size(max = 128) String name, @NotBlank @Size(max = 64) String code,
      String industry) {}

  public record UpdateOrgRequest(String name, String industry, String contactName, String contactEmail, String timezone) {}

  public record InviteRequest(@NotBlank String identifier, String roleCode) {}

  public record CreateDeptRequest(@NotBlank String name, String code, UUID parentId) {}

  public record CreateTeamRequest(@NotBlank String name, String description, UUID departmentId) {}

  public record CreateWorkspaceRequest(@NotBlank String name, @NotBlank String code, String description) {}

  /**
   * 成员角色变更请求。
   *
   * @param roleCode 目标角色编码（内置组织角色或组织自定义角色）
   */
  public record ChangeRoleRequest(@NotBlank String roleCode) {}

  /**
   * 成员数据范围变更请求。
   *
   * @param dataScope 目标数据范围（self/project/team/department/organization）
   */
  public record ChangeScopeRequest(@NotBlank String dataScope) {}

  /**
   * 批量邀请请求。
   *
   * @param identifiers 被邀请人用户名或邮箱列表
   * @param roleCode 授予角色
   * @param dataScope 数据范围
   */
  public record BatchInviteRequest(@jakarta.validation.constraints.NotEmpty List<String> identifiers, String roleCode,
      String dataScope) {}

  /**
   * 批量成员角色请求。
   *
   * @param userIds 目标成员用户 ID 列表
   * @param roleCode 目标角色编码
   */
  public record BatchRoleRequest(@jakarta.validation.constraints.NotEmpty List<UUID> userIds, @NotBlank String roleCode) {}

  @GetMapping("/organizations")
  public ApiResponse<List<OrgService.OrganizationView>> list(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    return ApiResponse.ok(orgs.myOrganizations(user));
  }

  @PostMapping("/organizations")
  public ApiResponse<OrgService.OrganizationView> create(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @Valid @RequestBody CreateOrgRequest request) {
    return ApiResponse.ok(orgs.createOrganization(user, request.name(), request.code(), request.industry()));
  }

  @GetMapping("/organizations/{id}")
  public ApiResponse<Map<String, Object>> get(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    var org = orgs.requireOrganization(user, id);
    Map<String, Object> result = new java.util.LinkedHashMap<>();
    result.put("id", org.getId());
    result.put("name", org.getName());
    result.put("code", org.getCode());
    result.put("industry", org.getIndustry());
    result.put("plan", org.getPlan());
    result.put("status", org.getStatus());
    result.put("maxUsers", org.getMaxUsers());
    result.put("maxProjects", org.getMaxProjects());
    result.put("timezone", org.getTimezone());
    return ApiResponse.ok(result);
  }

  @PutMapping("/organizations/{id}")
  public ApiResponse<Void> update(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @RequestBody UpdateOrgRequest request) {
    orgs.updateOrganization(user, id, request.name(), request.industry(), request.contactName(),
        request.contactEmail(), request.timezone());
    return ApiResponse.ok();
  }

  @GetMapping("/organizations/{id}/members")
  public ApiResponse<List<OrgService.MemberView>> members(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    return ApiResponse.ok(orgs.listMembers(user, id));
  }

  @PostMapping("/organizations/{id}/members/invite")
  public ApiResponse<OrgService.MemberView> invite(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @Valid @RequestBody InviteRequest request) {
    return ApiResponse.ok(orgs.inviteMember(user, id, request.identifier(), request.roleCode()));
  }

  @DeleteMapping("/organizations/{id}/members/{userId}")
  public ApiResponse<Void> removeMember(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @PathVariable UUID userId) {
    orgs.removeMember(user, id, userId);
    return ApiResponse.ok();
  }

  /**
   * 修改成员角色（所有者与最后一名所有者受保护）。
   *
   * @param user 当前用户
   * @param id 组织 ID
   * @param userId 目标成员用户 ID
   * @param request 角色变更请求
   * @return 更新后的成员视图
   */
  @PatchMapping("/organizations/{id}/members/{userId}/role")
  public ApiResponse<OrgService.MemberView> changeMemberRole(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id, @PathVariable UUID userId,
      @Valid @RequestBody ChangeRoleRequest request) {
    return ApiResponse.ok(orgs.changeMemberRole(user, id, userId, request.roleCode()));
  }

  /**
   * 修改成员数据范围。
   *
   * @param user 当前用户
   * @param id 组织 ID
   * @param userId 目标成员用户 ID
   * @param request 范围变更请求
   * @return 更新后的成员视图
   */
  @PatchMapping("/organizations/{id}/members/{userId}/data-scope")
  public ApiResponse<OrgService.MemberView> changeMemberDataScope(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id, @PathVariable UUID userId,
      @Valid @RequestBody ChangeScopeRequest request) {
    return ApiResponse.ok(orgs.changeMemberDataScope(user, id, userId, request.dataScope()));
  }

  /**
   * 批量邀请成员。
   *
   * @param user 当前用户
   * @param id 组织 ID
   * @param request 批量邀请请求
   * @return 成功项、失败项与统计
   */
  @PostMapping("/organizations/{id}/members/batch-invite")
  public ApiResponse<Map<String, Object>> batchInvite(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @Valid @RequestBody BatchInviteRequest request) {
    return ApiResponse.ok(orgs.batchInvite(user, id, request.identifiers(), request.roleCode(), request.dataScope()));
  }

  /**
   * 批量修改成员角色。
   *
   * @param user 当前用户
   * @param id 组织 ID
   * @param request 批量角色请求
   * @return 成功项、失败项与统计
   */
  @PostMapping("/organizations/{id}/members/batch-role")
  public ApiResponse<Map<String, Object>> batchRole(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @Valid @RequestBody BatchRoleRequest request) {
    return ApiResponse.ok(orgs.batchAssignRole(user, id, request.userIds(), request.roleCode()));
  }

  @GetMapping("/organizations/{id}/departments")
  public ApiResponse<List<Map<String, Object>>> departments(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(orgs.listDepartments(user, id));
  }

  @PostMapping("/organizations/{id}/departments")
  public ApiResponse<Map<String, Object>> createDepartment(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id,
      @Valid @RequestBody CreateDeptRequest request) {
    return ApiResponse.ok(orgs.createDepartment(user, id, request.name(), request.code(), request.parentId()));
  }

  @GetMapping("/organizations/{id}/teams")
  public ApiResponse<List<Map<String, Object>>> teams(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    return ApiResponse.ok(orgs.listTeams(user, id));
  }

  @PostMapping("/organizations/{id}/teams")
  public ApiResponse<Map<String, Object>> createTeam(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @Valid @RequestBody CreateTeamRequest request) {
    return ApiResponse.ok(orgs.createTeam(user, id, request.name(), request.description(), request.departmentId()));
  }

  @GetMapping("/workspaces")
  public ApiResponse<List<OrgService.WorkspaceView>> workspaces(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(orgs.listWorkspaces(user, organizationId));
  }

  @PostMapping("/workspaces")
  public ApiResponse<OrgService.WorkspaceView> createWorkspace(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @Valid @RequestBody CreateWorkspaceRequest request) {
    return ApiResponse.ok(orgs.createWorkspace(user, organizationId, request.name(), request.code(), request.description()));
  }
}
