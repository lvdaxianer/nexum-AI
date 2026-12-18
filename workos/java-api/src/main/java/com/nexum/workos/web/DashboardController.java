package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.security.AuthInterceptor;
import com.nexum.workos.service.DashboardService;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class DashboardController {
  private final DashboardService dashboards;

  public DashboardController(DashboardService dashboards) {
    this.dashboards = dashboards;
  }

  @GetMapping("/dashboard")
  public ApiResponse<Map<String, Object>> personal(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    return ApiResponse.ok(dashboards.personal(user));
  }

  @GetMapping("/operation/dashboard")
  public ApiResponse<Map<String, Object>> operation(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    return ApiResponse.ok(dashboards.operation(user));
  }

  @GetMapping("/organizations/{id}/statistics")
  public ApiResponse<List<Map<String, Object>>> orgStatistics(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(dashboards.orgStatistics(user, id));
  }
}
