package com.nexum.workos.security;

import java.util.Locale;

/**
 * 数据范围（ABAC 维度）：数值越大可见范围越广。
 * self < project < team < department < organization < platform
 */
public enum DataScope {
  SELF("self", 1),
  PROJECT("project", 2),
  TEAM("team", 3),
  DEPARTMENT("department", 4),
  ORGANIZATION("organization", 5),
  PLATFORM("platform", 6);

  private final String code;
  private final int rank;

  DataScope(String code, int rank) {
    this.code = code;
    this.rank = rank;
  }

  public String code() {
    return code;
  }

  public int rank() {
    return rank;
  }

  public boolean covers(DataScope other) {
    return rank >= other.rank;
  }

  public static DataScope of(String value) {
    if (value == null || value.isBlank()) return ORGANIZATION;
    try {
      return valueOf(value.trim().toUpperCase(Locale.ROOT));
    } catch (IllegalArgumentException ignored) {
      return ORGANIZATION;
    }
  }

  /** 取更宽松的范围 */
  public static DataScope widest(DataScope left, DataScope right) {
    if (left == null) return right;
    if (right == null) return left;
    return left.rank() >= right.rank() ? left : right;
  }
}
