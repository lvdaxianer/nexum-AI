package com.nexum.workos.common;

import org.springframework.http.HttpStatus;

public enum ErrorCode {
  VALIDATION_FAILED(HttpStatus.BAD_REQUEST, "参数校验失败"),
  UNAUTHORIZED(HttpStatus.UNAUTHORIZED, "未登录或会话已失效"),
  FORBIDDEN(HttpStatus.FORBIDDEN, "没有权限执行该操作"),
  NOT_FOUND(HttpStatus.NOT_FOUND, "资源不存在"),
  CONFLICT(HttpStatus.CONFLICT, "资源状态冲突"),
  DUPLICATE(HttpStatus.CONFLICT, "资源已存在"),
  INVALID_CREDENTIALS(HttpStatus.UNAUTHORIZED, "用户名或密码错误"),
  ACCOUNT_LOCKED(HttpStatus.LOCKED, "账户已锁定"),
  ACCOUNT_DISABLED(HttpStatus.FORBIDDEN, "账户已禁用"),
  INVALID_STATE_TRANSITION(HttpStatus.CONFLICT, "非法的状态转换"),
  CIRCULAR_REFERENCE(HttpStatus.CONFLICT, "存在循环引用"),
  METHOD_NOT_ALLOWED(HttpStatus.METHOD_NOT_ALLOWED, "请求方法不支持"),
  UNSUPPORTED_MEDIA_TYPE(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "内容类型不支持"),
  QUOTA_EXCEEDED(HttpStatus.TOO_MANY_REQUESTS, "超出配额限制"),
  TOO_MANY_REQUESTS(HttpStatus.TOO_MANY_REQUESTS, "请求过于频繁"),
  INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "服务内部错误");

  public final HttpStatus status;
  public final String message;

  ErrorCode(HttpStatus status, String message) {
    this.status = status;
    this.message = message;
  }
}
