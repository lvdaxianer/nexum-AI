package com.nexum.workos.okr;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.nexum.workos.support.ApiTestBase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * OKR 域集成测试：真实 PostgreSQL + 完整鉴权链路。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
class OkrDomainTest extends ApiTestBase {

  private UUID cycle(Account owner, Org org, String name) throws Exception {
    return UUID.fromString(postJson("/api/okr-cycles?organizationId=" + org.id(), owner.token(), Map.of(
        "name", name, "periodType", "quarter", "startDate", "2026-01-01", "endDate", "2026-03-31"
    )).path("id").asText());
  }

  private UUID goal(Account owner, Org org, UUID cycleId, String title) throws Exception {
    return UUID.fromString(postJson("/api/goals?organizationId=" + org.id(), owner.token(), Map.of(
        "cycleId", cycleId.toString(), "title", title, "level", "team", "ownerId", owner.userId().toString()
    )).path("id").asText());
  }

  @Test
  void goalTreeAndKeyResultProgressAreReal() throws Exception {
    Account owner = register("okr");
    Org org = createOrg(owner, "OKR 组织");
    UUID cycleId = cycle(owner, org, "2026 Q1");
    UUID parent = goal(owner, org, cycleId, "提升交付效率");
    UUID child = UUID.fromString(postJson("/api/goals?organizationId=" + org.id(), owner.token(), Map.of(
        "cycleId", cycleId.toString(), "parentGoalId", parent.toString(), "title", "缩短发布周期",
        "level", "team", "ownerId", owner.userId().toString()
    )).path("id").asText());

    var tree = getJson("/api/goals/tree?organizationId=" + org.id() + "&cycleId=" + cycleId, owner.token());
    assertThat(tree).hasSize(1);
    assertThat(tree.get(0).path("children")).hasSize(1);
    assertThat(tree.get(0).path("children").get(0).path("id").asText()).isEqualTo(child.toString());

    var kr = postJson("/api/goals/" + parent + "/key-results?organizationId=" + org.id(), owner.token(), Map.of(
        "title", "发布周期缩短到 3 天", "metricType", "numeric", "startValue", 10, "targetValue", 3,
        "currentValue", 10, "unit", "天", "weight", 2
    ));
    UUID krId = UUID.fromString(kr.path("id").asText());

    var updated = patchJson("/api/key-results/" + krId + "/progress?organizationId=" + org.id(), owner.token(),
        Map.of("currentValue", 6, "note", "流水线优化"));
    assertThat(updated.path("previousValue").asDouble()).isEqualTo(10.0);
    assertThat(updated.path("currentValue").asDouble()).isEqualTo(6.0);
    assertThat(updated.path("updates")).hasSize(1);

    var detail = getJson("/api/goals/" + parent + "?organizationId=" + org.id(), owner.token());
    assertThat(detail.path("progress").asDouble()).isGreaterThan(0);
    assertThat(detail.path("keyResults")).hasSize(1);

    var history = jdbc.queryForObject("select count(*) from key_result_update where key_result_id = ?",
        Integer.class, krId);
    assertThat(history).isEqualTo(1);
  }

  @Test
  void lockedCycleBlocksEditsUnlessCorrection() throws Exception {
    Account owner = register("lock");
    Org org = createOrg(owner, "锁定组织");
    UUID cycleId = cycle(owner, org, "2026 Q2");
    UUID goalId = goal(owner, org, cycleId, "锁定目标");

    postJson("/api/okr-cycles/" + cycleId + "/status?organizationId=" + org.id(), owner.token(),
        Map.of("status", "open"));
    postJson("/api/okr-cycles/" + cycleId + "/status?organizationId=" + org.id(), owner.token(),
        Map.of("status", "locked"));

    var denied = raw(patch("/api/goals/" + goalId + "?organizationId=" + org.id()), owner.token(),
        Map.of("title", "被锁定修改"));
    assertThat(denied.getResponse().getStatus()).isEqualTo(409);
    assertThat(mapper.readTree(utf8Body(denied)).path("error").path("message").asText()).contains("锁定");

    var correctedResult = raw(patch("/api/goals/" + goalId + "?organizationId=" + org.id()), owner.token(),
        Map.of("title", "更正后的目标", "correction", true));
    assertThat(correctedResult.getResponse().getStatus()).isEqualTo(200);
    var corrected = mapper.readTree(utf8Body(correctedResult)).path("data");
    assertThat(corrected.path("title").asText()).isEqualTo("更正后的目标");
    Integer audits = jdbc.queryForObject(
        "select count(*) from audit_logs where action = 'goal.correction' and object_id = ?", Integer.class,
        goalId.toString());
    assertThat(audits).isEqualTo(1);
  }

