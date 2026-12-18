package com.nexum.workos.servicedesk;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.nexum.workos.support.ApiTestBase;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * 服务台域集成测试：真实 PostgreSQL + 完整鉴权链路。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
class ServiceDeskTest extends ApiTestBase {

  private UUID customer(Account owner, Org org, String name) throws Exception {
    return UUID.fromString(postJson("/api/customers?organizationId=" + org.id(), owner.token(), Map.of(
        "name", name, "code", unique("C").toUpperCase(), "industry", "SaaS",
        "healthScore", 88, "ownerId", owner.userId().toString()
    )).path("id").asText());
  }

  private UUID slaPolicy(Account owner, Org org, String priority, int responseMinutes, int resolveMinutes)
      throws Exception {
    return UUID.fromString(postJson("/api/sla-policies?organizationId=" + org.id(), owner.token(), Map.of(
        "name", priority + " 策略", "priority", priority,
        "responseMinutes", responseMinutes, "resolveMinutes", resolveMinutes,
        "calendar", Map.of("workdays", List.of(1, 2, 3, 4, 5, 6, 7), "start", "00:00", "end", "23:59",
            "timezone", "UTC")
    )).path("id").asText());
  }

  private UUID ticket(Account owner, Org org, UUID customerId, UUID contactId, String priority) throws Exception {
    Map<String, Object> body = new HashMap<>();
    body.put("title", "客户无法登录门户");
    body.put("description", "输入正确密码后一直停留在登录页");
    body.put("priority", priority);
    body.put("source", "portal");
    if (customerId != null) body.put("customerId", customerId.toString());
    if (contactId != null) body.put("contactId", contactId.toString());
    return UUID.fromString(postJson("/api/tickets?organizationId=" + org.id(), owner.token(), body)
        .path("id").asText());
  }

  private JsonNode status(Account owner, Org org, UUID ticketId, String target) throws Exception {
    return postJson("/api/tickets/" + ticketId + "/status?organizationId=" + org.id(), owner.token(),
        Map.of("status", target, "comment", "流转到 " + target));
  }

