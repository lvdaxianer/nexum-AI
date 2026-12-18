package com.nexum.workos.service;

import com.nexum.workos.domain.LoginLog;
import com.nexum.workos.repo.LoginLogRepository;
import com.nexum.workos.security.AuthProperties;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 登录尝试记录必须在独立事务中提交：认证失败会抛异常并回滚外层事务，
 * 如果失败计数与登录日志跟随回滚，锁定策略就永远不会生效。
 */
@Service
public class LoginAttemptService {
  private final LoginLogRepository loginLogs;
  private final NamedParameterJdbcTemplate jdbc;
  private final AuthProperties properties;

  public LoginAttemptService(LoginLogRepository loginLogs, NamedParameterJdbcTemplate jdbc, AuthProperties properties) {
    this.loginLogs = loginLogs;
    this.jdbc = jdbc;
    this.properties = properties;
  }

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void failure(UUID userId, String identifier, String ip, String userAgent, String reason) {
    if (userId != null) {
      Map<String, Object> params = new HashMap<>();
      params.put("id", userId);
      params.put("max", properties.maxFailedLogins());
      params.put("lock", properties.lockMinutes());
      jdbc.update("""
          update users set
            failed_login_count = failed_login_count + 1,
            locked_until = case when failed_login_count + 1 >= :max
              then now() + make_interval(mins => :lock) else locked_until end,
            updated_at = now()
          where id = :id
          """, params);
    }
    writeLog(userId, identifier, ip, userAgent, false, reason);
  }

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void success(UUID userId, String identifier, String ip, String userAgent) {
    jdbc.update("""
        update users set failed_login_count = 0, locked_until = null, last_login_at = now(), updated_at = now()
        where id = :id
        """, Map.of("id", userId));
    writeLog(userId, identifier, ip, userAgent, true, null);
  }

  private void writeLog(UUID userId, String identifier, String ip, String userAgent, boolean success, String reason) {
    LoginLog log = new LoginLog();
    log.setUserId(userId);
    log.setUsername(truncate(identifier, 190));
    log.setIp(truncate(ip, 60));
    log.setUserAgent(truncate(userAgent, 500));
    log.setDevice(userAgent != null && userAgent.toLowerCase().contains("mobile") ? "mobile" : "desktop");
    log.setSuccess(success);
    log.setFailureReason(reason);
    log.setRiskLevel("low");
    loginLogs.save(log);
  }

  private static String truncate(String value, int max) {
    if (value == null) return null;
    return value.length() <= max ? value : value.substring(0, max);
  }
}
