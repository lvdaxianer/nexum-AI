package com.nexum.workos.riskcompliance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.nexum.workos.support.ApiTestBase;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * 风险合规域集成测试：真实 PostgreSQL + 完整鉴权链路，不 mock 任何服务。
 *
 * <p>覆盖：等级后端计算、状态机、控制项、证据 sha256 校验与锁定、跨租户隔离、
 * 访问复核 revoke 的真实回收语义。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
class RiskComplianceTest extends ApiTestBase {
  private static final String SHA256_A = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  private static final String SHA256_B = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

  private UUID createRisk(Account actor, Org org, Map<String, Object> body) throws Exception {
    return UUID.fromString(postJson("/api/risks?organizationId=" + org.id(), actor.token(), body)
        .path("id").asText());
  }

  private Map<String, Object> riskBody(String code, String title) {
    Map<String, Object> body = new HashMap<>();
    body.put("code", code);
    body.put("title", title);
    body.put("category", "compliance");
    body.put("probability", 5);
    body.put("impact", 4);
    body.put("dueDate", "2020-01-01");
    return body;
  }

  @Test
  void riskLifecycleComputesLevelsAndLocksEvidence() throws Exception {
    Account owner = register("riskflow");
    Org org = createOrg(owner, "风险治理组织");

    Map<String, Object> body = riskBody("R-001", "客户数据跨境未评估");
    body.put("ownerId", owner.userId().toString());
    var created = postJson("/api/risks?organizationId=" + org.id(), owner.token(), body);
    UUID riskId = UUID.fromString(created.path("id").asText());
    assertThat(created.path("status").asText()).isEqualTo("identified");
    assertThat(created.path("probability").asInt()).isEqualTo(5);
    assertThat(created.path("impact").asInt()).isEqualTo(4);
    assertThat(created.path("inherentScore").asInt()).isEqualTo(20);
    assertThat(created.path("inherentLevel").asText()).isEqualTo("critical");
    assertThat(created.path("residualLevel").asText()).isEqualTo("critical");
    assertThat(created.path("overdue").asBoolean()).isTrue();

    // 概率/影响变化后等级重算；剩余等级只在剩余因子变化时变化
    var lowered = patchJson("/api/risks/" + riskId + "?organizationId=" + org.id(), owner.token(),
        Map.of("probability", 2, "impact", 2));
    assertThat(lowered.path("inherentScore").asInt()).isEqualTo(4);
    assertThat(lowered.path("inherentLevel").asText()).isEqualTo("medium");
    assertThat(lowered.path("residualLevel").asText()).isEqualTo("critical");

    // 前端直接塞等级字段必须被忽略，等级只能由概率 × 影响推导
    var ignoredLevel = patchJson("/api/risks/" + riskId + "?organizationId=" + org.id(), owner.token(),
        Map.of("probability", 2, "impact", 2, "inherentLevel", "critical", "residualLevel", "low"));
    assertThat(ignoredLevel.path("inherentLevel").asText()).isEqualTo("medium");
    assertThat(ignoredLevel.path("residualLevel").asText()).isEqualTo("critical");

    var residualLowered = patchJson("/api/risks/" + riskId + "?organizationId=" + org.id(), owner.token(),
        Map.of("residualProbability", 1, "residualImpact", 2, "residualLevel", "critical"));
    assertThat(residualLowered.path("residualScore").asInt()).isEqualTo(2);
    assertThat(residualLowered.path("residualLevel").asText()).isEqualTo("low");

    // 非法状态流转：identified 不能直接 closed
    var illegal = raw(post("/api/risks/" + riskId + "/status?organizationId=" + org.id()), owner.token(),
        Map.of("status", "closed", "comment", "直接关闭"));
    assertThat(illegal.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(illegal).path("error").path("code").asText()).isEqualTo("INVALID_STATE_TRANSITION");

    for (String status : List.of("assessing", "treating", "mitigated", "closed")) {
      var moved = postJson("/api/risks/" + riskId + "/status?organizationId=" + org.id(), owner.token(),
          Map.of("status", status, "comment", "推进到 " + status));
      assertThat(moved.path("status").asText()).isEqualTo(status);
    }
    var detail = getJson("/api/risks/" + riskId + "?organizationId=" + org.id(), owner.token());
    assertThat(detail.path("statusHistory")).hasSize(5);
    assertThat(jdbc.queryForObject(
        "select count(*) from risk_status_history where risk_id = ? and to_status = 'closed'", Integer.class,
        riskId)).isEqualTo(1);
    // closed 已闭环，不允许再流转到 expired
    var reopen = raw(post("/api/risks/" + riskId + "/status?organizationId=" + org.id()), owner.token(),
        Map.of("status", "expired"));
    assertThat(reopen.getResponse().getStatus()).isEqualTo(409);

    // 控制项
    var control = postJson("/api/risks/" + riskId + "/controls?organizationId=" + org.id(), owner.token(),
        Map.of("code", "C-001", "title", "跨境数据评审", "objective", "每季度评审跨境数据清单",
            "frequency", "quarterly", "ownerId", owner.userId().toString(),
            "reviewerId", owner.userId().toString(), "effectiveFrom", "2026-01-01"));
    UUID controlId = UUID.fromString(control.path("id").asText());
    assertThat(control.path("status").asText()).isEqualTo("planned");
    var activated = patchJson("/api/controls/" + controlId + "?organizationId=" + org.id(), owner.token(),
        Map.of("status", "active", "frequency", "monthly"));
    assertThat(activated.path("status").asText()).isEqualTo("active");
    assertThat(activated.path("frequency").asText()).isEqualTo("monthly");
    assertThat(getJson("/api/risks/" + riskId + "/controls?organizationId=" + org.id(), owner.token()))
        .hasSize(1);

    // 证据：sha256 合法 → 登记 → 锁定 → 锁定后变更被拒
    var evidence = postJson("/api/controls/" + controlId + "/evidence?organizationId=" + org.id(), owner.token(),
        Map.of("title", "2026Q1 跨境数据评审记录", "source", "compliance", "fileRef", "s3://evidence/2026q1.pdf",
            "sha256", SHA256_A, "collectedAt", "2026-01-05T10:00:00Z", "retentionUntil", "2031-01-05"));
    UUID evidenceId = UUID.fromString(evidence.path("id").asText());
    assertThat(evidence.path("sha256").asText()).isEqualTo(SHA256_A);
    assertThat(evidence.path("locked").asBoolean()).isFalse();
    assertThat(evidence.path("mutable").asBoolean()).isTrue();

    var locked = postJson("/api/evidence/" + evidenceId + "/lock?organizationId=" + org.id(), owner.token(), null);
    assertThat(locked.path("locked").asBoolean()).isTrue();
    assertThat(locked.path("mutable").asBoolean()).isFalse();
    assertThat(locked.path("lockedAt").isNull()).isFalse();

    var deniedPatch = raw(patch("/api/evidence/" + evidenceId + "?organizationId=" + org.id()), owner.token(),
        Map.of("title", "锁定后篡改标题"));
    assertThat(deniedPatch.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(deniedPatch).path("error").path("code").asText()).isEqualTo("CONFLICT");
    assertThat(json(deniedPatch).path("error").path("message").asText()).contains("锁定");

    var deniedDelete = raw(delete("/api/evidence/" + evidenceId + "?organizationId=" + org.id()), owner.token(),
        null);
    assertThat(deniedDelete.getResponse().getStatus()).isEqualTo(409);

    // 锁定写审计、证据仍在
    assertThat(jdbc.queryForObject(
        "select count(*) from audit_logs where action = 'evidence.lock' and object_id = ?", Integer.class,
        evidenceId.toString())).isEqualTo(1);
    assertThat(getJson("/api/controls/" + controlId + "/evidence?organizationId=" + org.id(), owner.token()))
        .hasSize(1);

    // 统计口径
    var statistics = getJson("/api/compliance/statistics?organizationId=" + org.id(), owner.token());
    assertThat(statistics.path("risks").path("total").asLong()).isEqualTo(1);
    assertThat(statistics.path("risks").path("byLevel").path("medium").asLong()).isEqualTo(1);
    assertThat(statistics.path("risks").path("byStatus").path("closed").asLong()).isEqualTo(1);
    assertThat(statistics.path("risks").path("overdue").asLong()).isZero();
    assertThat(statistics.path("controls").path("active").asLong()).isEqualTo(1);
    assertThat(statistics.path("controls").path("coverageRate").asDouble()).isEqualTo(1.0d);
    assertThat(statistics.path("evidence").path("total").asLong()).isEqualTo(1);
    assertThat(statistics.path("evidence").path("locked").asLong()).isEqualTo(1);
  }

