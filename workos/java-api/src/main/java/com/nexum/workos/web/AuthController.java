package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.domain.UserSession;
import com.nexum.workos.security.AuthInterceptor;
import com.nexum.workos.security.AuthService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
  private final AuthService auth;
  private final boolean exposeResetToken;

  public AuthController(AuthService auth, @Value("${workos.auth.expose-reset-token:true}") boolean exposeResetToken) {
    this.auth = auth;
    this.exposeResetToken = exposeResetToken;
  }

  public record RegisterRequest(@NotBlank @Size(min = 3, max = 64) String username,
      @NotBlank @Email String email, String phone,
      @NotBlank @Size(min = 8, max = 72) String password, String nickname) {}

  public record LoginRequest(@NotBlank String identifier, @NotBlank String password) {}

  public record AuthResponse(String token, String refreshToken, Instant expiresAt, UserView user) {}

  public record UserView(UUID id, String username, String nickname, boolean platformAdmin) {}

  public record SessionView(UUID id, String device, String ip, Instant createdAt, Instant lastSeenAt, Instant expiresAt) {}

  public record ForgotRequest(@NotBlank String identifier) {}

  public record ResetRequest(@NotBlank String token, @NotBlank String password) {}

  public record ChangePasswordRequest(@NotBlank String currentPassword, @NotBlank String newPassword) {}

  @PostMapping("/register")
  public ApiResponse<AuthResponse> register(@Valid @RequestBody RegisterRequest request,
      @RequestHeader(value = "User-Agent", required = false) String userAgent,
      jakarta.servlet.http.HttpServletRequest servletRequest) {
    AuthService.AuthResult result = auth.register(request.username(), request.email(), request.phone(),
        request.password(), request.nickname(), servletRequest.getRemoteAddr(), userAgent);
    return ApiResponse.ok(toResponse(result));
  }

  @PostMapping("/login")
  public ApiResponse<AuthResponse> login(@Valid @RequestBody LoginRequest request,
      @RequestHeader(value = "User-Agent", required = false) String userAgent,
      jakarta.servlet.http.HttpServletRequest servletRequest) {
    AuthService.AuthResult result = auth.login(request.identifier(), request.password(),
        servletRequest.getRemoteAddr(), userAgent);
    return ApiResponse.ok(toResponse(result));
  }

  @PostMapping("/logout")
  public ApiResponse<Void> logout(@RequestHeader("Authorization") String authorization) {
    auth.logout(authorization.replace("Bearer ", "").trim());
    return ApiResponse.ok();
  }

  @PostMapping("/logout-all")
  public ApiResponse<Integer> logoutAll(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    return ApiResponse.ok(auth.logoutAll(user.id()));
  }

  @GetMapping("/me")
  public ApiResponse<CurrentUser> me(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    return ApiResponse.ok(user);
  }

  @GetMapping("/sessions")
  public ApiResponse<List<SessionView>> sessions(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    return ApiResponse.ok(auth.activeSessions(user.id()).stream().map(this::toView).toList());
  }

  @DeleteMapping("/sessions/{id}")
  public ApiResponse<Void> revoke(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    auth.revokeSession(user.id(), id);
    return ApiResponse.ok();
  }

  @PostMapping("/change-password")
  public ApiResponse<Void> changePassword(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @Valid @RequestBody ChangePasswordRequest request) {
    auth.changePassword(user.id(), request.currentPassword(), request.newPassword());
    return ApiResponse.ok();
  }

  @PostMapping("/forgot-password")
  public ApiResponse<String> forgotPassword(@Valid @RequestBody ForgotRequest request) {
    String token = auth.forgotPassword(request.identifier(), exposeResetToken);
    return ApiResponse.ok(token);
  }

  @PostMapping("/reset-password")
  public ApiResponse<Void> resetPassword(@Valid @RequestBody ResetRequest request) {
    auth.resetPassword(request.token(), request.password());
    return ApiResponse.ok();
  }

  private AuthResponse toResponse(AuthService.AuthResult result) {
    return new AuthResponse(result.token(), result.refreshToken(), result.expiresAt(),
        new UserView(result.user().id(), result.user().username(), result.user().nickname(), result.user().platformAdmin()));
  }

  private SessionView toView(UserSession session) {
    return new SessionView(session.getId(), session.getDevice(), session.getIp(), session.getCreatedAt(),
        session.getLastSeenAt(), session.getExpiresAt());
  }
}
