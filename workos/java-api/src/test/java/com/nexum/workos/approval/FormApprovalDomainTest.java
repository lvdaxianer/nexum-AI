package com.nexum.workos.approval;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.nexum.workos.support.ApiTestBase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * 表单与审批域集成测试。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
class FormApprovalDomainTest extends ApiTestBase {

  private record PublishedForm(UUID formId, UUID versionId) {}

  private PublishedForm publishedForm(Account owner, Org org, String name, String category) throws Exception {
    UUID formId = UUID.fromString(postJson("/api/forms?organizationId=" + org.id(), owner.token(), Map.of(
        "name", name, "description", "测试表单", "category", category,
        "approverId", owner.userId().toString()
    )).path("id").asText());
    UUID versionId = UUID.fromString(postJson("/api/forms/" + formId + "/versions?organizationId=" + org.id(),
        owner.token(), Map.of("fields", List.of(
            Map.of("fieldKey", "amount", "label", "金额", "fieldType", "amount", "required", true),
            Map.of("fieldKey", "reason", "label", "原因", "fieldType", "textarea", "required", false)
        ))).path("id").asText());
    postJson("/api/forms/" + formId + "/publish?organizationId=" + org.id(), owner.token(),
        Map.of("versionId", versionId.toString()));
    return new PublishedForm(formId, versionId);
  }

  private UUID request(Account owner, Org org, PublishedForm form, String title, Object amount) throws Exception {
    return UUID.fromString(postJson("/api/requests?organizationId=" + org.id(), owner.token(), Map.of(
        "formId", form.formId().toString(), "title", title, "values", Map.of("amount", amount, "reason", "采购")
    )).path("id").asText());
  }

  @Test
  void formVersionPublishAndApprovalFlow() throws Exception {
    Account owner = register("form");
    Org org = createOrg(owner, "表单组织");
    PublishedForm form = publishedForm(owner, org, "采购申请", "procurement");

    var detail = getJson("/api/forms/" + form.formId() + "?organizationId=" + org.id(), owner.token());
    assertThat(detail.path("status").asText()).isEqualTo("published");
    assertThat(detail.path("fields")).hasSize(2);

    UUID requestId = request(owner, org, form, "采购服务器", 5000);
    var submitted = postJson("/api/requests/" + requestId + "/submit?organizationId=" + org.id(), owner.token(), Map.of());
    assertThat(submitted.path("status").asText()).isEqualTo("in_approval");
    assertThat(submitted.path("nodes")).hasSize(1);

    UUID nodeId = UUID.fromString(submitted.path("nodes").get(0).path("id").asText());
    var approved = postJson("/api/approvals/" + nodeId + "/approve?organizationId=" + org.id(), owner.token(),
        Map.of("comment", "同意"));
    assertThat(approved.path("status").asText()).isEqualTo("approved");
    assertThat(approved.path("actions")).hasSize(2);
  }

  @Test
  void procurementOverThresholdAddsFinanceNode() throws Exception {
    Account owner = register("finance");
    Org org = createOrg(owner, "财务组织");
    PublishedForm form = publishedForm(owner, org, "大额采购", "procurement");
    UUID requestId = request(owner, org, form, "采购机房", 15000);
    var submitted = postJson("/api/requests/" + requestId + "/submit?organizationId=" + org.id(), owner.token(), Map.of());
    assertThat(submitted.path("nodes")).hasSize(2);
    assertThat(submitted.path("nodes").get(1).path("nodeOrder").asInt()).isEqualTo(2);

    UUID first = UUID.fromString(submitted.path("nodes").get(0).path("id").asText());
    var afterFirst = postJson("/api/approvals/" + first + "/approve?organizationId=" + org.id(), owner.token(),
        Map.of("comment", "业务通过"));
    assertThat(afterFirst.path("status").asText()).isEqualTo("in_approval");

    UUID second = UUID.fromString(afterFirst.path("nodes").get(1).path("id").asText());
    var afterSecond = postJson("/api/approvals/" + second + "/approve?organizationId=" + org.id(), owner.token(),
        Map.of("comment", "财务通过"));
    assertThat(afterSecond.path("status").asText()).isEqualTo("approved");
  }

