package com.nexum.workos.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.nexum.workos.support.ApiTestBase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

/**
 * 企业项目交付中心集成测试：交付状态流、审批门禁、里程碑聚合、附件元数据、运营摘要、异步导出与租户隔离。
 *
 * <p>全部走真实 HTTP + 真实 PostgreSQL（含 Flyway V7/V8），验证「绕过审批直改状态返回 409」
 * 「驳回必须填写原因」「同键审批重放返回首条记录」「观察者无审批权」「跨组织不可见」等交付中心硬约束。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@TestPropertySource(properties = "workos.export.dir=target/test-exports")
class DeliveryCenterTest extends ApiTestBase {

  private UUID createMilestone(Account owner, UUID projectId, String name) throws Exception {
    return UUID.fromString(postJson("/api/projects/" + projectId + "/milestones", owner.token(),
        Map.of("name", name, "sortOrder", 1)).path("id").asText());
  }

  @Test
  @DisplayName("新项目默认交付状态流：包含评审与验收状态，4 条边受审批门禁保护")
  void defaultWorkflowHasDeliveryStates() throws Exception {
    Account owner = register("flow");
    Org org = createOrg(owner, "交付组织");
    UUID projectId = createProject(owner, org, "交付项目");

    JsonNode workflow = getJson("/api/projects/" + projectId + "/workflow-config", owner.token());
    List<String> codes = workflow.path("states").findValuesAsText("code");
    assertThat(codes).contains("draft", "pending_review", "approved", "in_progress", "pending_acceptance",
        "done", "blocked", "cancelled");

    long gated = 0;
    for (JsonNode transition : workflow.path("transitions")) {
      if (transition.path("requiresApproval").asBoolean()) gated++;
    }
    assertThat(gated).isEqualTo(4);
  }

  @Test
  @DisplayName("审批：绕过审批直改状态返回 409，驳回需原因，通过后状态推进")
  void approvalGatedTransition() throws Exception {
    Account owner = register("approve");
    Org org = createOrg(owner, "审批组织");
    UUID projectId = createProject(owner, org, "审批项目");
    UUID taskId = createTask(owner, projectId, "需要评审的任务");

    putJson("/api/tasks/" + taskId, owner.token(), Map.of("status", "pending_review"));

    var blocked = raw(put("/api/tasks/" + taskId), owner.token(), Map.of("status", "approved"));
    assertThat(blocked.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(blocked).path("error").path("code").asText()).isEqualTo("INVALID_STATE_TRANSITION");

    var noReason = raw(post("/api/tasks/" + taskId + "/approvals"), owner.token(), Map.of("action", "reject"));
    assertThat(noReason.getResponse().getStatus()).isEqualTo(400);

    JsonNode approved = postJson("/api/tasks/" + taskId + "/approvals", owner.token(),
        Map.of("action", "approve", "reason", "评审通过"));
    assertThat(approved.path("toStatus").asText()).isEqualTo("approved");
    assertThat(getJson("/api/tasks/" + taskId, owner.token()).path("status").asText()).isEqualTo("approved");
    assertThat(getJson("/api/tasks/" + taskId + "/approvals", owner.token()).size()).isEqualTo(1);
  }

  @Test
  @DisplayName("审批幂等：相同 Idempotency-Key 重放返回首条记录，不重复推进状态")
  void approvalIsIdempotent() throws Exception {
    Account owner = register("idem");
    Org org = createOrg(owner, "幂等组织");
    UUID projectId = createProject(owner, org, "幂等项目");
    UUID taskId = createTask(owner, projectId, "幂等审批任务");
    putJson("/api/tasks/" + taskId, owner.token(), Map.of("status", "pending_review"));

    String key = UUID.randomUUID().toString();
    var first = raw(post("/api/tasks/" + taskId + "/approvals").header("Idempotency-Key", key), owner.token(),
        Map.of("action", "approve", "reason", "评审通过"));
    assertThat(first.getResponse().getStatus()).isEqualTo(200);
    var replay = raw(post("/api/tasks/" + taskId + "/approvals").header("Idempotency-Key", key), owner.token(),
        Map.of("action", "approve", "reason", "评审通过"));
    assertThat(replay.getResponse().getStatus()).isEqualTo(200);
    assertThat(data(replay).path("id").asText()).isEqualTo(data(first).path("id").asText());
    assertThat(getJson("/api/tasks/" + taskId + "/approvals", owner.token()).size()).isEqualTo(1);
  }

  @Test
  @DisplayName("验收：待验收必须走验收审批，完成后进度置 100")
  void acceptanceRequiresApproval() throws Exception {
    Account owner = register("accept");
    Org org = createOrg(owner, "验收组织");
    UUID projectId = createProject(owner, org, "验收项目");
    UUID taskId = createTask(owner, projectId, "待验收任务");

    putJson("/api/tasks/" + taskId, owner.token(), Map.of("status", "pending_review"));
    postJson("/api/tasks/" + taskId + "/approvals", owner.token(), Map.of("action", "approve"));
    putJson("/api/tasks/" + taskId, owner.token(), Map.of("status", "in_progress"));
    putJson("/api/tasks/" + taskId, owner.token(), Map.of("status", "pending_acceptance"));

    var direct = raw(put("/api/tasks/" + taskId), owner.token(), Map.of("status", "done"));
    assertThat(direct.getResponse().getStatus()).isEqualTo(409);

    JsonNode accepted = postJson("/api/tasks/" + taskId + "/approvals", owner.token(),
        Map.of("action", "accept", "reason", "客户验收通过"));
    assertThat(accepted.path("toStatus").asText()).isEqualTo("done");
    JsonNode detail = getJson("/api/tasks/" + taskId, owner.token());
    assertThat(detail.path("status").asText()).isEqualTo("done");
    assertThat(detail.path("progress").asInt()).isEqualTo(100);
  }

  @Test
  @DisplayName("里程碑：任务归属后聚合任务数与完成度，任务列表支持按里程碑筛选")
  void milestoneAggregatesTasks() throws Exception {
    Account owner = register("ms");
    Org org = createOrg(owner, "里程碑组织");
    UUID projectId = createProject(owner, org, "里程碑项目");
    UUID milestoneId = createMilestone(owner, projectId, "M1 发布");

    postJson("/api/tasks?projectId=" + projectId, owner.token(),
        Map.of("title", "任务一", "milestoneId", milestoneId.toString()));
    postJson("/api/tasks?projectId=" + projectId, owner.token(),
        Map.of("title", "任务二", "milestoneId", milestoneId.toString()));

    JsonNode list = getJson("/api/projects/" + projectId + "/milestones", owner.token());
    assertThat(list.size()).isEqualTo(1);
    assertThat(list.get(0).path("taskTotal").asLong()).isEqualTo(2);
    assertThat(list.get(0).path("taskDone").asLong()).isZero();
    assertThat(list.get(0).path("progress").asInt()).isZero();

    JsonNode filtered = getJson("/api/tasks?projectId=" + projectId + "&milestoneId=" + milestoneId, owner.token());
    assertThat(filtered.path("total").asLong()).isEqualTo(2);
  }

  @Test
  @DisplayName("附件元数据：登记后可查询，非法大小被校验拒绝")
  void attachmentMetadata() throws Exception {
    Account owner = register("att");
    Org org = createOrg(owner, "附件组织");
    UUID projectId = createProject(owner, org, "附件项目");
    UUID taskId = createTask(owner, projectId, "带附件的任务");

    var created = raw(post("/api/tasks/" + taskId + "/attachments"), owner.token(), Map.of(
        "fileName", "验收报告.pdf", "mimeType", "application/pdf", "sizeBytes", 2048,
        "storageKey", "s3://bucket/report.pdf", "checksumSha256", "deadbeef"));
    assertThat(created.getResponse().getStatus()).isEqualTo(200);
    assertThat(utf8Body(created)).contains("验收报告.pdf");
    assertThat(getJson("/api/tasks/" + taskId + "/attachments", owner.token()).size()).isEqualTo(1);

    var invalid = raw(post("/api/tasks/" + taskId + "/attachments"), owner.token(), Map.of(
        "fileName", "bad.bin", "sizeBytes", 0, "storageKey", "s3://bucket/bad"));
    assertThat(invalid.getResponse().getStatus()).isEqualTo(400);
  }

  @Test
  @DisplayName("运营摘要：只聚合本项目任务，返回缓存 TTL 与负责人分页")
  void opsSummaryAggregates() throws Exception {
    Account owner = register("ops");
    Org org = createOrg(owner, "运营组织");
    UUID projectA = createProject(owner, org, "运营项目A");
    UUID projectB = createProject(owner, org, "运营项目B");
    createTask(owner, projectA, "A-1");
    createTask(owner, projectA, "A-2");
    createTask(owner, projectB, "B-1");

    JsonNode ops = getJson("/api/projects/" + projectA + "/ops-summary?page=0&size=10", owner.token());
    assertThat(ops.path("summary").path("totalTasks").asLong()).isEqualTo(2);
    assertThat(ops.path("summary").path("openTasks").asLong()).isEqualTo(2);
    assertThat(ops.path("assignees").path("total").asLong()).isZero();
    assertThat(ops.path("cacheTtlMs").asLong()).isPositive();
    assertThat(ops.path("windowHours").asLong()).isEqualTo(720);

    // 默认时间窗对齐到整分钟：连续两次请求共享同一缓存键，摘要聚合不会每请求都全量重算
    JsonNode again = getJson("/api/projects/" + projectA + "/ops-summary?page=0&size=10", owner.token());
    assertThat(again.path("summary").path("from").asText()).isEqualTo(ops.path("summary").path("from").asText());
    assertThat(again.path("summary").path("to").asText()).isEqualTo(ops.path("summary").path("to").asText());
  }

  @Test
  @DisplayName("异步导出：创建 → 成功 → 下载 CSV，表头与行数一致")
  void asyncExportProducesCsv() throws Exception {
    Account owner = register("exp");
    Org org = createOrg(owner, "导出组织");
    UUID projectId = createProject(owner, org, "导出项目");
    for (int i = 0; i < 5; i++) createTask(owner, projectId, "导出任务" + i);

    JsonNode job = postJson("/api/projects/" + projectId + "/exports", owner.token(), Map.of("type", "tasks"));
    String jobId = job.path("id").asText();
    String status = job.path("status").asText();
    for (int i = 0; i < 100 && !"succeeded".equals(status) && !"failed".equals(status); i++) {
      Thread.sleep(100);
      status = getJson("/api/exports/" + jobId, owner.token()).path("status").asText();
    }
    assertThat(status).isEqualTo("succeeded");
    assertThat(getJson("/api/exports/" + jobId, owner.token()).path("totalRows").asLong()).isEqualTo(5);

    var download = raw(get("/api/exports/" + jobId + "/download"), owner.token(), null);
    assertThat(download.getResponse().getStatus()).isEqualTo(200);
    String csv = download.getResponse().getContentAsString();
    assertThat(csv.lines().count()).isEqualTo(6);
    assertThat(csv.lines().findFirst().orElseThrow()).startsWith("number,title,status");
  }

  @Test
  @DisplayName("并发导出：同时创建多个任务全部成功，不应有任务停在 queued（提交时序回归）")
  void concurrentExportsAllSucceed() throws Exception {
    Account owner = register("par");
    Org org = createOrg(owner, "并发导出组织");
    UUID projectId = createProject(owner, org, "并发导出项目");
    for (int i = 0; i < 20; i++) createTask(owner, projectId, "并发任务" + i);

    int jobs = 6;
    java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(jobs);
    List<java.util.concurrent.Future<String>> futures = new java.util.ArrayList<>();
    for (int i = 0; i < jobs; i++) {
      futures.add(pool.submit(() -> postJson("/api/projects/" + projectId + "/exports", owner.token(),
          Map.of("type", "tasks")).path("id").asText()));
    }
    List<String> jobIds = new java.util.ArrayList<>();
    for (var future : futures) jobIds.add(future.get(30, java.util.concurrent.TimeUnit.SECONDS));
    pool.shutdown();

    for (String jobId : jobIds) {
      String status = "queued";
      for (int i = 0; i < 200 && !"succeeded".equals(status) && !"failed".equals(status); i++) {
        Thread.sleep(50);
        status = getJson("/api/exports/" + jobId, owner.token()).path("status").asText();
      }
      assertThat(status).as("导出任务 %s 状态", jobId).isEqualTo("succeeded");
    }
  }

  @Test
  @DisplayName("任务分配通知：分配给其他成员后接收方收到一条通知（created_at 必填回归）")
  void assignTaskNotifiesAssignee() throws Exception {
    Account owner = register("notify");
    Org org = createOrg(owner, "通知组织");
    UUID projectId = createProject(owner, org, "通知项目");
    Account assignee = register("assignee");
    invite(owner, org, assignee, "member");
    postJson("/api/projects/" + projectId + "/members", owner.token(),
        Map.of("userId", assignee.userId().toString(), "roleCode", "member"));

    JsonNode created = postJson("/api/tasks?projectId=" + projectId, owner.token(),
        Map.of("title", "指派给同事的任务", "assigneeId", assignee.userId().toString()));
    assertThat(created.path("assigneeId").asText()).isEqualTo(assignee.userId().toString());

    JsonNode inbox = getJson("/api/notifications", assignee.token());
    JsonNode items = inbox.isArray() ? inbox : inbox.path("items");
    assertThat(items.findValuesAsText("type")).contains("task.assigned");
  }

  @Test
  @DisplayName("墙钟回拨：状态历史按 seq 排序，审批耗时不出现负值")
  void approvalDurationSurvivesClockSkew() throws Exception {
    Account owner = register("skew");
    Org org = createOrg(owner, "时钟组织");
    UUID projectId = createProject(owner, org, "时钟项目");
    UUID taskId = createTask(owner, projectId, "时钟回拨任务");
    putJson("/api/tasks/" + taskId, owner.token(), Map.of("status", "pending_review"));

    // 模拟 NTP 回拨：先插一条「时间在未来」的历史（按 created_at 排序会被误选），
    // 再插一条 seq 更大但时间更早的历史（这才是真正最后一次进入 pending_review）
    jdbc.update("""
        insert into task_status_history (organization_id, project_id, task_id, from_status, to_status,
                                         actor_name, source, created_at)
        select organization_id, project_id, id, 'draft', 'pending_review', 'clock', 'manual',
               now() + interval '2 hours'
          from tasks where id = ?
        """, taskId);
    jdbc.update("""
        insert into task_status_history (organization_id, project_id, task_id, from_status, to_status,
                                         actor_name, source, created_at)
        select organization_id, project_id, id, 'approved', 'pending_review', 'clock', 'manual',
               now() - interval '1 minute'
          from tasks where id = ?
        """, taskId);

    JsonNode approved = postJson("/api/tasks/" + taskId + "/approvals", owner.token(),
        Map.of("action", "approve", "reason", "回拨场景评审"));

    // 取 seq 最新的一条（now-1min）→ 约 60s；若按 created_at 排序会取到未来时间并算出负耗时
    assertThat(approved.path("durationMs").asLong()).isBetween(55_000L, 120_000L);
    assertThat(getJson("/api/tasks/" + taskId + "/approvals", owner.token()).size()).isEqualTo(1);
  }

  @Test
  @DisplayName("租户隔离：非本组织用户读取里程碑/运营摘要/导出均返回 403")
  void crossOrganizationIsolation() throws Exception {
    Account owner = register("isoA");
    Org orgA = createOrg(owner, "隔离组织A");
    UUID projectA = createProject(owner, orgA, "隔离项目A");
    createTask(owner, projectA, "A 的任务");

    Account outsider = register("isoB");
    createOrg(outsider, "隔离组织B");

    assertThat(raw(get("/api/projects/" + projectA + "/milestones"), outsider.token(), null)
        .getResponse().getStatus()).isEqualTo(403);
    assertThat(raw(get("/api/projects/" + projectA + "/ops-summary"), outsider.token(), null)
        .getResponse().getStatus()).isEqualTo(403);
    assertThat(raw(post("/api/projects/" + projectA + "/exports"), outsider.token(), Map.of("type", "tasks"))
        .getResponse().getStatus()).isEqualTo(403);
  }

  @Test
  @DisplayName("观察者角色：可读里程碑，但不能审批")
  void viewerCannotApprove() throws Exception {
    Account owner = register("viewOwner");
    Org org = createOrg(owner, "观察者组织");
    UUID projectId = createProject(owner, org, "观察者项目");
    UUID taskId = createTask(owner, projectId, "待评审任务");
    putJson("/api/tasks/" + taskId, owner.token(), Map.of("status", "pending_review"));

    Account viewer = register("viewer");
    invite(owner, org, viewer, "guest");
    postJson("/api/projects/" + projectId + "/members", owner.token(),
        Map.of("userId", viewer.userId().toString(), "roleCode", "viewer"));

    assertThat(getJson("/api/projects/" + projectId + "/milestones", viewer.token()).isArray()).isTrue();

    var denied = raw(post("/api/tasks/" + taskId + "/approvals"), viewer.token(), Map.of("action", "approve"));
    assertThat(denied.getResponse().getStatus()).isEqualTo(403);
  }
}
