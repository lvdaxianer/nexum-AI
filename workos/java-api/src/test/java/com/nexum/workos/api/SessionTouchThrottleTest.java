package com.nexum.workos.api;

import static org.assertj.core.api.Assertions.assertThat;

import com.nexum.workos.support.ApiTestBase;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

/**
 * 会话活跃时间节流测试：阈值内的请求不写库，超过阈值必须刷新，登录/退出仍写完整时间戳。
 *
 * @author lvdaxianer@yeah.net
 */
@TestPropertySource(properties = "workos.auth.session-touch-seconds=1")
class SessionTouchThrottleTest extends ApiTestBase {

  private Instant lastSeen(String token) {
    return jdbc.queryForObject(
        "select last_seen_at from user_sessions where token_hash = encode(sha256(convert_to(?,'UTF8')),'hex')",
        Instant.class, token);
  }

  @Test
  @DisplayName("阈值内的连续请求不刷新最近活跃时间")
  void skipWithinThreshold() throws Exception {
    Account account = register("touch");
    Instant first = lastSeen(account.token());
    assertThat(first).isNotNull();

    getJson("/api/auth/me", account.token());
    getJson("/api/auth/me", account.token());
    // 距上次刷新不足 1s，不应产生新的写入
    assertThat(lastSeen(account.token())).isEqualTo(first);
  }

  @Test
  @DisplayName("超过阈值后刷新最近活跃时间")
  void refreshAfterThreshold() throws Exception {
    Account account = register("touch2");
    Instant first = lastSeen(account.token());
    Thread.sleep(1200);
    getJson("/api/auth/me", account.token());
    Instant refreshed = lastSeen(account.token());
    assertThat(refreshed).isAfter(first);
  }
}