  @Test
  void invalidSha256IsRejectedWithValidationFailed() throws Exception {
    Account owner = register("risksha");
    Org org = createOrg(owner, "证据校验组织");
    UUID riskId = createRisk(owner, org, riskBody("R-SHA", "供应链合规风险"));
    UUID controlId = UUID.fromString(postJson("/api/risks/" + riskId + "/controls?organizationId=" + org.id(),
        owner.token(), Map.of("code", "C-SHA", "objective", "供应商审查")).path("id").asText());

    var tooShort = raw(post("/api/controls/" + controlId + "/evidence?organizationId=" + org.id()), owner.token(),
        Map.of("title", "非法摘要", "sha256", "abc123"));
    assertThat(tooShort.getResponse().getStatus()).isEqualTo(400);
    assertThat(json(tooShort).path("error").path("code").asText()).isEqualTo("VALIDATION_FAILED");

    var notHex = raw(post("/api/controls/" + controlId + "/evidence?organizationId=" + org.id()), owner.token(),
        Map.of("title", "非法摘要", "sha256", "z".repeat(64)));
    assertThat(notHex.getResponse().getStatus()).isEqualTo(400);
    assertThat(json(notHex).path("error").path("code").asText()).isEqualTo("VALIDATION_FAILED");
    assertThat(jdbc.queryForObject("select count(*) from compliance_evidence where control_id = ?",
        Integer.class, controlId)).isZero();

    // 合法摘要登记成功，重复摘要按唯一约束拒绝
    postJson("/api/controls/" + controlId + "/evidence?organizationId=" + org.id(), owner.token(),
        Map.of("title", "供应商审查记录", "sha256", SHA256_B.toUpperCase()));
    var duplicated = raw(post("/api/controls/" + controlId + "/evidence?organizationId=" + org.id()), owner.token(),
        Map.of("title", "重复文件", "sha256", SHA256_B));
    assertThat(duplicated.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(duplicated).path("error").path("code").asText()).isEqualTo("DUPLICATE");
  }

