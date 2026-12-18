package com.nexum.workos.security;

public record RequestContext(String ip, String userAgent) {
  private static final ThreadLocal<RequestContext> CURRENT = new ThreadLocal<>();

  public static void set(RequestContext context) {
    CURRENT.set(context);
  }

  public static RequestContext get() {
    RequestContext context = CURRENT.get();
    return context == null ? new RequestContext(null, null) : context;
  }

  public static void clear() {
    CURRENT.remove();
  }
}
