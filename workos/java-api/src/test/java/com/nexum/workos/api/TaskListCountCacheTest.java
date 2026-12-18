package com.nexum.workos.api;

import static org.assertj.core.api.Assertions.assertThat;

import com.nexum.workos.support.ApiTestBase;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

/**
 * 列表分页总数缓存测试：TTL 内的总数允许陈旧，超过 TTL 后必须收敛到真实值。
 *
 * @author lvdaxianer@yeah.net
 */
@TestPropertySource(properties = "workos.perf.count-cache-ttl-ms=100")
class TaskListCountCacheTest extends ApiTestBase {

  @Test
  @DisplayName("TTL 到期后分页总数收敛到最新值")
  void totalConvergesAfterTtl() throws Exception {
    Account account = register("count");
    Org org = createOrg(account, "计数组织");
    UUID projectId = createProject(account, org, "计数项目");
    createTask(account, projectId, "任务一");

    long first = getJson("/api/tasks?projectId=" + projectId + "&page=0&size=20", account.token())
        .path("total").asLong();
    assertThat(first).isEqualTo(1);

    createTask(account, projectId, "任务二");
    // 立即读取命中缓存，总数仍为 1
    long cached = getJson("/api/tasks?projectId=" + projectId + "&page=0&size=20", account.token())
        .path("total").asLong();
    assertThat(cached).isEqualTo(1);

    Thread.sleep(200);
    long refreshed = getJson("/api/tasks?projectId=" + projectId + "&page=0&size=20", account.token())
        .path("total").asLong();
    assertThat(refreshed).isEqualTo(2);
  }

  @Test
  @DisplayName("不同过滤条件使用独立缓存键")
  void filtersUseSeparateKeys() throws Exception {
    Account account = register("count2");
    Org org = createOrg(account, "计数组织2");
    UUID projectId = createProject(account, org, "计数项目2");
    createTask(account, projectId, "待办任务");

    long all = getJson("/api/tasks?projectId=" + projectId, account.token()).path("total").asLong();
    long done = getJson("/api/tasks?projectId=" + projectId + "&status=done", account.token())
        .path("total").asLong();
    assertThat(all).isEqualTo(1);
    assertThat(done).isZero();
  }
}
