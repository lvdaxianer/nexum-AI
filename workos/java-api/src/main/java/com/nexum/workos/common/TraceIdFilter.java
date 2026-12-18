package com.nexum.workos.common;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import org.slf4j.MDC;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(1)
public class TraceIdFilter extends OncePerRequestFilter {
  public static final String HEADER = "X-Request-Id";
  private static final ThreadLocal<String> CURRENT = new ThreadLocal<>();

  public static String current() {
    return CURRENT.get();
  }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String incoming = request.getHeader(HEADER);
    String traceId = incoming == null || incoming.isBlank() ? UUID.randomUUID().toString() : incoming.substring(0, Math.min(64, incoming.length()));
    CURRENT.set(traceId);
    MDC.put("traceId", traceId);
    response.setHeader(HEADER, traceId);
    try {
      chain.doFilter(request, response);
    } finally {
      CURRENT.remove();
      MDC.remove("traceId");
    }
  }
}
