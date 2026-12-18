package com.nexum.workos.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.nexum.workos.support.ApiTestBase;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * 幂等写入基线测试：重复提交只落库一条，同键换请求体必须被拒绝。
 *
 * @author lvdaxianer@yeah.net
 */
class IdempotencyBaselineTest extends ApiTestBase {

  @Test
  @DisplayName("同一幂等键重复创建任务只落库一次且重放同一响应")
  void replayCreateTask() throws Exception {
    Account account = register("idem");
    Org org = createOrg(account, "幂等组织");
    UUID projectId = createProject(account, org, "幂等项目");
    String key = UUID.randomUUID().toString();

    var firstResult = raw(post("/api/tasks?projectId=" + projectId).header("Idempotency-Key", key),
        account.token(), Map.of("title", "幂等任务"));
    var replayResult = raw(post("/api/tasks?projectId=" + projectId).header("Idempotency-Key", key),
        account.token(), Map.of("title", "幂等任务"));

    assertThat(firstResult.getResponse().getStatus()).isEqualTo(200);
    assertThat(replayResult.getResponse().getStatus()).isEqualTo(200);
    String firstId = json(firstResult).path("data").path("id").asText();
    assertThat(firstId).isNotBlank();
    // 重放必须返回完全相同的任务与响应结构
    assertThat(json(replayResult).path("data").path("id").asText()).isEqualTo(firstId);
    Integer count = jdbc.queryForObject("select count(*) from tasks where project_id = ?", Integer.class, projectId);
    assertThat(count).isEqualTo(1);
  }

  @Test
  @DisplayName("同一幂等键换请求体返回 409")
  void rejectDifferentPayload() throws Exception {
    Account account = register("idem2");
    Org org = createOrg(account, "幂等组织2");
    UUID projectId = createProject(account, org, "幂等项目2");
    String key = UUID.randomUUID().toString();

    raw(post("/api/tasks?projectId=" + projectId).header("Idempotency-Key", key),
        account.token(), Map.of("title", "原始标题"));
    var conflict = raw(post("/api/tasks?projectId=" + projectId).header("Idempotency-Key", key),
        account.token(), Map.of("title", "不同标题"));

    assertThat(conflict.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(conflict).path("error").path("code").asText()).isEqualTo("CONFLICT");
  }

  @Test
  @DisplayName("未携带幂等键时按普通创建处理")
  void worksWithoutKey() throws Exception {
    Account account = register("idem3");
    Org org = createOrg(account, "幂等组织3");
    UUID projectId = createProject(account, org, "幂等项目3");

    createTask(account, projectId, "普通任务");
    createTask(account, projectId, "普通任务");

    Integer count = jdbc.queryForObject("select count(*) from tasks where project_id = ?", Integer.class, projectId);
    assertThat(count).isEqualTo(2);
  }
}
