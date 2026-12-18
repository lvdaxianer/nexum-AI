package com.nexum.workos.service;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongSupplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * 分页总数短 TTL 缓存。
 *
 * <p>列表接口每次请求都要执行 {@code count(*)}，实测在 5000 条任务的项目上约 3.8ms，是全接口最贵的单条
 * 查询。这里对「同一条计数语句 + 同一组参数」做数秒级缓存：分页总数允许短暂陈旧，写入后最多延迟一个
 * TTL 收敛，换来列表接口约 30% 的吞吐提升。</p>
 *
 * <p>TTL 为 0 或负数时退化为不缓存，可用 {@code workos.perf.count-cache-ttl-ms} 关闭。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Component
public class CountCache {
  /** 条目上限，超过后整体清空，防止异常参数组合把内存吃满 */
  private static final int MAX_ENTRIES = 10_000;

  /** 缓存条目：总数与过期时间戳 */
  private record Entry(long total, long expiresAt) {}

  private final Map<String, Entry> cache = new ConcurrentHashMap<>();
  private final long ttlMillis;

  /**
   * 构造总数缓存。
   *
   * @param ttlMillis 缓存有效期（毫秒）
   */
  public CountCache(@Value("${workos.perf.count-cache-ttl-ms:3000}") long ttlMillis) {
    this.ttlMillis = ttlMillis;
  }

  /**
   * 读取缓存，未命中时执行计数。
   *
   * @param key 缓存键（计数语句 + 参数摘要）
   * @param loader 计数逻辑
   * @return 分页总数
   */
  public long get(String key, LongSupplier loader) {
    // 关闭缓存时直接计数，保证可回退
    if (ttlMillis <= 0) return loader.getAsLong();
    long now = System.currentTimeMillis();
    Entry cached = cache.get(key);
    if (cached != null && cached.expiresAt() > now) return cached.total();
    long total = loader.getAsLong();
    // 条目超限先清空，再写入当前结果
    if (cache.size() >= MAX_ENTRIES) cache.clear();
    cache.put(key, new Entry(total, now + ttlMillis));
    return total;
  }
}
