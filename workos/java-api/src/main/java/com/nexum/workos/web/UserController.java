package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.AuthInterceptor;
import com.nexum.workos.security.AuthService;
import com.nexum.workos.service.UserService;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/users")
public class UserController {
  private final UserService users;
  private final AuthService auth;

  public UserController(UserService users, AuthService auth) {
    this.users = users;
    this.auth = auth;
  }

  @GetMapping
  public ApiResponse<PageResult<UserService.UserView>> list(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @RequestParam(required = false) String keyword,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(users.list(user, organizationId, keyword, page, Math.min(size, 100)));
  }

  @GetMapping("/me")
  public ApiResponse<UserService.ProfileView> me(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    return ApiResponse.ok(users.profile(auth.requireUser(user.id())));
  }

  @GetMapping("/{id}")
  public ApiResponse<UserService.ProfileView> get(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id) {
    if (!user.id().equals(id) && !user.has("organization.manage_members") && !user.platformAdmin()) {
      throw com.nexum.workos.common.ApiException.forbidden("没有权限查看该用户");
    }
    return ApiResponse.ok(users.profile(auth.requireUser(id)));
  }

  @PutMapping("/{id}")
  public ApiResponse<UserService.ProfileView> update(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(users.updateProfile(user, id, patch));
  }

  @PostMapping("/{id}/disable")
  public ApiResponse<Void> disable(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    users.setStatus(user, id, "disabled");
    return ApiResponse.ok();
  }

  @PostMapping("/{id}/enable")
  public ApiResponse<Void> enable(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    users.setStatus(user, id, "active");
    return ApiResponse.ok();
  }

  @GetMapping("/{id}/login-history")
  public ApiResponse<List<Map<String, Object>>> loginHistory(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID id, @RequestParam(defaultValue = "20") int limit) {
    return ApiResponse.ok(users.loginHistory(user, id, Math.min(limit, 100)));
  }

  @GetMapping("/{id}/effective-permissions")
  public ApiResponse<Map<String, Object>> effectivePermissions(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    if (!user.id().equals(id) && !user.platformAdmin()) {
      boolean manager = user.orgPermissions().values().stream().anyMatch(p -> p.contains("organization.manage_members"));
      if (!manager) throw com.nexum.workos.common.ApiException.forbidden("没有权限查看");
    }
    var target = auth.me(id);
    return ApiResponse.ok(Map.of(
        "userId", id,
        "platformAdmin", target.platformAdmin(),
        "orgPermissions", target.orgPermissions()));
  }
}
