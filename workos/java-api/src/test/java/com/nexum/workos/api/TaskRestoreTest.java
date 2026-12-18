package com.nexum.workos.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.nexum.workos.support.ApiTestBase;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * 恢复完成状态的回归测试：restore 必须真正把状态回退，而不是只清空完成时间。
 *
 * @author lvdaxianer@yeah.net
 */
class TaskRestoreTest extends ApiTestBase {

  @Test
  @DisplayName("恢复已完成任务回到完成前的状态并清空进度")
  void restoreRollsBackStatus() throws Exception {
    Account account = register("rst");
    Org org = createOrg(account, "恢复组织");
    UUID projectId = createProject(account, org, "恢复项目");
    UUID taskId = createTask(account, projectId, "恢复任务");

    var before = getJson("/api/tasks/" + taskId, account.token());
    String initial = before.path("status").asText();

    raw(post("/api/tasks/" + taskId + "/complete"), account.token(), null);

    var done = getJson("/api/tasks/" + taskId, account.token());
    assertThat(done.path("status").asText()).isEqualTo("done");
    assertThat(done.path("progress").asInt()).isEqualTo(100);

    var restored = raw(post("/api/tasks/" + taskId + "/restore"), account.token(), null);
    assertThat(restored.getResponse().getStatus()).isEqualTo(200);
    assertThat(json(restored).path("data").path("status").asText()).isEqualTo(initial);
    assertThat(json(restored).path("data").path("progress").asInt()).isZero();
    assertThat(json(restored).path("data").path("completedAt").asText("")).isEmpty();

    Integer hist = jdbc.queryForObject(
        "select count(*) from task_status_history where task_id = ? and from_status = 'done' and to_status = ?",
        Integer.class, taskId, initial);
    assertThat(hist).isEqualTo(1);
  }

  @Test
  @DisplayName("未完成的任务不能恢复，返回 409")
  void restoreRejectsNotDone() throws Exception {
    Account account = register("rst2");
    Org org = createOrg(account, "恢复组织2");
    UUID projectId = createProject(account, org, "恢复项目2");
    UUID taskId = createTask(account, projectId, "未完成任务");

    var conflict = raw(post("/api/tasks/" + taskId + "/restore"), account.token(), null);

    assertThat(conflict.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(conflict).path("error").path("code").asText()).isEqualTo("CONFLICT");
  }
}
