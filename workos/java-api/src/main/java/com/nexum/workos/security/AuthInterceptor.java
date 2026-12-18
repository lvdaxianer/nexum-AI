package com.nexum.workos.security;

import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.domain.User;
import com.nexum.workos.domain.UserSession;
import com.nexum.workos.repo.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

@Component
public class AuthInterceptor implements HandlerInterceptor {
  public static final String ATTR_USER = "workos.currentUser";

  private final JwtCodec jwt;
  private final AuthService auth;
  private final PermissionService permissions;
  private final UserRepository users;

  public AuthInterceptor(JwtCodec jwt, AuthService auth, PermissionService permissions, UserRepository users) {
    this.jwt = jwt;
    this.auth = auth;
    this.permissions = permissions;
    this.users = users;
  }

  @Override
  public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
    if ("OPTIONS".equalsIgnoreCase(request.getMethod())) return true;
    RequestContext.set(new RequestContext(request.getRemoteAddr(), request.getHeader("User-Agent")));
    String header = request.getHeader("Authorization");
    if (header == null || !header.startsWith("Bearer ")) {
      throw new com.nexum.workos.common.ApiException(com.nexum.workos.common.ErrorCode.UNAUTHORIZED);
    }
    String token = header.substring(7).trim();
    JwtCodec.Claims claims = jwt.parse(token);
    UserSession session = auth.requireActiveSession(token);
    if (!session.getUserId().equals(claims.userId())) {
      throw new com.nexum.workos.common.ApiException(com.nexum.workos.common.ErrorCode.UNAUTHORIZED, "会话与令牌不匹配");
    }
    User user = users.findByIdAndDeletedAtIsNull(claims.userId())
        .orElseThrow(() -> new com.nexum.workos.common.ApiException(com.nexum.workos.common.ErrorCode.UNAUTHORIZED, "用户不存在"));
    if (!"active".equals(user.getStatus())) {
      throw new com.nexum.workos.common.ApiException(com.nexum.workos.common.ErrorCode.ACCOUNT_DISABLED);
    }
    CurrentUser currentUser = permissions.resolve(user.getId(), user.getUsername(), user.getNickname());
    request.setAttribute(ATTR_USER, currentUser);
    return true;
  }

  @Override
  public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
    RequestContext.clear();
  }
}