  @Test
  void crossOrganizationRiskAccessReturnsNotFound() throws Exception {
    Account owner = register("risktenant");
    Org org = createOrg(owner, "风险租户 A");
    UUID riskId = createRisk(owner, org, riskBody("R-TENANT", "跨租户风险"));

    Account outsider = register("riskoutsider");
    Org otherOrg = createOrg(outsider, "风险租户 B");

    // 用自己的组织上下文读取别人的风险 → 404（不泄露存在性）
    var foreign = raw(get("/api/risks/" + riskId + "?organizationId=" + otherOrg.id()), outsider.token(), null);
    assertThat(foreign.getResponse().getStatus()).isEqualTo(404);
    assertThat(json(foreign).path("error").path("code").asText()).isEqualTo("NOT_FOUND");

    var foreignControls = raw(get("/api/risks/" + riskId + "/controls?organizationId=" + otherOrg.id()),
        outsider.token(), null);
    assertThat(foreignControls.getResponse().getStatus()).isEqualTo(404);

    var foreignPatch = raw(patch("/api/risks/" + riskId + "?organizationId=" + otherOrg.id()), outsider.token(),
        Map.of("title", "越权修改"));
    assertThat(foreignPatch.getResponse().getStatus()).isEqualTo(404);

    // 用不属于自己的组织 ID 直接访问 → 403（组织边界先行）
    var forbidden = raw(get("/api/risks/" + riskId + "?organizationId=" + org.id()), outsider.token(), null);
    assertThat(forbidden.getResponse().getStatus()).isEqualTo(403);

    // 各自的列表互不可见
    assertThat(getJson("/api/risks?organizationId=" + otherOrg.id(), outsider.token()).path("items")).isEmpty();
    assertThat(getJson("/api/risks?organizationId=" + org.id(), owner.token()).path("items")).hasSize(1);
  }

