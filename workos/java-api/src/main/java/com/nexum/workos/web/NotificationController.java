package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.security.AuthInterceptor;
import com.nexum.workos.service.NotificationService;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {
  private final NotificationService notifications;

  public NotificationController(NotificationService notifications) {
    this.notifications = notifications;
  }

  @GetMapping
  public ApiResponse<List<NotificationService.NotificationView>> list(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam(defaultValue = "false") boolean unreadOnly,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(notifications.list(user.id(), unreadOnly, page, Math.min(size, 100)));
  }

  @GetMapping("/unread-count")
  public ApiResponse<Map<String, Long>> unread(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    return ApiResponse.ok(Map.of("count", notifications.unreadCount(user.id())));
  }

  @PostMapping("/{id}/read")
  public ApiResponse<Void> read(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    notifications.markRead(user.id(), id);
    return ApiResponse.ok();
  }

  @PostMapping("/read-all")
  public ApiResponse<Integer> readAll(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    return ApiResponse.ok(notifications.markAllRead(user.id()));
  }
}
