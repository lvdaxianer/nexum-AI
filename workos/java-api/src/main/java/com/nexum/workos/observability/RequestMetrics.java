package com.nexum.workos.observability;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.LongAdder;
import org.springframework.stereotype.Component;

/**
 * 进程内请求指标（不引入额外依赖）。
 *
 * <p>按路由模板记录请求数、状态分布、错误数、并发峰值与延迟分桶，用于压测与容量评估。
 * 分桶为固定边界，分位数取「第一个累计占比达到目标的桶上界」，属于保守估计。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Component
public class RequestMetrics {
  /** 延迟分桶边界（毫秒），最后一档为溢出桶 */
  private static final long[] BUCKETS = {5, 10, 20, 30, 50, 75, 100, 150, 250, 500, 1_000, 2_500, 5_000};

  /** 单路由指标 */
  private static final class RouteMetric {
    private final LongAdder count = new LongAdder();
    private final LongAdder errors = new LongAdder();
    private final LongAdder totalNanos = new LongAdder();
    private final LongAdder[] buckets = new LongAdder[BUCKETS.length + 1];
    private final AtomicLong maxNanos = new AtomicLong();

    private RouteMetric() {
      for (int i = 0; i < buckets.length; i++) buckets[i] = new LongAdder();
    }

    private void record(long nanos, boolean error) {
      count.increment();
      // 错误按 4xx/5xx 统一累计，便于容量评估时区分瓶颈与客户端问题
      if (error) errors.increment();
      totalNanos.add(nanos);
      buckets[indexOf(nanos / 1_000_000)].increment();
      maxNanos.accumulateAndGet(nanos, Math::max);
    }

    private long percentile(double ratio) {
      long total = count.sum();
      // 无样本时返回 0，避免除零
      if (total == 0) return 0;
      long threshold = (long) Math.ceil(total * ratio);
      long cumulative = 0;
      for (int i = 0; i < buckets.length; i++) {
        cumulative += buckets[i].sum();
        if (cumulative >= threshold) return i < BUCKETS.length ? BUCKETS[i] : BUCKETS[BUCKETS.length - 1] * 2;
      }
      return BUCKETS[BUCKETS.length - 1] * 2;
    }
  }

  private final Map<String, RouteMetric> routes = new ConcurrentHashMap<>();
  private final LongAdder total = new LongAdder();
  private final LongAdder errors = new LongAdder();
  private final AtomicLong inflight = new AtomicLong();
  private final AtomicLong maxInflight = new AtomicLong();

  /**
   * 记录一次请求。
   *
   * @param route 路由模板（如 /api/tasks）
   * @param nanos 耗时（纳秒）
   * @param status HTTP 状态码
   */
  public void record(String route, long nanos, int status) {
    total.increment();
    // 5xx 视为服务端错误，4xx 视为客户端错误
    boolean error = status >= 400;
    if (error) errors.increment();
    routes.computeIfAbsent(route, key -> new RouteMetric()).record(nanos, error);
  }

  /**
   * 进入请求。
   */
  public void enter() {
    long current = inflight.incrementAndGet();
    maxInflight.accumulateAndGet(current, Math::max);
  }

  /**
   * 退出请求。
   */
  public void exit() {
    inflight.decrementAndGet();
  }

  /**
   * 当前并发数。
   *
   * @return 并发数
   */
  public long inflight() {
    return inflight.get();
  }

  /**
   * 清空累计指标。
   *
   * <p>用于压测实验前归零，使单轮实验的服务端分位数只反映本轮请求。</p>
   */
  public void reset() {
    routes.clear();
    total.reset();
    errors.reset();
    maxInflight.set(inflight.get());
  }

  /**
   * 汇总指标。
   *
   * @return 汇总快照
   */
  public Map<String, Object> summary() {
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("totalRequests", total.sum());
    out.put("errorRequests", errors.sum());
    out.put("inflight", inflight.get());
    out.put("maxInflight", maxInflight.get());
    List<Map<String, Object>> items = new ArrayList<>();
    routes.entrySet().stream()
        .sorted(Comparator.comparingLong((Map.Entry<String, RouteMetric> e) -> -e.getValue().count.sum()))
        .forEach(entry -> {
          RouteMetric metric = entry.getValue();
          Map<String, Object> item = new LinkedHashMap<>();
          item.put("route", entry.getKey());
          item.put("count", metric.count.sum());
          item.put("errors", metric.errors.sum());
          long count = metric.count.sum();
          item.put("avgMs", count == 0 ? 0 : Math.round(metric.totalNanos.sum() / 1_000_000.0 / count));
          item.put("p50Ms", metric.percentile(0.50));
          item.put("p95Ms", metric.percentile(0.95));
          item.put("p99Ms", metric.percentile(0.99));
          item.put("maxMs", Math.round(metric.maxNanos.get() / 1_000_000.0));
          items.add(item);
        });
    out.put("routes", items);
    return out;
  }

  /**
   * 计算耗时所属桶。
   *
   * @param millis 耗时毫秒
   * @return 桶下标
   */
  private static int indexOf(long millis) {
    for (int i = 0; i < BUCKETS.length; i++) {
      // 落在首个不小于实际耗时的边界
      if (millis <= BUCKETS[i]) return i;
    }
    return BUCKETS.length;
  }
}
