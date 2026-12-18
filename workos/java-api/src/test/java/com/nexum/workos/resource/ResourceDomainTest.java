package com.nexum.workos.resource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.nexum.workos.support.ApiTestBase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * 工时与资源域集成测试：真实 PostgreSQL + 完整鉴权。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
class ResourceDomainTest extends ApiTestBase {

  private UUID worklog(Account owner, Org org, UUID projectId, String date, int minutes, String key) throws Exception {
    var builder = post("/api/worklogs?organizationId=" + org.id());
    if (key != null) builder = builder.header("Idempotency-Key", key);
    var result = raw(builder, owner.token(), Map.of(
        "projectId", projectId.toString(), "workDate", date, "minutes", minutes, "description", "实现任务"
    ));
    assertThat(result.getResponse().getStatus()).isEqualTo(200);
    return UUID.fromString(json(result).path("data").path("id").asText());
  }

  @Test
  void worklogApprovalAndProjectCost() throws Exception {
    Account owner = register("res");
    Org org = createOrg(owner, "资源组织");
    UUID projectId = createProject(owner, org, "成本项目");

    postJson("/api/rate-cards?organizationId=" + org.id(), owner.token(), Map.of(
        "userId", owner.userId().toString(), "hourlyRate", 300, "currency", "CNY", "effectiveFrom", "2026-01-01"
    ));

    UUID logId = worklog(owner, org, projectId, "2026-01-05", 480, "key-1");
    postJson("/api/worklogs/submit?organizationId=" + org.id(), owner.token(), Map.of("ids", List.of(logId.toString())));
    var approved = postJson("/api/worklogs/" + logId + "/approve?organizationId=" + org.id(), owner.token(),
        Map.of("decision", "approve", "comment", "ok"));
    assertThat(approved.path("status").asText()).isEqualTo("approved");

    var cost = getJson("/api/projects/" + projectId + "/cost?organizationId=" + org.id(), owner.token());
    assertThat(cost.path("minutes").asInt()).isEqualTo(480);
    assertThat(cost.path("hours").asDouble()).isEqualTo(8.0);
    assertThat(cost.path("cost").asDouble()).isEqualTo(2400.0);
  }

  @Test
  void duplicateIdempotencyKeyDoesNotCreateSecondWorklog() throws Exception {
    Account owner = register("idem");
    Org org = createOrg(owner, "幂等组织");
    UUID projectId = createProject(owner, org, "幂等项目");
    UUID first = worklog(owner, org, projectId, "2026-01-06", 120, "same-key");
    UUID second = worklog(owner, org, projectId, "2026-01-06", 120, "same-key");
    assertThat(second).isEqualTo(first);
    assertThat(jdbc.queryForObject("select count(*) from worklog where idempotency_key = 'same-key'", Integer.class))
        .isEqualTo(1);
  }

  @Test
  void dailyLimitRequiresOverflowReason() throws Exception {
    Account owner = register("limit");
    Org org = createOrg(owner, "上限组织");
    UUID projectId = createProject(owner, org, "上限项目");
    worklog(owner, org, projectId, "2026-01-07", 600, null);

    var denied = raw(post("/api/worklogs?organizationId=" + org.id()), owner.token(), Map.of(
        "projectId", projectId.toString(), "workDate", "2026-01-07", "minutes", 60, "description", "超限"
    ));
    assertThat(denied.getResponse().getStatus()).isEqualTo(400);

    var allowed = raw(post("/api/worklogs?organizationId=" + org.id()), owner.token(), Map.of(
        "projectId", projectId.toString(), "workDate", "2026-01-07", "minutes", 60,
        "description", "上线值守", "overflowReason", "生产发布值守"
    ));
    assertThat(allowed.getResponse().getStatus()).isEqualTo(200);
  }

  @Test
  void memberCannotLogFutureOrApprove() throws Exception {
    Account owner = register("boss");
    Org org = createOrg(owner, "审批组织");
    UUID projectId = createProject(owner, org, "审批项目");
    Account member = register("staff");
    invite(owner, org, member, "member");

    var future = raw(post("/api/worklogs?organizationId=" + org.id()), member.token(), Map.of(
        "projectId", projectId.toString(), "workDate", "2099-01-05", "minutes", 60, "description", "未来工时"
    ));
    assertThat(future.getResponse().getStatus()).isEqualTo(403);

    UUID logId = worklog(owner, org, projectId, "2026-01-08", 60, null);
    postJson("/api/worklogs/submit?organizationId=" + org.id(), owner.token(), Map.of("ids", List.of(logId.toString())));
    var approve = raw(post("/api/worklogs/" + logId + "/approve?organizationId=" + org.id()), member.token(),
        Map.of("decision", "approve"));
    assertThat(approve.getResponse().getStatus()).isEqualTo(403);
  }

  @Test
  void repeatedApprovalIsIdempotent() throws Exception {
    Account owner = register("twice");
    Org org = createOrg(owner, "重复组织");
    UUID projectId = createProject(owner, org, "重复项目");
    UUID logId = worklog(owner, org, projectId, "2026-01-09", 120, null);
    postJson("/api/worklogs/submit?organizationId=" + org.id(), owner.token(), Map.of("ids", List.of(logId.toString())));
    postJson("/api/worklogs/" + logId + "/approve?organizationId=" + org.id(), owner.token(),
        Map.of("decision", "approve"));
    var again = postJson("/api/worklogs/" + logId + "/approve?organizationId=" + org.id(), owner.token(),
        Map.of("decision", "approve"));
    assertThat(again.path("status").asText()).isEqualTo("approved");
    assertThat(jdbc.queryForObject("select count(*) from worklog_approval where worklog_id = ?", Integer.class, logId))
        .isEqualTo(1);
  }

  @Test
  void capacityDetectsOverload() throws Exception {
    Account owner = register("cap");
    Org org = createOrg(owner, "容量组织");
    UUID projectId = createProject(owner, org, "容量项目");
    postJson("/api/allocations?organizationId=" + org.id(), owner.token(), Map.of(
        "userId", owner.userId().toString(), "projectId", projectId.toString(),
        "startDate", "2026-01-05", "endDate", "2026-01-09", "plannedMinutes", 3000
    ));
    var capacity = getJson("/api/capacity?organizationId=" + org.id()
        + "&from=2026-01-05&to=2026-01-09", owner.token());
    assertThat(capacity.path("overloadedCount").asInt()).isEqualTo(1);
    var member = capacity.path("members").get(0);
    assertThat(member.path("capacityMinutes").asLong()).isEqualTo(2400);
    assertThat(member.path("overloaded").asBoolean()).isTrue();
  }

  @Test
  void tenantIsolationForWorklogs() throws Exception {
    Account owner = register("iso");
    Org org = createOrg(owner, "隔离组织 A");
    UUID projectId = createProject(owner, org, "隔离项目");
    UUID logId = worklog(owner, org, projectId, "2026-01-12", 60, null);

    Account outsider = register("iso2");
    createOrg(outsider, "隔离组织 B");
    var denied = raw(get("/api/projects/" + projectId + "/cost?organizationId=" + org.id()), outsider.token(), null);
    assertThat(denied.getResponse().getStatus()).isIn(403, 404);
    var hidden = raw(post("/api/worklogs/" + logId + "/approve?organizationId=" + org.id()), outsider.token(),
        Map.of("decision", "approve"));
    assertThat(hidden.getResponse().getStatus()).isIn(403, 404);
  }
}