  @Test
  void fullServiceDeskFlowWithSlaAndSatisfaction() throws Exception {
    Account owner = register("sd");
    Org org = createOrg(owner, "服务台组织");
    UUID customerId = customer(owner, org, "星云科技");
    UUID contactId = UUID.fromString(postJson("/api/customers/" + customerId + "/contacts?organizationId=" + org.id(),
        owner.token(), Map.of("name", "张明", "email", "zhang@nebula.dev", "phone", "13800000000",
            "title", "技术负责人", "primary", true, "portalEnabled", true)).path("id").asText());
    UUID policyId = slaPolicy(owner, org, "high", 60, 480);
    UUID contractId = UUID.fromString(postJson("/api/contracts?organizationId=" + org.id(), owner.token(), Map.of(
        "customerId", customerId.toString(), "contractNo", unique("HT").toUpperCase(), "level", "premium",
        "startDate", "2026-01-01", "endDate", "2026-12-31", "responseMinutes", 60, "resolveMinutes", 480
    )).path("id").asText());

    var contacts = getJson("/api/customers/" + customerId + "/contacts?organizationId=" + org.id(), owner.token());
    assertThat(contacts).hasSize(1);
    assertThat(getJson("/api/customers/" + customerId + "?organizationId=" + org.id(), owner.token())
        .path("contracts")).hasSize(1);
    assertThat(getJson("/api/contracts?organizationId=" + org.id() + "&customerId=" + customerId, owner.token()))
        .hasSize(1);
    assertThat(getJson("/api/sla-policies?organizationId=" + org.id(), owner.token())).hasSize(1);
    assertThat(contractId).isNotNull();
    assertThat(policyId).isNotNull();

    var created = postJson("/api/tickets?organizationId=" + org.id(), owner.token(), Map.of(
        "title", "客户无法登录门户", "description", "登录页报错 502", "customerId", customerId.toString(),
        "contactId", contactId.toString(), "priority", "high", "source", "portal"));
    UUID ticketId = UUID.fromString(created.path("id").asText());
    assertThat(created.path("number").asText()).startsWith("TK-");
    assertThat(created.path("status").asText()).isEqualTo("new");
    assertThat(created.path("slaPolicyId").asText()).isEqualTo(policyId.toString());
    assertThat(created.path("slaEvents")).hasSize(2);
    assertThat(created.path("slaEvents").get(0).path("dueAt").isNull()).isFalse();

    var assigned = postJson("/api/tickets/" + ticketId + "/assign?organizationId=" + org.id(), owner.token(),
        Map.of("assigneeId", owner.userId().toString(), "comment", "分派给一线"));
    assertThat(assigned.path("status").asText()).isEqualTo("assigned");
    assertThat(assigned.path("assigneeId").asText()).isEqualTo(owner.userId().toString());

    var inProgress = status(owner, org, ticketId, "in_progress");
    assertThat(inProgress.path("status").asText()).isEqualTo("in_progress");
    assertThat(inProgress.has("firstResponseAt")).isTrue();

    var waiting = status(owner, org, ticketId, "waiting_customer");
    assertThat(waiting.path("status").asText()).isEqualTo("waiting_customer");
    assertThat(waiting.has("pausedAt")).isTrue();

    var resumed = status(owner, org, ticketId, "in_progress");
    assertThat(resumed.path("status").asText()).isEqualTo("in_progress");
    assertThat(resumed.has("pausedAt")).isFalse();
    assertThat(resumed.path("pausedSeconds").asInt()).isGreaterThanOrEqualTo(0);

    var resolved = status(owner, org, ticketId, "resolved");
    assertThat(resolved.path("status").asText()).isEqualTo("resolved");
    assertThat(resolved.has("resolvedAt")).isTrue();

    var closed = postJson("/api/tickets/" + ticketId + "/close?organizationId=" + org.id(), owner.token(),
        Map.of("satisfactionScore", 5, "satisfactionComment", "响应很快"));
    assertThat(closed.path("status").asText()).isEqualTo("closed");
    assertThat(closed.has("closedAt")).isTrue();
    assertThat(closed.path("satisfactionScore").asInt()).isEqualTo(5);
    assertThat(closed.path("satisfactionComment").asText()).isEqualTo("响应很快");

    var timeline = getJson("/api/tickets/" + ticketId + "/timeline?organizationId=" + org.id(), owner.token());
    assertThat(timeline.size()).isGreaterThanOrEqualTo(4);
    assertThat(timeline.findValuesAsText("action")).contains("ticket.close");

    var statistics = getJson("/api/service-desk/statistics?organizationId=" + org.id(), owner.token());
    assertThat(statistics.path("total").asInt()).isEqualTo(1);
    assertThat(statistics.path("closed").asInt()).isEqualTo(1);
    assertThat(statistics.path("byStatus").size()).isEqualTo(1);
    assertThat(statistics.path("customers").asInt()).isEqualTo(1);
    assertThat(statistics.path("activeContracts").asInt()).isEqualTo(1);
    assertThat(statistics.path("sla").path("met").asInt()).isEqualTo(1);

    var listed = getJson("/api/tickets?organizationId=" + org.id() + "&status=closed&priority=high",
        owner.token());
    assertThat(listed.path("total").asInt()).isEqualTo(1);
    assertThat(listed.path("items")).hasSize(1);

    Integer pauseEvents = jdbc.queryForObject(
        "select count(*) from sla_event where ticket_id = ? and kind = 'pause'", Integer.class, ticketId);
    Integer resumeEvents = jdbc.queryForObject(
        "select count(*) from sla_event where ticket_id = ? and kind = 'resume'", Integer.class, ticketId);
    assertThat(pauseEvents).isEqualTo(1);
    assertThat(resumeEvents).isEqualTo(1);
    Integer audits = jdbc.queryForObject(
        "select count(*) from audit_logs where object_type = 'support_ticket' and object_id = ?", Integer.class,
        ticketId.toString());
    assertThat(audits).isGreaterThanOrEqualTo(6);
  }

