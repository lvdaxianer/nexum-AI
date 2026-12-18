package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.security.AuthInterceptor;
import com.nexum.workos.service.RoleService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

/**
 * 组织自定义角色接口。
 *
 * <p>角色资源统一以 {@code /api/roles} 为入口，组织上下文通过 query param {@code organizationId}
 * 传入；成员授权、继承关系作为角色子资源挂在角色路径下。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@RestController
@RequestMapping("/api")
public class RoleController {
  private final RoleService roles;

  /**
   * 构造角色控制器。
   *
   * @param roles 角色服务
   */
  public RoleController(RoleService roles) {
    this.roles = roles;
  }

  /**
   * 创建角色请求。
   *
   * @param code 角色编码
   * @param name 角色名称
   * @param description 角色描述
   * @param permissions 初始权限
   * @param inherits 父角色 ID 列表
   * @param expiresAt 角色过期时间
   */
  public record CreateRoleRequest(@NotBlank String code, @NotBlank String name, String description,
      List<RoleService.PermissionGrant> permissions, List<UUID> inherits, java.time.Instant expiresAt) {}

  /**
   * 批量授权请求。
   *
   * @param userIds 目标用户
   * @param expiresAt 授权过期时间
   */
  public record AssignMembersRequest(@jakarta.validation.constraints.NotEmpty List<UUID> userIds,
      java.time.Instant expiresAt) {}

  /**
   * 新增继承关系请求。
   *
   * @param parentRoleId 父角色 ID
   */
  public record InheritRequest(@jakarta.validation.constraints.NotNull UUID parentRoleId) {}

  /**
   * 查询组织角色列表。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @return 角色视图列表
   */
  @GetMapping("/roles")
  public ApiResponse<List<RoleService.RoleView>> list(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId) {
    return ApiResponse.ok(roles.list(user, organizationId));
  }

  /**
   * 创建自定义角色。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param request 创建请求
   * @return 新角色视图
   */
  @PostMapping("/roles")
  public ApiResponse<RoleService.RoleView> create(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @Valid @RequestBody CreateRoleRequest request) {
    return ApiResponse.ok(roles.create(user, organizationId,
        new RoleService.CreateRoleRequest(request.code(), request.name(), request.description(),
            request.permissions(), request.inherits(), request.expiresAt())));
  }

  /**
   * 查询角色详情。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param id 角色 ID
   * @return 角色视图
   */
  @GetMapping("/roles/{id}")
  public ApiResponse<RoleService.RoleView> detail(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id) {
    return ApiResponse.ok(roles.detail(user, organizationId, id));
  }

  /**
   * 更新角色（名称、描述、权限、继承、过期时间）。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param id 角色 ID
   * @param patch 待更新字段
   * @return 更新后的角色视图
   */
  @PutMapping("/roles/{id}")
  public ApiResponse<RoleService.RoleView> update(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id, @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(roles.update(user, organizationId, id, patch));
  }

  /**
   * 删除角色。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param id 角色 ID
   * @return 空响应
   */
  @DeleteMapping("/roles/{id}")
  public ApiResponse<Void> delete(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id) {
    roles.delete(user, organizationId, id);
    return ApiResponse.ok();
  }

  /**
   * 批量给成员授予角色。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param id 角色 ID
   * @param request 授权请求
   * @return 授权结果统计
   */
  @PostMapping("/roles/{id}/members")
  public ApiResponse<Map<String, Object>> assign(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id, @Valid @RequestBody AssignMembersRequest request) {
    return ApiResponse.ok(roles.assign(user, organizationId, id, request.userIds(), request.expiresAt()));
  }

  /**
   * 查询角色已授权成员。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param id 角色 ID
   * @return 成员授权列表
   */
  @GetMapping("/roles/{id}/members")
  public ApiResponse<List<Map<String, Object>>> members(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id) {
    return ApiResponse.ok(roles.members(user, organizationId, id));
  }

  /**
   * 撤销成员的角色授权。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param id 角色 ID
   * @param userId 目标用户
   * @return 空响应
   */
  @DeleteMapping("/roles/{id}/members/{userId}")
  public ApiResponse<Void> revoke(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id, @PathVariable UUID userId) {
    roles.revoke(user, organizationId, id, userId);
    return ApiResponse.ok();
  }

  /**
   * 新增角色继承关系。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param id 子角色 ID
   * @param request 继承请求
   * @return 空响应
   */
  @PostMapping("/roles/{id}/inherits")
  public ApiResponse<Void> inherit(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id, @Valid @RequestBody InheritRequest request) {
    roles.addInheritance(user, organizationId, id, request.parentRoleId());
    return ApiResponse.ok();
  }

  /**
   * 删除角色继承关系。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param id 子角色 ID
   * @param parentRoleId 父角色 ID
   * @return 空响应
   */
  @DeleteMapping("/roles/{id}/inherits/{parentRoleId}")
  public ApiResponse<Void> removeInherit(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id, @PathVariable UUID parentRoleId) {
    roles.removeInheritance(user, organizationId, id, parentRoleId);
    return ApiResponse.ok();
  }
}
