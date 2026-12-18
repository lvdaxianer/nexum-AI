package com.nexum.workos.common;

import java.util.Map;

public class ApiException extends RuntimeException {
  public final ErrorCode code;
  public final transient Map<String, String> details;

  public ApiException(ErrorCode code) {
    this(code, code.message, Map.of());
  }

  public ApiException(ErrorCode code, String message) {
    this(code, message, Map.of());
  }

  public ApiException(ErrorCode code, String message, Map<String, String> details) {
    super(message);
    this.code = code;
    this.details = details;
  }

  public static ApiException notFound(String message) {
    return new ApiException(ErrorCode.NOT_FOUND, message);
  }

  public static ApiException forbidden(String message) {
    return new ApiException(ErrorCode.FORBIDDEN, message);
  }

  public static ApiException conflict(String message) {
    return new ApiException(ErrorCode.CONFLICT, message);
  }

  public static ApiException duplicate(String message) {
    return new ApiException(ErrorCode.DUPLICATE, message);
  }
}
