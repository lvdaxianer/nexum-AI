package com.nexum.workos.riskcompliance;

import java.util.Set;

/**
 * 风险等级计算规则：等级完全由后端按「概率 × 影响」推导，不接受前端传入等级字面量。
 *
 * <ul>
 *   <li>&gt;= 15 → critical</li>
 *   <li>&gt;= 9 → high</li>
 *   <li>&gt;= 4 → medium</li>
 *   <li>其余 → low</li>
 * </ul>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
public final class RiskLevels {
  public static final String CRITICAL = "critical";
  public static final String HIGH = "high";
  public static final String MEDIUM = "medium";
  public static final String LOW = "low";

  public static final Set<String> ALL = Set.of(CRITICAL, HIGH, MEDIUM, LOW);

  private RiskLevels() {}

  /**
   * 由概率与影响计算等级。
   *
   * @param probability 概率 1-5
   * @param impact 影响 1-5
   * @return 等级字面量
   */
  public static String of(int probability, int impact) {
    return ofScore(probability * impact);
  }

  /**
   * 由分值计算等级。
   *
   * @param score 概率 × 影响
   * @return 等级字面量
   */
  public static String ofScore(int score) {
    if (score >= 15) return CRITICAL;
    if (score >= 9) return HIGH;
    if (score >= 4) return MEDIUM;
    return LOW;
  }
}
