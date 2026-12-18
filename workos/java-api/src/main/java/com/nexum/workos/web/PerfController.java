package com.nexum.workos.web;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.observability.RequestMetrics;
import com.nexum.workos.security.AuthInterceptor;
import com.zaxxer.hikari.HikariDataSource;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.sql.DataSource;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 运行观测接口。
 *
 * <p>仅平台管理员可访问，返回进程内请求指标（按路由的 p50/p95/p99、错误数、并发峰值）与数据库连接池状态，
 * 用于压测期间与容量评估时读取真实瓶颈。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@RestController
@RequestMapping("/api")
public class PerfController {
  private final RequestMetrics metrics;
  private final DataSource dataSource;

  /**
   * 构造观测接口。
   *
   * @param metrics 请求指标
   * @param dataSource 数据源
   */
  public PerfController(RequestMetrics metrics, DataSource dataSource) {
    this.metrics = metrics;
    this.dataSource = dataSource;
  }

  /**
   * 查询请求指标汇总。
   *
   * @param user 当前用户
   * @return 指标快照
   */
  @GetMapping("/admin/perf/summary")
  public ApiResponse<Map<String, Object>> summary(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    // 仅平台管理员可查看运行指标
    if (!user.platformAdmin()) throw ApiException.forbidden("仅平台管理员可查看运行指标");
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("collectedAt", Instant.now());
    out.put("requests", metrics.summary());
    out.put("datasource", pool());
    return ApiResponse.ok(out);
  }

  /**
   * 清空请求指标（压测实验归零用）。
   *
   * @param user 当前用户
   * @return 空响应
   */
  @PostMapping("/admin/perf/reset")
  public ApiResponse<Void> reset(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    // 与读取指标同权限：仅平台管理员可操作
    if (!user.platformAdmin()) throw ApiException.forbidden("仅平台管理员可重置运行指标");
    metrics.reset();
    return ApiResponse.ok();
  }

  /**
   * 读取数据库连接池状态。
   *
   * @return 连接池指标；非 Hikari 数据源返回类型名
   */
  private Map<String, Object> pool() {
    Map<String, Object> out = new LinkedHashMap<>();
    // 非 Hikari 数据源时只暴露类型，避免强转异常
    if (!(dataSource instanceof HikariDataSource hikari)) {
      out.put("type", dataSource.getClass().getSimpleName());
      return out;
    }
    out.put("type", "HikariCP");
    out.put("active", hikari.getHikariPoolMXBean() == null ? -1 : hikari.getHikariPoolMXBean().getActiveConnections());
    out.put("idle", hikari.getHikariPoolMXBean() == null ? -1 : hikari.getHikariPoolMXBean().getIdleConnections());
    out.put("total", hikari.getHikariPoolMXBean() == null ? -1 : hikari.getHikariPoolMXBean().getTotalConnections());
    out.put("awaiting", hikari.getHikariPoolMXBean() == null ? -1 : hikari.getHikariPoolMXBean().getThreadsAwaitingConnection());
    out.put("maxPoolSize", hikari.getMaximumPoolSize());
    return out;
  }
}
