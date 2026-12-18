package com.nexum.workos.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.nexum.workos.support.ApiTestBase;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Web 层错误映射回归测试：客户端错误必须返回 4xx，不能表现为 500。
 *
 * @author lvdaxianer@yeah.net
 */
class ErrorMappingTest extends ApiTestBase {

  @Test
  @DisplayName("未知路由返回 404 而不是 500")
  void unknownRouteReturns404() throws Exception {
    Account account = register("em404");
    // 带合法令牌访问不存在的路由，AuthInterceptor 放行后应由兜底映射给出 404
    var result = mvc.perform(get("/api/not-exist/{id}", UUID.randomUUID())
        .header("Authorization", "Bearer " + account.token())).andReturn();
    assertThat(result.getResponse().getStatus()).isEqualTo(404);
  }

  @Test
  @DisplayName("路径变量不是合法 UUID 时返回 400")
  void invalidPathVariableReturns400() throws Exception {
    Account account = register("em");
    var result = mvc.perform(get("/api/tasks/not-a-uuid").header("Authorization", "Bearer " + account.token()))
        .andReturn();
    assertThat(result.getResponse().getStatus()).isEqualTo(400);
    assertThat(json(result).path("error").path("code").asText()).isEqualTo("VALIDATION_FAILED");
  }

  @Test
  @DisplayName("不支持的方法返回 405")
  void unsupportedMethodReturns405() throws Exception {
    var result = mvc.perform(delete("/api/health")).andReturn();
    assertThat(result.getResponse().getStatus()).isEqualTo(405);
  }

  @Test
  @DisplayName("签名非法的令牌返回 401 而不是 500")
  void malformedTokenReturns401() throws Exception {
    var result = mvc.perform(get("/api/tasks").param("projectId", UUID.randomUUID().toString())
        .header("Authorization", "Bearer bad.token.x")).andReturn();
    assertThat(result.getResponse().getStatus()).isEqualTo(401);
    assertThat(json(result).path("error").path("code").asText()).isEqualTo("UNAUTHORIZED");
  }

  @Test
  @DisplayName("请求体不是合法 JSON 时返回 400")
  void malformedJsonReturns400() throws Exception {
    var result = mvc.perform(post("/api/auth/login").contentType("application/json").content("{bad json"))
        .andReturn();
    assertThat(result.getResponse().getStatus()).isEqualTo(400);
    assertThat(json(result).path("error").path("code").asText()).isEqualTo("VALIDATION_FAILED");
  }
}
