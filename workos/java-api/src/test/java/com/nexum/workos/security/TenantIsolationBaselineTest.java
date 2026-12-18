package com.nexum.workos.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.nexum.workos.support.ApiTestBase;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class TenantIsolationBaselineTest extends ApiTestBase {

  @Test
  @DisplayName("非成员访问其他组织返回 403")
  void outsiderCannotReadOrg() throws Exception {
    Account owner = register("owner");
    Org org = createOrg(owner, "A 组织");
    Account outsider = register("outsider");

    var result = raw(get("/api/organizations/" + org.id() + "/members"), outsider.token(), null);
    assertThat(result.getResponse().getStatus()).isEqualTo(403);
  }

  @Test
  @DisplayName("非项目成员无法读取项目任务")
  void outsiderCannotReadProjectTasks() throws Exception {
    Account owner = register("owner2");
    Org org = createOrg(owner, "B 组织");
    UUID projectId = createProject(owner, org, "项目 B");
    createTask(owner, projectId, "仅内部可见");

    Account intruder = register("intruder");
    var result = raw(get("/api/tasks?projectId=" + projectId), intruder.token(), null);
    assertThat(result.getResponse().getStatus()).isIn(403, 404);
  }

  @Test
  @DisplayName("组织成员可以读取组织工作空间")
  void memberCanListWorkspaces() throws Exception {
    Account owner = register("owner3");
    Org org = createOrg(owner, "C 组织");
    var list = getJson("/api/workspaces?organizationId=" + org.id(), owner.token());
    assertThat(list.size()).isGreaterThanOrEqualTo(1);
  }
}
