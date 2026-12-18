package com.nexum.workos.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HexFormat;

/**
 * 一次性令牌工具：生成高熵随机令牌并计算摘要。
 *
 * <p>邀请、密码重置等场景只把 SHA-256 摘要落库，明文令牌仅在创建响应中返回一次，
 * 即使数据库泄露也无法直接复用令牌。</p>
 *
 * @author lvdaxianer@yeah.net
 */
public final class Tokens {
  private static final SecureRandom RANDOM = new SecureRandom();

  /**
   * 工具类禁止实例化。
   */
  private Tokens() {}

  /**
   * 生成 32 字节（64 位十六进制）随机令牌。
   *
   * @return 明文令牌
   */
  public static String random() {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    return HexFormat.of().formatHex(bytes);
  }

  /**
   * 计算字符串的 SHA-256 摘要（十六进制）。
   *
   * @param value 待摘要的明文
   * @return 十六进制摘要
   */
  public static String sha256(String value) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) {
      // SHA-256 属于 JDK 必备算法，缺失说明运行环境异常
      throw new IllegalStateException("令牌摘要计算失败", e);
    }
  }
}