  @Test
  void revokeIsRealOrExplicitlyRequiresManualRevoke() throws Exception {
    Account owner = register("riskaccess");
    Org org = createOrg(owner, "访问复核组织");
    Account member = register("riskaccess_m");
    invite(owner, org, member, "member");

    UUID reviewId = UUID.fromString(postJson("/api/access-reviews?organizationId=" + org.id(), owner.token(),
        Map.of("name", "2026 H1 权限复核", "scope", "organization", "dueDate", "2026-06-30",
            "reviewerId", owner.userId().toString())).path("id").asText());

    // 1) risk.view 来自内置 member 角色：内置角色不能局部裁剪 → requiresManualRevoke = true
    var builtinItem = postJson("/api/access-reviews/" + reviewId + "/items?organizationId=" + org.id(),
        owner.token(), Map.of("subjectUserId", member.userId().toString(), "permissionCode", "risk.view"));
    UUID builtinItemId = UUID.fromString(builtinItem.path("id").asText());
    assertThat(builtinItem.path("grantSource").asText()).isEqualTo("builtin_role");
    assertThat(builtinItem.path("decision").asText()).isEqualTo("pending");

    var builtinRevoke = postJson("/api/access-review-items/" + builtinItemId
        + "/decide?organizationId=" + org.id(), owner.token(),
        Map.of("decision", "revoke", "reason", "岗位调整，回收风险查看权"));
    assertThat(builtinRevoke.path("decision").asText()).isEqualTo("revoke");
    assertThat(builtinRevoke.path("revoked").asBoolean()).isFalse();
    assertThat(builtinRevoke.path("requiresManualRevoke").asBoolean()).isTrue();
    assertThat(builtinRevoke.path("revokeStatus").asText()).isEqualTo("manual_required");
    assertThat(builtinRevoke.path("manualRevokeReasons").get(0).path("source").asText()).isEqualTo("builtin_role");
    // 没有伪称已回收：成员仍然能读取风险
    assertThat(getJson("/api/risks?organizationId=" + org.id(), member.token()).path("items")).isEmpty();
    assertThat(jdbc.queryForObject(
        "select count(*) from audit_logs where action = 'access_review.revoke_intent' and object_id = ?",
        Integer.class, builtinItemId.toString())).isEqualTo(1);

    // 唯一的复核项已决定 → 批次自动收口，且收口后不再接受新条目（审计不可变）
    assertThat(jdbc.queryForObject("select status from access_review where id = ?", String.class, reviewId))
        .isEqualTo("completed");
    var builtinReview = getJson("/api/access-reviews/" + reviewId + "?organizationId=" + org.id(), owner.token());
    assertThat(builtinReview.path("items")).hasSize(1);
    var lateItem = raw(post("/api/access-reviews/" + reviewId + "/items?organizationId=" + org.id()),
        owner.token(), Map.of("subjectUserId", member.userId().toString(), "permissionCode", "risk.manage"));
    assertThat(lateItem.getResponse().getStatus()).isEqualTo(409);

    // 2) risk.manage 来自自定义角色（只授予这一项）：必须真实回收
    UUID secondReviewId = UUID.fromString(postJson("/api/access-reviews?organizationId=" + org.id(), owner.token(),
        Map.of("name", "2026 H1 权限复核（第二轮）", "scope", "organization", "dueDate", "2026-06-30",
            "reviewerId", owner.userId().toString())).path("id").asText());
    UUID roleId = UUID.fromString(postJson("/api/roles?organizationId=" + org.id(), owner.token(), Map.of(
        "code", "risk_operator", "name", "风险运营", "permissions",
        List.of(Map.of("code", "risk.manage", "dataScope", "organization")))).path("id").asText());
    postJson("/api/roles/" + roleId + "/members?organizationId=" + org.id(), owner.token(),
        Map.of("userIds", List.of(member.userId().toString())));
    // 授权生效：成员可以登记风险
    postJson("/api/risks?organizationId=" + org.id(), member.token(),
        Map.of("code", "R-MEMBER-1", "title", "成员登记的风险", "probability", 2, "impact", 2));

    var customItem = postJson("/api/access-reviews/" + secondReviewId + "/items?organizationId=" + org.id(),
        owner.token(), Map.of("subjectUserId", member.userId().toString(), "permissionCode", "risk.manage"));
    UUID customItemId = UUID.fromString(customItem.path("id").asText());
    assertThat(customItem.path("grantSource").asText()).isEqualTo("custom_role");

    var customRevoke = postJson("/api/access-review-items/" + customItemId
        + "/decide?organizationId=" + org.id(), owner.token(),
        Map.of("decision", "revoke", "reason", "项目结束，回收风险管理权"));
    assertThat(customRevoke.path("revoked").asBoolean()).isTrue();
    assertThat(customRevoke.path("requiresManualRevoke").asBoolean()).isFalse();
    assertThat(customRevoke.path("revokeStatus").asText()).isEqualTo("revoked");
    assertThat(customRevoke.path("revokedRoleCodes").get(0).asText()).isEqualTo("risk_operator");
    assertThat(customRevoke.path("reviewCompleted").asBoolean()).isTrue();

    // 真实回收证据：user_roles 行被软删除
    assertThat(jdbc.queryForObject("""
        select count(*) from user_roles where role_id = ? and user_id = ? and deleted_at is not null
        """, Integer.class, roleId, member.userId())).isEqualTo(1);
    // 回收后成员立即失去风险管理权限（权限解析走后端实时计算）
    var denied = raw(post("/api/risks?organizationId=" + org.id()), member.token(),
        Map.of("code", "R-MEMBER-2", "title", "回收后再登记"));
    assertThat(denied.getResponse().getStatus()).isEqualTo(403);
    assertThat(json(denied).path("error").path("code").asText()).isEqualTo("FORBIDDEN");
    assertThat(jdbc.queryForObject(
        "select count(*) from audit_logs where action = 'access_review.revoke' and object_id = ?",
        Integer.class, customItemId.toString())).isEqualTo(1);

    // 全部复核项已决定 → 批次自动收口
    assertThat(jdbc.queryForObject("select status from access_review where id = ?", String.class, secondReviewId))
        .isEqualTo("completed");
    var reviewDetail = getJson("/api/access-reviews/" + secondReviewId + "?organizationId=" + org.id(),
        owner.token());
    assertThat(reviewDetail.path("status").asText()).isEqualTo("completed");
    assertThat(reviewDetail.path("items")).hasSize(1);
  }

