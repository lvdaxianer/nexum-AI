package com.nexum.workos.common;

import java.util.Map;

public record ApiResponse<T>(T data, ApiError error, String traceId) {
  public record ApiError(String code, String message, Map<String, String> details) {}

  public static <T> ApiResponse<T> ok(T data) {
    return new ApiResponse<>(data, null, TraceIdFilter.current());
  }

  public static ApiResponse<Void> ok() {
    return ok(null);
  }

  public static <T> ApiResponse<T> fail(ErrorCode code, String message, Map<String, String> details) {
    return new ApiResponse<>(null, new ApiError(code.name(), message, details), TraceIdFilter.current());
  }
}
