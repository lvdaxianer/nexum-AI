package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.security.PermissionService;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class HealthController {
  private final NamedParameterJdbcTemplate jdbc;
  private final PermissionService permissions;

  public HealthController(NamedParameterJdbcTemplate jdbc, PermissionService permissions) {
    this.jdbc = jdbc;
    this.permissions = permissions;
  }

  @GetMapping("/health")
  public ApiResponse<Map<String, Object>> health() {
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("service", "nexum-workos-api");
    result.put("version", "0.1.0");
    result.put("time", Instant.now());
    try {
      jdbc.queryForObject("select 1", Map.of(), Integer.class);
      result.put("database", "up");
      result.put("status", "ok");
    } catch (Exception e) {
      result.put("database", "down");
      result.put("status", "degraded");
    }
    return ApiResponse.ok(result);
  }

  @GetMapping("/meta/permissions")
  public ApiResponse<java.util.List<String>> permissionCatalog() {
    return ApiResponse.ok(permissions.permissionCatalog());
  }
}
