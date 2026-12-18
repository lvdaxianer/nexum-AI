package com.nexum.workos.riskcompliance;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.ErrorCode;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

/**
 * 风险合规域的公共参数与校验工具，避免各服务重复实现租户边界与类型转换。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
final class RiskSupport {
  private static final Pattern SHA256_HEX = Pattern.compile("^[0-9a-fA-F]{64}$");

  private RiskSupport() {}

  /** 构造允许 null 值的命名参数表（Map.of 不接受 null）。 */
  static Map<String, Object> params(Object... pairs) {
    Map<String, Object> map = new HashMap<>();
    for (int i = 0; i < pairs.length; i += 2) map.put(String.valueOf(pairs[i]), pairs[i + 1]);
    return map;
  }

  static String trimToNull(Object value) {
    if (value == null) return null;
    String text = String.valueOf(value).trim();
    return text.isEmpty() ? null : text;
  }

  static String requireText(Object value, String label, int maxLength) {
    String text = trimToNull(value);
    if (text == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, label + "不能为空");
    if (text.length() > maxLength) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, label + "长度不能超过 " + maxLength + " 个字符");
    }
    return text;
  }

  static UUID toUuid(Object value) {
    String text = trimToNull(value);
    if (text == null) return null;
    try {
      return UUID.fromString(text);
    } catch (IllegalArgumentException e) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "非法的 UUID：" + text);
    }
  }

  static LocalDate toDate(Object value) {
    String text = trimToNull(value);
    if (text == null) return null;
    try {
      return LocalDate.parse(text);
    } catch (RuntimeException e) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "非法的日期：" + text);
    }
  }

  static Integer toInt(Object value, String label) {
    String text = trimToNull(value);
    if (text == null) return null;
    try {
      return Integer.valueOf(text);
    } catch (NumberFormatException e) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, label + "必须是整数");
    }
  }

  static Long toLong(Object value) {
    String text = trimToNull(value);
    if (text == null) return null;
    try {
      return Long.valueOf(text);
    } catch (NumberFormatException e) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "必须是整数：" + text);
    }
  }

  /**
   * 校验 1-5 的评分因子。
   *
   * @param value 分值
   * @param label 字段名
   * @param fallback 未传时的默认值
   * @return 合法分值
   */
  static int scoreFactor(Integer value, String label, int fallback) {
    int score = value == null ? fallback : value;
    if (score < 1 || score > 5) throw new ApiException(ErrorCode.VALIDATION_FAILED, label + "必须在 1-5 之间");
    return score;
  }

  /**
   * 校验并规范化 sha256：必须是 64 位十六进制字符串，统一存小写。
   *
   * @param value 原始值
   * @return 小写 sha256
   */
  static String normalizeSha256(String value) {
    String text = trimToNull(value);
    if (text == null) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "sha256 不能为空",
          Map.of("sha256", "必填，且必须是 64 位十六进制字符串"));
    }
    if (!SHA256_HEX.matcher(text).matches()) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "sha256 必须是 64 位十六进制字符串",
          Map.of("sha256", "实际长度 " + text.length() + "，期望 64 位十六进制"));
    }
    return text.toLowerCase(java.util.Locale.ROOT);
  }

  /**
   * 校验用户是组织内的有效成员。
   *
   * @param jdbc 模板
   * @param orgId 组织
   * @param userId 用户
   * @param label 错误提示中的角色名
   */
  static void requireMember(NamedParameterJdbcTemplate jdbc, UUID orgId, UUID userId, String label) {
    if (userId == null) return;
    Long count = jdbc.queryForObject("""
        select count(*) from organization_members
         where organization_id = :orgId and user_id = :userId and deleted_at is null and status = 'active'
        """, params("orgId", orgId, "userId", userId), Long.class);
    if (count == null || count == 0) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, label + "不是该组织的有效成员");
    }
  }
}
