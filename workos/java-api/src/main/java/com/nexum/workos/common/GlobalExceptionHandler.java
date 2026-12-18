package com.nexum.workos.common;

import jakarta.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.http.ResponseEntity;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class GlobalExceptionHandler {
  private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

  @ExceptionHandler(ApiException.class)
  public ResponseEntity<ApiResponse<Void>> handleApi(ApiException ex) {
    return ResponseEntity.status(ex.code.status).body(ApiResponse.fail(ex.code, ex.getMessage(), ex.details));
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  public ResponseEntity<ApiResponse<Void>> handleValidation(MethodArgumentNotValidException ex) {
    Map<String, String> details = new LinkedHashMap<>();
    ex.getBindingResult().getFieldErrors().forEach(err -> details.putIfAbsent(err.getField(), err.getDefaultMessage()));
    return ResponseEntity.status(ErrorCode.VALIDATION_FAILED.status)
        .body(ApiResponse.fail(ErrorCode.VALIDATION_FAILED, "参数校验失败", details));
  }

  @ExceptionHandler({ObjectOptimisticLockingFailureException.class, PessimisticLockingFailureException.class})
  public ResponseEntity<ApiResponse<Void>> handleLockConflict(Exception ex) {
    // 并发写入冲突按 409 返回，客户端可安全重试，避免表现为 500
    log.warn("并发写入冲突：{}", ex.getMessage());
    return ResponseEntity.status(ErrorCode.CONFLICT.status)
        .body(ApiResponse.fail(ErrorCode.CONFLICT, "数据已被其他请求修改，请刷新后重试", Map.of()));
  }

  @ExceptionHandler({NoResourceFoundException.class, NoHandlerFoundException.class})
  public ResponseEntity<ApiResponse<Void>> handleNotFound(Exception ex, HttpServletRequest request) {
    // 未匹配到任何路由时应返回 404，避免被兜底逻辑表现为 500
    log.debug("route not found: {} {}", request.getMethod(), request.getRequestURI());
    return ResponseEntity.status(ErrorCode.NOT_FOUND.status)
        .body(ApiResponse.fail(ErrorCode.NOT_FOUND, "资源不存在", Map.of("path", request.getRequestURI())));
  }

  @ExceptionHandler({
    MethodArgumentTypeMismatchException.class,
    MissingServletRequestParameterException.class,
    HttpMessageNotReadableException.class
  })
  public ResponseEntity<ApiResponse<Void>> handleBadRequest(Exception ex) {
    // 路径变量格式错误、缺少查询参数、请求体不可解析都属于客户端错误
    log.warn("请求参数格式错误：{}", ex.getMessage());
    return ResponseEntity.status(ErrorCode.VALIDATION_FAILED.status)
        .body(ApiResponse.fail(ErrorCode.VALIDATION_FAILED, "请求参数格式错误", Map.of()));
  }

  @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
  public ResponseEntity<ApiResponse<Void>> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex) {
    return ResponseEntity.status(ErrorCode.METHOD_NOT_ALLOWED.status)
        .body(ApiResponse.fail(ErrorCode.METHOD_NOT_ALLOWED, "请求方法不支持", Map.of("method", String.valueOf(ex.getMethod()))));
  }

  @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
  public ResponseEntity<ApiResponse<Void>> handleMediaType(HttpMediaTypeNotSupportedException ex) {
    return ResponseEntity.status(ErrorCode.UNSUPPORTED_MEDIA_TYPE.status)
        .body(ApiResponse.fail(ErrorCode.UNSUPPORTED_MEDIA_TYPE, "内容类型不支持", Map.of()));
  }

  @ExceptionHandler(Exception.class)
  public ResponseEntity<ApiResponse<Void>> handleUnknown(Exception ex, HttpServletRequest request) {
    log.error("unhandled error on {} {}", request.getMethod(), request.getRequestURI(), ex);
    return ResponseEntity.status(ErrorCode.INTERNAL_ERROR.status)
        .body(ApiResponse.fail(ErrorCode.INTERNAL_ERROR, "服务内部错误", Map.of()));
  }
}