  @Test
  void illegalTransitionReturnsConflict() throws Exception {
    Account owner = register("illegal");
    Org org = createOrg(owner, "状态组织");
    slaPolicy(owner, org, "medium", 60, 480);
    UUID ticketId = ticket(owner, org, null, null, "medium");

    var skip = raw(post("/api/tickets/" + ticketId + "/status?organizationId=" + org.id()), owner.token(),
        Map.of("status", "resolved"));
    assertThat(skip.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(skip).path("error").path("code").asText()).isEqualTo("INVALID_STATE_TRANSITION");

    var closeEarly = raw(post("/api/tickets/" + ticketId + "/close?organizationId=" + org.id()), owner.token(),
        Map.of("satisfactionScore", 5));
    assertThat(closeEarly.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(closeEarly).path("error").path("code").asText()).isEqualTo("INVALID_STATE_TRANSITION");

    var unknown = raw(post("/api/tickets/" + ticketId + "/status?organizationId=" + org.id()), owner.token(),
        Map.of("status", "not_a_status"));
    assertThat(unknown.getResponse().getStatus()).isEqualTo(400);

    Integer events = jdbc.queryForObject("select count(*) from sla_event where ticket_id = ?", Integer.class,
        ticketId);
    assertThat(events).isEqualTo(2);
    assertThat(jdbc.queryForObject("select status from support_ticket where id = ?", String.class, ticketId))
        .isEqualTo("new");
  }

  @Test
  void crossOrganizationTicketAccessIsNotFound() throws Exception {
    Account owner = register("iso");
    Org org = createOrg(owner, "隔离组织");
    slaPolicy(owner, org, "urgent", 30, 240);
    UUID ticketId = ticket(owner, org, customer(owner, org, "隔离客户"), null, "urgent");

    Account outsider = register("outsider");
    Org otherOrg = createOrg(outsider, "另一个组织");

    var detail = raw(get("/api/tickets/" + ticketId + "?organizationId=" + otherOrg.id()), outsider.token(), null);
    assertThat(detail.getResponse().getStatus()).isEqualTo(404);
    assertThat(json(detail).path("error").path("code").asText()).isEqualTo("NOT_FOUND");

    var timeline = raw(get("/api/tickets/" + ticketId + "/timeline?organizationId=" + otherOrg.id()),
        outsider.token(), null);
    assertThat(timeline.getResponse().getStatus()).isEqualTo(404);

    var deniedPatch = raw(patch("/api/tickets/" + ticketId + "?organizationId=" + otherOrg.id()),
        outsider.token(), Map.of("title", "越权修改"));
    assertThat(deniedPatch.getResponse().getStatus()).isEqualTo(404);

    assertThat(getJson("/api/tickets?organizationId=" + otherOrg.id(), outsider.token()).path("items")).isEmpty();
    assertThat(getJson("/api/tickets?organizationId=" + org.id(), owner.token()).path("total").asInt())
        .isEqualTo(1);
  }

  @Test
  void repeatedStatusSubmissionKeepsSlaEventsUnique() throws Exception {
    Account owner = register("dup");
    Org org = createOrg(owner, "幂等组织");
    slaPolicy(owner, org, "low", 120, 960);
    UUID ticketId = ticket(owner, org, customer(owner, org, "幂等客户"), null, "low");
    postJson("/api/tickets/" + ticketId + "/assign?organizationId=" + org.id(), owner.token(),
        Map.of("assigneeId", owner.userId().toString()));
    status(owner, org, ticketId, "in_progress");
    status(owner, org, ticketId, "waiting_customer");

    Integer before = jdbc.queryForObject("select count(*) from sla_event where ticket_id = ?", Integer.class,
        ticketId);
    var again = status(owner, org, ticketId, "waiting_customer");
    assertThat(again.path("status").asText()).isEqualTo("waiting_customer");
    Integer after = jdbc.queryForObject("select count(*) from sla_event where ticket_id = ?", Integer.class,
        ticketId);
    assertThat(after).isEqualTo(before);

    Integer pauseEvents = jdbc.queryForObject(
        "select count(*) from sla_event where ticket_id = ? and kind = 'pause'", Integer.class, ticketId);
    assertThat(pauseEvents).isEqualTo(1);

    Integer responseEvents = jdbc.queryForObject(
        "select count(*) from sla_event where ticket_id = ? and kind = 'response'", Integer.class, ticketId);
    assertThat(responseEvents).isEqualTo(1);
    assertThat(again.path("slaEvents").size()).isEqualTo(before);
  }
}
