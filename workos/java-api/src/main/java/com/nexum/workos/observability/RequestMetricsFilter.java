package com.nexum.workos.observability;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

/**
 * 请求指标过滤器。
 *
 * <p>在过滤器中统计耗时与状态码，路由标签优先使用 Spring MVC 匹配到的模板（避免路径参数把指标打散）。
 * 慢请求会输出 warn 日志，便于压测时定位瓶颈接口。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class RequestMetricsFilter extends OncePerRequestFilter {
  private static final Logger log = LoggerFactory.getLogger(RequestMetricsFilter.class);

  /** 慢请求阈值（毫秒） */
  private static final long SLOW_THRESHOLD_MS = 1_000;

  /** 未匹配到路由模板时的兜底标签 */
  private static final String UNKNOWN_ROUTE = "unmatched";

  private final RequestMetrics metrics;

  /**
   * 构造过滤器。
   *
   * @param metrics 请求指标
   */
  public RequestMetricsFilter(RequestMetrics metrics) {
    this.metrics = metrics;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    // 指标与健康检查自身不纳入统计，避免自观测干扰
    String uri = request.getRequestURI();
    return uri.startsWith("/api/admin/perf") || uri.startsWith("/actuator");
  }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
      FilterChain chain) throws ServletException, IOException {
    long start = System.nanoTime();
    metrics.enter();
    try {
      chain.doFilter(request, response);
    } finally {
      metrics.exit();
      long nanos = System.nanoTime() - start;
      Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
      String route = pattern == null ? UNKNOWN_ROUTE : request.getMethod() + " " + pattern;
      metrics.record(route, nanos, response.getStatus());
      long millis = nanos / 1_000_000;
      // 慢请求单独告警，方便压测时锁定长尾接口
      if (millis >= SLOW_THRESHOLD_MS) {
        log.warn("慢请求 {} status={} cost={}ms", route, response.getStatus(), millis);
      }
    }
  }
}