  @Test
  void circularParentIsRejected() throws Exception {
    Account owner = register("cycle");
    Org org = createOrg(owner, "循环组织");
    UUID cycleId = cycle(owner, org, "2026 Q3");
    UUID a = goal(owner, org, cycleId, "目标 A");
    UUID b = UUID.fromString(postJson("/api/goals?organizationId=" + org.id(), owner.token(), Map.of(
        "cycleId", cycleId.toString(), "parentGoalId", a.toString(), "title", "目标 B", "level", "team"
    )).path("id").asText());

    var cyclic = raw(patch("/api/goals/" + a + "?organizationId=" + org.id()), owner.token(),
        Map.of("parentGoalId", b.toString()));
    assertThat(cyclic.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(cyclic).path("error").path("code").asText()).isEqualTo("CIRCULAR_REFERENCE");

    var self = raw(patch("/api/goals/" + a + "?organizationId=" + org.id()), owner.token(),
        Map.of("parentGoalId", a.toString()));
    assertThat(self.getResponse().getStatus()).isEqualTo(409);
  }

  @Test
  void tenantIsolationAndForbiddenForOutsider() throws Exception {
    Account owner = register("tenant");
    Org org = createOrg(owner, "租户组织");
    UUID cycleId = cycle(owner, org, "2026 Q4");
    UUID goalId = goal(owner, org, cycleId, "隔离目标");

    Account outsider = register("outsider");
    var forbidden = raw(get("/api/goals/" + goalId + "?organizationId=" + org.id()), outsider.token(), null);
    assertThat(forbidden.getResponse().getStatus()).isIn(403, 404);

    var otherOrg = createOrg(outsider, "另一个组织");
    var ownList = getJson("/api/goals?organizationId=" + otherOrg.id(), outsider.token());
    assertThat(ownList.path("items")).isEmpty();
  }

  @Test
  void scoreAndReviewFollowCycleState() throws Exception {
    Account owner = register("score");
    Org org = createOrg(owner, "评分组织");
    UUID cycleId = cycle(owner, org, "2027 Q1");
    UUID goalId = goal(owner, org, cycleId, "评分目标");

    var early = raw(post("/api/goals/" + goalId + "/score?organizationId=" + org.id()), owner.token(),
        Map.of("score", 80, "comment", "提前评分"));
    assertThat(early.getResponse().getStatus()).isEqualTo(409);

    for (String status : List.of("open", "locked", "scoring", "review")) {
      postJson("/api/okr-cycles/" + cycleId + "/status?organizationId=" + org.id(), owner.token(),
          Map.of("status", status));
    }

    var scored = postJson("/api/goals/" + goalId + "/score?organizationId=" + org.id(), owner.token(),
        Map.of("score", 85, "comment", "达成良好"));
    assertThat(scored.path("score").asDouble()).isEqualTo(85.0);

    var reviewResult = raw(post("/api/goals/" + goalId + "/review?organizationId=" + org.id()), owner.token(),
        Map.of("achievement", "达成 85%", "deviation", "发布延迟", "lessons", "提前冻结范围",
            "nextActions", "下季度提前评审"));
    assertThat(reviewResult.getResponse().getStatus()).isEqualTo(200);
    var review = mapper.readTree(utf8Body(reviewResult)).path("data");
    assertThat(review.path("review").path("lessons").asText()).isEqualTo("提前冻结范围");
    assertThat(jdbc.queryForObject("select count(*) from goal_score where goal_id = ?", Integer.class,
        goalId)).isEqualTo(1);
  }
}