  @Test
  void listFiltersAndStatisticsFollowRealData() throws Exception {
    Account owner = register("riskstat");
    Org org = createOrg(owner, "风险统计组织");

    Map<String, Object> high = riskBody("R-HIGH", "高等级合规风险");
    high.put("probability", 3);
    high.put("impact", 3);
    high.remove("dueDate");
    createRisk(owner, org, high);

    Map<String, Object> low = new HashMap<>();
    low.put("code", "R-LOW");
    low.put("title", "低等级运营风险");
    low.put("probability", 1);
    low.put("impact", 2);
    createRisk(owner, org, low);

    var highOnly = getJson("/api/risks?organizationId=" + org.id() + "&level=high", owner.token());
    assertThat(highOnly.path("total").asLong()).isEqualTo(1);
    assertThat(highOnly.path("items").get(0).path("code").asText()).isEqualTo("R-HIGH");
    assertThat(highOnly.path("items").get(0).path("inherentLevel").asText()).isEqualTo("high");

    var paged = getJson("/api/risks?organizationId=" + org.id() + "&page=0&size=1", owner.token());
    assertThat(paged.path("items")).hasSize(1);
    assertThat(paged.path("total").asLong()).isEqualTo(2);
    assertThat(paged.path("size").asInt()).isEqualTo(1);

    var statusFiltered = getJson("/api/risks?organizationId=" + org.id() + "&status=assessing", owner.token());
    assertThat(statusFiltered.path("total").asLong()).isZero();

    // 风险编码组织内唯一
    var duplicated = raw(post("/api/risks?organizationId=" + org.id()), owner.token(),
        Map.of("code", "R-HIGH", "title", "重复编码"));
    assertThat(duplicated.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(duplicated).path("error").path("code").asText()).isEqualTo("DUPLICATE");

    var statistics = getJson("/api/compliance/statistics?organizationId=" + org.id(), owner.token());
    assertThat(statistics.path("risks").path("total").asLong()).isEqualTo(2);
    assertThat(statistics.path("risks").path("byLevel").path("high").asLong()).isEqualTo(1);
    assertThat(statistics.path("risks").path("byLevel").path("low").asLong()).isEqualTo(1);
    assertThat(statistics.path("risks").path("byStatus").path("identified").asLong()).isEqualTo(2);
    assertThat(statistics.path("controls").path("total").asLong()).isZero();
    assertThat(statistics.path("controls").path("coverageRate").asDouble()).isZero();
    assertThat(statistics.path("evidence").path("total").asLong()).isZero();
    assertThat(statistics.path("accessReviews").path("pendingItems").asLong()).isZero();
  }
}
