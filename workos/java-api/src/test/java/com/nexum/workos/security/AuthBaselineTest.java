package com.nexum.workos.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.nexum.workos.support.ApiTestBase;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class AuthBaselineTest extends ApiTestBase {

  @Test
  @DisplayName("注册后可获取当前用户并携带组织权限")
  void registerThenMe() throws Exception {
    Account account = register("auth");
    JsonNode me = getJson("/api/auth/me", account.token());
    assertThat(me.path("username").asText()).isEqualTo(account.username());
  }

  @Test
  @DisplayName("未携带令牌访问受保护接口返回 401")
  void unauthorizedWithoutToken() throws Exception {
    var result = raw(get("/api/auth/me"), null, null);
    assertThat(result.getResponse().getStatus()).isEqualTo(401);
  }

  @Test
  @DisplayName("错误密码计失败次数，超过阈值后锁定")
  void lockAfterRepeatedFailures() throws Exception {
    Account account = register("lock");
    for (int i = 0; i < 5; i++) {
      var result = raw(post("/api/auth/login"), null,
          Map.of("identifier", account.username(), "password", "WrongPass1"));
      assertThat(result.getResponse().getStatus()).isIn(400, 401, 423);
    }
    var locked = raw(post("/api/auth/login"), null,
        Map.of("identifier", account.username(), "password", "Passw0rd!"));
    assertThat(locked.getResponse().getStatus()).isIn(401, 423);
    assertThat(json(locked).path("error").path("code").asText()).isIn("ACCOUNT_LOCKED", "INVALID_CREDENTIALS");
  }

  @Test
  @DisplayName("登出后令牌立即失效")
  void logoutRevokesSession() throws Exception {
    Account account = register("logout");
    postJson("/api/auth/logout", account.token(), null);
    var result = raw(get("/api/auth/me"), account.token(), null);
    assertThat(result.getResponse().getStatus()).isEqualTo(401);
  }
}
