package com.nexum.workos.security;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.domain.LoginLog;
import com.nexum.workos.domain.User;
import com.nexum.workos.domain.UserSession;
import com.nexum.workos.service.LoginAttemptService;
import com.nexum.workos.repo.UserRepository;
import com.nexum.workos.repo.UserSessionRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Locale;
import java.util.UUID;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {
  private final UserRepository users;
  private final UserSessionRepository sessions;
  private final LoginAttemptService loginAttempts;
  private final PermissionService permissions;
  private final JwtCodec jwt;
  private final AuthProperties properties;
  private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
  @org.springframework.beans.factory.annotation.Autowired
  private org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate jdbc;

  /** 会话最近活跃时间的刷新间隔（秒）：压测证实每请求写同一行会造成行锁串行 */
  @org.springframework.beans.factory.annotation.Value("${workos.auth.session-touch-seconds:60}")
  private long sessionTouchSeconds;

  public AuthService(UserRepository users, UserSessionRepository sessions, LoginAttemptService loginAttempts,
      PermissionService permissions, JwtCodec jwt, AuthProperties properties) {
    this.users = users;
    this.sessions = sessions;
    this.loginAttempts = loginAttempts;
    this.permissions = permissions;
    this.jwt = jwt;
    this.properties = properties;
  }

  public record AuthResult(String token, String refreshToken, Instant expiresAt, CurrentUser user) {}

  @Transactional
  public AuthResult register(String username, String email, String phone, String password, String nickname,
      String ip, String userAgent) {
    validatePassword(password);
    if (users.existsByUsernameIgnoreCaseAndDeletedAtIsNull(username)) throw ApiException.duplicate("用户名已存在");
    if (users.existsByEmailIgnoreCaseAndDeletedAtIsNull(email)) throw ApiException.duplicate("邮箱已被注册");
    if (phone != null && !phone.isBlank() && users.existsByPhoneAndDeletedAtIsNull(phone)) {
      throw ApiException.duplicate("手机号已被注册");
    }

    User user = new User();
    user.setUsername(username.trim());
    user.setEmail(email.trim().toLowerCase(Locale.ROOT));
    user.setPhone(phone == null || phone.isBlank() ? null : phone.trim());
    user.setNickname(nickname == null || nickname.isBlank() ? username.trim() : nickname.trim());
    user.setPasswordHash(encoder.encode(password));
    user.setTimezone("Asia/Shanghai");
    user.setLocale("zh-CN");
    user.setStatus("active");
    user.setTaskView("list");
    users.save(user);

    return issue(user, ip, userAgent);
  }

  @Transactional
  public AuthResult login(String identifier, String password, String ip, String userAgent) {
    User user = byIdentifier(identifier);
    if (user == null) {
      loginAttempts.failure(null, identifier, ip, userAgent, "user_not_found");
      throw new ApiException(ErrorCode.INVALID_CREDENTIALS, "用户名或密码错误");
    }
    if (user.getLockedUntil() != null && user.getLockedUntil().isAfter(Instant.now())) {
      loginAttempts.failure(user.getId(), identifier, ip, userAgent, "account_locked");
      throw new ApiException(ErrorCode.ACCOUNT_LOCKED, "账户已锁定，请稍后再试");
    }
    if (!"active".equals(user.getStatus())) {
      loginAttempts.failure(user.getId(), identifier, ip, userAgent, "account_" + user.getStatus());
      throw new ApiException(ErrorCode.ACCOUNT_DISABLED, "账户状态不可登录：" + user.getStatus());
    }
    if (!encoder.matches(password, user.getPasswordHash())) {
      loginAttempts.failure(user.getId(), identifier, ip, userAgent, "bad_credentials");
      throw new ApiException(ErrorCode.INVALID_CREDENTIALS, "用户名或密码错误");
    }

    loginAttempts.success(user.getId(), identifier, ip, userAgent);
    return issue(user, ip, userAgent);
  }

  @Transactional
  public void logout(String token) {
    sessions.findByTokenHashAndRevokedAtIsNull(hash(token)).ifPresent(session -> {
      session.setRevokedAt(Instant.now());
      sessions.save(session);
    });
  }

  @Transactional
  public int logoutAll(UUID userId) {
    List<UserSession> active = sessions.findByUserIdAndRevokedAtIsNull(userId);
    active.forEach(session -> session.setRevokedAt(Instant.now()));
    sessions.saveAll(active);
    return active.size();
  }

  public CurrentUser me(UUID userId) {
    User user = users.findByIdAndDeletedAtIsNull(userId)
        .orElseThrow(() -> ApiException.notFound("用户不存在"));
    return permissions.resolve(user.getId(), user.getUsername(), user.getNickname());
  }

  public User requireUser(UUID userId) {
    return users.findByIdAndDeletedAtIsNull(userId).orElseThrow(() -> ApiException.notFound("用户不存在"));
  }

  @Transactional
  public void changePassword(UUID userId, String currentPassword, String newPassword) {
    User user = requireUser(userId);
    if (!encoder.matches(currentPassword, user.getPasswordHash())) {
      throw new ApiException(ErrorCode.INVALID_CREDENTIALS, "当前密码不正确");
    }
    validatePassword(newPassword);
    user.setPasswordHash(encoder.encode(newPassword));
    users.save(user);
    logoutAll(userId);
  }

  public List<UserSession> activeSessions(UUID userId) {
    return sessions.findByUserIdAndRevokedAtIsNullOrderByCreatedAtDesc(userId);
  }

  @Transactional
  public void revokeSession(UUID userId, UUID sessionId) {
    UserSession session = sessions.findById(sessionId)
        .orElseThrow(() -> ApiException.notFound("会话不存在"));
    if (!session.getUserId().equals(userId)) throw ApiException.forbidden("不能操作其他用户的会话");
    session.setRevokedAt(Instant.now());
    sessions.save(session);
  }

  public UserSession requireActiveSession(String token) {
    UserSession session = sessions.findByTokenHashAndRevokedAtIsNull(hash(token))
        .orElseThrow(() -> new ApiException(ErrorCode.UNAUTHORIZED, "会话不存在或已退出"));
    if (session.getExpiresAt().isBefore(Instant.now())) {
      throw new ApiException(ErrorCode.UNAUTHORIZED, "会话已过期");
    }
    touch(session);
    return session;
  }

  /**
   * 节流刷新会话最近活跃时间。
   *
   * <p>原实现每个请求都对同一 {@code user_sessions} 行做一次全字段 UPDATE，实测单次 3.7ms，并把并发
   * 请求串行化到同一行锁上（pgbench 同一行 2822 tps，不同行 8629 tps）。这里改为：距上次刷新不足
   * {@code workos.auth.session-touch-seconds} 秒时完全不写库，否则执行一次条件更新。代价是「最近活跃
   * 时间」精度变为分钟级；登录、退出、撤销会话仍写完整时间戳。</p>
   *
   * @param session 当前会话
   */
  private void touch(UserSession session) {
    Instant now = Instant.now();
    Instant lastSeen = session.getLastSeenAt();
    // 距上次刷新仍在阈值内：跳过写库，省掉一次往返与行锁
    if (lastSeen != null && lastSeen.isAfter(now.minusSeconds(sessionTouchSeconds))) return;
    jdbc.update("""
        update user_sessions set last_seen_at = :now
         where id = :id and (last_seen_at is null or last_seen_at < :threshold)
        """, Map.of("now", java.sql.Timestamp.from(now), "id", session.getId(),
        "threshold", java.sql.Timestamp.from(now.minusSeconds(sessionTouchSeconds))));
    session.setLastSeenAt(now);
  }

  @Transactional
  public String forgotPassword(String identifier, boolean exposeToken) {
    User user = byIdentifier(identifier);
    if (user == null || !"active".equals(user.getStatus())) {
      return null;
    }
    String token = java.util.UUID.randomUUID().toString().replace("-", "")
        + java.util.UUID.randomUUID().toString().replace("-", "");
    jdbc.update("""
        insert into password_reset_tokens (user_id, token_hash, expires_at) values (:userId, :hash, :expiresAt)
        """, Map.of("userId", user.getId(), "hash", hash(token),
        "expiresAt", java.sql.Timestamp.from(Instant.now().plus(30, ChronoUnit.MINUTES))));
    jdbc.update("""
        insert into job_executions (job_name, job_key, status, scheduled_at, payload)
        values ('email.send_password_reset', :key, 'pending', now(), :payload)
        on conflict (job_key) do nothing
        """, Map.of("key", "password-reset:" + user.getId() + ":" + Instant.now().toEpochMilli(),
        "payload", "{\"userId\":\"" + user.getId() + "\",\"email\":\"" + user.getEmail() + "\"}"));
    return exposeToken ? token : null;
  }

  @Transactional
  public void resetPassword(String token, String newPassword) {
    validatePassword(newPassword);
    Map<String, Object> row = jdbc.query("""
        select id, user_id from password_reset_tokens
        where token_hash = :hash and used_at is null and expires_at > now()
        """, Map.of("hash", hash(token)), rs -> rs.next()
        ? Map.of("id", rs.getObject("id", UUID.class), "userId", rs.getObject("user_id", UUID.class))
        : null);
    if (row == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, "重置链接无效或已过期");
    UUID userId = (UUID) row.get("userId");
    User user = requireUser(userId);
    user.setPasswordHash(encoder.encode(newPassword));
    user.setFailedLoginCount(0);
    user.setLockedUntil(null);
    users.save(user);
    jdbc.update("update password_reset_tokens set used_at = now() where id = :id", Map.of("id", row.get("id")));
    logoutAll(userId);
  }

  public static void validatePassword(String password) {
    if (password == null || password.length() < 8) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "密码长度至少 8 位");
    }
    boolean hasLetter = password.chars().anyMatch(Character::isLetter);
    boolean hasDigit = password.chars().anyMatch(Character::isDigit);
    if (!hasLetter || !hasDigit) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "密码必须同时包含字母和数字");
    }
  }

  public static String hash(String token) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(digest.digest(token.getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) {
      throw new IllegalStateException("failed to hash token", e);
    }
  }

  private AuthResult issue(User user, String ip, String userAgent) {
    Instant expiresAt = Instant.now().plus(properties.accessTokenMinutes(), ChronoUnit.MINUTES);
    UserSession session = new UserSession();
    session.setUserId(user.getId());
    session.setTokenHash("pending");
    session.setDevice(device(userAgent));
    session.setUserAgent(truncate(userAgent, 500));
    session.setIp(truncate(ip, 60));
    session.setLastSeenAt(Instant.now());
    session.setExpiresAt(expiresAt);
    sessions.save(session);

    String token = jwt.issue(user.getId(), session.getId(), expiresAt);
    session.setTokenHash(hash(token));
    sessions.save(session);

    String refreshToken = jwt.issue(user.getId(), session.getId(), expiresAt);
    CurrentUser currentUser = permissions.resolve(user.getId(), user.getUsername(), user.getNickname());
    return new AuthResult(token, refreshToken, expiresAt, currentUser);
  }

  private User byIdentifier(String identifier) {
    String value = identifier == null ? "" : identifier.trim();
    return users.findByUsernameIgnoreCaseAndDeletedAtIsNull(value)
        .or(() -> users.findByEmailIgnoreCaseAndDeletedAtIsNull(value))
        .or(() -> users.findByPhoneAndDeletedAtIsNull(value))
        .orElse(null);
  }

  private static String device(String userAgent) {
    if (userAgent == null) return "unknown";
    String ua = userAgent.toLowerCase(Locale.ROOT);
    if (ua.contains("mobile") || ua.contains("iphone") || ua.contains("android")) return "mobile";
    return "desktop";
  }

  private static String truncate(String value, int max) {
    if (value == null) return null;
    return value.length() <= max ? value : value.substring(0, max);
  }
}
