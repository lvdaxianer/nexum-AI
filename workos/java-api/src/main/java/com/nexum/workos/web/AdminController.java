package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.domain.Announcement;
import com.nexum.workos.domain.FeatureFlag;
import com.nexum.workos.domain.SystemConfig;
import com.nexum.workos.security.AuthInterceptor;
import com.nexum.workos.service.AdminService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class AdminController {
  private final AdminService admin;

  public AdminController(AdminService admin) {
    this.admin = admin;
  }

  public record CreateAnnouncementRequest(@NotBlank String title, @NotBlank String content, String level,
      Instant publishAt, Instant expireAt, boolean pinned) {}

  public record FlagRequest(boolean enabled) {}

  public record ConfigRequest(@NotBlank String value) {}

  @GetMapping("/audit-logs")
  public ApiResponse<PageResult<Map<String, Object>>> auditLogs(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam Map<String, String> params) {
    int page = Integer.parseInt(params.getOrDefault("page", "0"));
    int size = Math.min(Integer.parseInt(params.getOrDefault("size", "20")), 100);
    Map<String, String> filters = new HashMap<>(params);
    filters.remove("page");
    filters.remove("size");
    return ApiResponse.ok(admin.auditLogs(user, filters, page, size));
  }

  @GetMapping("/login-logs")
  public ApiResponse<PageResult<Map<String, Object>>> loginLogs(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam Map<String, String> params) {
    int page = Integer.parseInt(params.getOrDefault("page", "0"));
    int size = Math.min(Integer.parseInt(params.getOrDefault("size", "20")), 100);
    Map<String, String> filters = new HashMap<>(params);
    filters.remove("page");
    filters.remove("size");
    return ApiResponse.ok(admin.loginLogs(user, filters, page, size));
  }

  @GetMapping("/job-executions")
  public ApiResponse<List<Map<String, Object>>> jobExecutions(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    return ApiResponse.ok(admin.jobExecutions(user));
  }

  @GetMapping("/announcements")
  public ApiResponse<List<Map<String, Object>>> announcements(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam(defaultValue = "true") boolean publishedOnly) {
    return ApiResponse.ok(admin.listAnnouncements(user, publishedOnly));
  }

  @PostMapping("/announcements")
  public ApiResponse<Announcement> createAnnouncement(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @Valid @RequestBody CreateAnnouncementRequest request) {
    return ApiResponse.ok(admin.createAnnouncement(user, request.title(), request.content(), request.level(),
        request.publishAt(), request.expireAt(), request.pinned()));
  }

  @PostMapping("/announcements/{id}/publish")
  public ApiResponse<Void> publish(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    admin.publishAnnouncement(user, id);
    return ApiResponse.ok();
  }

  @PostMapping("/announcements/{id}/withdraw")
  public ApiResponse<Void> withdraw(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    admin.withdrawAnnouncement(user, id);
    return ApiResponse.ok();
  }

  @GetMapping("/feature-flags")
  public ApiResponse<List<FeatureFlag>> flags(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    return ApiResponse.ok(admin.listFlags(user));
  }

  @PutMapping("/feature-flags/{key}")
  public ApiResponse<FeatureFlag> updateFlag(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable String key, @RequestBody FlagRequest request) {
    return ApiResponse.ok(admin.updateFlag(user, key, request.enabled()));
  }

  @GetMapping("/system-config")
  public ApiResponse<List<SystemConfig>> configs(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    return ApiResponse.ok(admin.listConfigs(user));
  }

  @PutMapping("/system-config/{key}")
  public ApiResponse<SystemConfig> updateConfig(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable String key, @Valid @RequestBody ConfigRequest request) {
    return ApiResponse.ok(admin.updateConfig(user, key, request.value()));
  }
}