  @Test
  void rejectRequiresCommentAndSkipsRemainingNodes() throws Exception {
    Account owner = register("reject");
    Org org = createOrg(owner, "驳回组织");
    PublishedForm form = publishedForm(owner, org, "采购驳回", "procurement");
    UUID requestId = request(owner, org, form, "采购打印机", 15000);
    var submitted = postJson("/api/requests/" + requestId + "/submit?organizationId=" + org.id(), owner.token(), Map.of());
    UUID first = UUID.fromString(submitted.path("nodes").get(0).path("id").asText());

    var missing = raw(post("/api/approvals/" + first + "/reject?organizationId=" + org.id()), owner.token(),
        Map.of("comment", ""));
    assertThat(missing.getResponse().getStatus()).isEqualTo(400);

    var rejected = postJson("/api/approvals/" + first + "/reject?organizationId=" + org.id(), owner.token(),
        Map.of("comment", "预算不足"));
    assertThat(rejected.path("status").asText()).isEqualTo("rejected");
    assertThat(rejected.path("nodes").get(1).path("status").asText()).isEqualTo("skipped");
  }

  @Test
  void duplicateApprovalIsIdempotent() throws Exception {
    Account owner = register("dup");
    Org org = createOrg(owner, "幂等审批组织");
    PublishedForm form = publishedForm(owner, org, "普通申请", "general");
    UUID requestId = request(owner, org, form, "申请设备", 100);
    var submitted = postJson("/api/requests/" + requestId + "/submit?organizationId=" + org.id(), owner.token(), Map.of());
    UUID nodeId = UUID.fromString(submitted.path("nodes").get(0).path("id").asText());

    postJson("/api/approvals/" + nodeId + "/approve?organizationId=" + org.id(), owner.token(), Map.of("comment", "ok"));
    var again = postJson("/api/approvals/" + nodeId + "/approve?organizationId=" + org.id(), owner.token(),
        Map.of("comment", "ok"));
    assertThat(again.path("status").asText()).isEqualTo("approved");
    assertThat(jdbc.queryForObject("select count(*) from approval_action where node_id = ? and action = 'approve'",
        Integer.class, nodeId)).isEqualTo(1);
  }

  @Test
  void nonApproverAndOutsiderAreRejected() throws Exception {
    Account owner = register("owner");
    Org org = createOrg(owner, "审批权限组织");
    PublishedForm form = publishedForm(owner, org, "权限申请", "general");
    Account member = register("member");
    invite(owner, org, member, "member");
    UUID requestId = request(owner, org, form, "申请权限", 10);
    var submitted = postJson("/api/requests/" + requestId + "/submit?organizationId=" + org.id(), owner.token(), Map.of());
    UUID nodeId = UUID.fromString(submitted.path("nodes").get(0).path("id").asText());

    var denied = raw(post("/api/approvals/" + nodeId + "/approve?organizationId=" + org.id()), member.token(),
        Map.of("comment", "越权"));
    assertThat(denied.getResponse().getStatus()).isEqualTo(403);

    Account outsider = register("outsider");
    createOrg(outsider, "外部组织");
    var hidden = raw(get("/api/requests/" + requestId + "?organizationId=" + org.id()), outsider.token(), null);
    assertThat(hidden.getResponse().getStatus()).isIn(403, 404);
  }

  @Test
  void withdrawSkipsPendingNodes() throws Exception {
    Account owner = register("withdraw");
    Org org = createOrg(owner, "撤回组织");
    PublishedForm form = publishedForm(owner, org, "撤回申请", "general");
    UUID requestId = request(owner, org, form, "申请撤回", 10);
    postJson("/api/requests/" + requestId + "/submit?organizationId=" + org.id(), owner.token(), Map.of());
    var withdrawn = postJson("/api/requests/" + requestId + "/withdraw?organizationId=" + org.id(), owner.token(), Map.of());
    assertThat(withdrawn.path("status").asText()).isEqualTo("withdrawn");
    assertThat(withdrawn.path("nodes").get(0).path("status").asText()).isEqualTo("skipped");
  }
}
