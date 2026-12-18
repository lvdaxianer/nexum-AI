package com.nexum.workos.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.security.Tokens;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * 幂等键服务。
 *
 * <p>客户端在 POST 请求上携带 {@code Idempotency-Key} 时：首次请求写入 in_progress 占位记录后执行业务，
 * 完成后回填响应体；重试请求命中已完成记录时直接重放响应（不重复写入数据库），命中 in_progress 时返回
 * 409 让客户端稍后重试；同一 key 携带不同请求体同样返回 409，避免误重放其它写入；业务执行失败时删除占位
 * 记录，允许客户端换请求重试。</p>
 *
 * <p>占位记录使用自动提交的单条语句写入，确保并发重试能立即看到 in_progress 状态；业务操作自身的事务边界
 * 不受影响。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Service
public class IdempotencyService {
  /** 幂等键保留时长（小时） */
  private static final int RETENTION_HOURS = 24;

  /** 幂等键长度上限 */
  private static final int MAX_KEY_LENGTH = 128;

  private static final String COMPLETED = "completed";

  private final NamedParameterJdbcTemplate jdbc;
  private final ObjectMapper objectMapper;

  /**
   * 构造幂等键服务。
   *
   * @param jdbc 参数化 JDBC 模板
   * @param objectMapper JSON 序列化器
   */
  public IdempotencyService(NamedParameterJdbcTemplate jdbc, ObjectMapper objectMapper) {
    this.jdbc = jdbc;
    this.objectMapper = objectMapper;
  }

  /**
   * 在幂等键保护下执行业务操作。
   *
   * @param userId 当前用户
   * @param scope 操作范围（如 task.create）
   * @param key 客户端幂等键，为空表示不启用幂等
   * @param fingerprint 请求指纹
   * @param action 业务操作，返回待序列化的响应对象
   * @return 响应实体；重放时返回首次请求保存的响应体
   */
  public ResponseEntity<Object> once(UUID userId, String scope, String key, String fingerprint,
      Supplier<Object> action) {
    // 未携带幂等键：直接执行，保持接口向后兼容
    if (key == null || key.isBlank()) return json(serialize(ApiResponse.ok(action.get())));
    String normalized = normalizeKey(key);
    // 命中已完成记录：直接重放，避免重复写入
    String replayed = replay(userId, scope, normalized, fingerprint);
    if (replayed != null) return json(replayed);
    insertPlaceholder(userId, scope, normalized, fingerprint);
    Object body;
    try {
      body = action.get();
    } catch (RuntimeException ex) {
      // 业务失败：释放幂等键，允许客户端用同一 key 换请求重试
      release(userId, scope, normalized);
      throw ex;
    }
    // 统一保存完整响应信封，重放时与首次响应逐字节一致
    String json = serialize(ApiResponse.ok(body));
    complete(userId, scope, normalized, json);
    return json(json);
  }

  /**
   * 计算请求指纹。
   *
   * @param payload 请求对象（可为空）
   * @return SHA-256 摘要
   */
  public String fingerprint(Object payload) {
    return Tokens.sha256(serialize(payload));
  }

  /**
   * 查询可重放的幂等记录。
   *
   * @param userId 当前用户
   * @param scope 操作范围
   * @param key 幂等键
   * @param fingerprint 请求指纹
   * @return 命中已完成记录时返回首次响应体，否则返回 null
   */
  private String replay(UUID userId, String scope, String key, String fingerprint) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select status, request_hash, response_body from idempotency_keys
         where user_id = :userId and scope = :scope and idem_key = :key and expires_at > now()
        """, Map.of("userId", userId, "scope", scope, "key", key));
    // 无记录表示首次请求，需要写入占位
    if (rows.isEmpty()) return null;
    Map<String, Object> row = rows.get(0);
    // 同一幂等键对应不同请求体：拒绝重放，避免串写
    if (!fingerprint.equals(row.get("request_hash"))) {
      throw new ApiException(ErrorCode.CONFLICT, "幂等键已被不同请求使用");
    }
    if (!COMPLETED.equals(row.get("status"))) {
      throw new ApiException(ErrorCode.CONFLICT, "相同幂等键的请求正在处理中");
    }
    return (String) row.get("response_body");
  }

  /**
   * 写入 in_progress 占位记录（自动提交，保证并发可见）。
   *
   * @param userId 当前用户
   * @param scope 操作范围
   * @param key 幂等键
   * @param fingerprint 请求指纹
   */
  public void insertPlaceholder(UUID userId, String scope, String key, String fingerprint) {
    Map<String, Object> params = new HashMap<>();
    params.put("userId", userId);
    params.put("scope", scope);
    params.put("key", key);
    params.put("hash", fingerprint);
    params.put("expiresAt", Timestamp.from(Instant.now().plus(RETENTION_HOURS, ChronoUnit.HOURS)));
    try {
      jdbc.update("""
          insert into idempotency_keys (user_id, scope, idem_key, request_hash, status, expires_at)
          values (:userId, :scope, :key, :hash, 'in_progress', :expiresAt)
          """, params);
    } catch (DuplicateKeyException ex) {
      // 并发同键请求：告诉客户端稍后重试，拿到首次请求的结果
      throw new ApiException(ErrorCode.CONFLICT, "相同幂等键的请求正在处理中");
    }
  }

  /**
   * 回填幂等记录的响应体并标记完成。
   *
   * @param userId 当前用户
   * @param scope 操作范围
   * @param key 幂等键
   * @param body 响应体 JSON
   */
  private void complete(UUID userId, String scope, String key, String body) {
    jdbc.update("""
        update idempotency_keys
           set status = 'completed', status_code = 200, response_body = :body, completed_at = now()
         where user_id = :userId and scope = :scope and idem_key = :key
        """, Map.of("body", body, "userId", userId, "scope", scope, "key", key));
  }

  /**
   * 业务失败时释放占位记录。
   *
   * @param userId 当前用户
   * @param scope 操作范围
   * @param key 幂等键
   */
  private void release(UUID userId, String scope, String key) {
    jdbc.update("""
        delete from idempotency_keys where user_id = :userId and scope = :scope and idem_key = :key
        """, Map.of("userId", userId, "scope", scope, "key", key));
  }

  /**
   * 校验并规范化幂等键。
   *
   * @param key 原始幂等键
   * @return 规范化幂等键
   */
  private String normalizeKey(String key) {
    String trimmed = key.trim();
    // 空键或超长键直接拒绝，避免索引膨胀
    if (trimmed.isEmpty() || trimmed.length() > MAX_KEY_LENGTH) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "Idempotency-Key 长度必须为 1-128");
    }
    return trimmed;
  }

  /**
   * 序列化响应对象。
   *
   * @param body 响应对象
   * @return JSON 字符串
   */
  private String serialize(Object body) {
    // 空对象序列化为空字符串，避免指纹计算异常
    if (body == null) return "";
    try {
      return objectMapper.writeValueAsString(body);
    } catch (JsonProcessingException ex) {
      throw new ApiException(ErrorCode.INTERNAL_ERROR, "响应序列化失败");
    }
  }

  /**
   * 以 JSON 原文返回响应。
   *
   * @param json 响应 JSON
   * @return 200 响应
   */
  private ResponseEntity<Object> json(String json) {
    try {
      return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON)
          .body(objectMapper.readTree(json));
    } catch (JsonProcessingException ex) {
      throw new ApiException(ErrorCode.INTERNAL_ERROR, "响应解析失败");
    }
  }
}
