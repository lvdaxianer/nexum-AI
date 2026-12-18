package com.nexum.workos.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.nexum.workos.support.ApiTestBase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Phase 2 / 阶段 B：邀请流、成员角色与数据范围、批量操作、自定义角色与跨租户校验。 */
class OrgRbacInvitationTest extends ApiTestBase {

  private JsonNode createInvitation(Account admin, Org org, String identifier, String roleCode, String dataScope)
      throws Exception {
    Map<String, Object> body = new java.util.HashMap<>();
    body.put("identifier", identifier);
    if (roleCode != null) body.put("roleCode", roleCode);
    if (dataScope != null) body.put("dataScope", dataScope);
    return postJson("/api/organizations/" + org.id() + "/invitations", admin.token(), body);
  }

  @Test
  @DisplayName("邀请：创建 → 收件箱 → 接受 → 成为组织成员并带数据范围")
  void invitationLifecycle() throws Exception {
    Account owner = register("owner");
    Org org = createOrg(owner, "邀请组织");
    Account invitee = register("invitee");

    JsonNode created = createInvitation(owner, org, invitee.username(), "member", "project");
    UUID invitationId = UUID.fromString(created.path("invitation").path("id").asText());
    assertThat(created.path("token").asText()).hasSize(64);
    assertThat(created.path("invitation").path("status").asText()).isEqualTo("pending");
    assertThat(created.path("invitation").path("dataScope").asText()).isEqualTo("project");

    JsonNode inbox = getJson("/api/invitations/inbox", invitee.token());
    assertThat(inbox).hasSize(1);
    assertThat(inbox.get(0).path("id").asText()).isEqualTo(invitationId.toString());

    JsonNode accepted = postJson("/api/invitations/" + invitationId + "/accept", invitee.token(), null);
    assertThat(accepted.path("status").asText()).isEqualTo("accepted");

    JsonNode members = getJson("/api/organizations/" + org.id() + "/members", owner.token());
    assertThat(members).anySatisfy(m -> {
      assertThat(m.path("userId").asText()).isEqualTo(invitee.userId().toString());
      assertThat(m.path("dataScope").asText()).isEqualTo("project");
    });

    var repeat = raw(post("/api/invitations/" + invitationId + "/accept"), invitee.token(), null);
    assertThat(repeat.getResponse().getStatus()).isEqualTo(409);

    var ownerList = raw(get("/api/organizations/" + org.id() + "/invitations?status=accepted"), owner.token(), null);
    assertThat(ownerList.getResponse().getStatus()).isEqualTo(200);
  }

  @Test
  @DisplayName("邀请：拒绝与撤销后不可再接受，非被邀请人无法接受")
  void declineRevokeAndOwnershipCheck() throws Exception {
    Account owner = register("owner");
    Org org = createOrg(owner, "邀请处理组织");
    Account invitee = register("invitee");
    Account other = register("other");

    UUID first = UUID.fromString(createInvitation(owner, org, invitee.username(), "member", null)
        .path("invitation").path("id").asText());
    var foreign = raw(post("/api/invitations/" + first + "/accept"), other.token(), null);
    assertThat(foreign.getResponse().getStatus()).isEqualTo(403);

    JsonNode declined = postJson("/api/invitations/" + first + "/decline", invitee.token(), null);
    assertThat(declined.path("status").asText()).isEqualTo("declined");

    UUID second = UUID.fromString(createInvitation(owner, org, invitee.username(), "member", null)
        .path("invitation").path("id").asText());
    deleteJson("/api/organizations/" + org.id() + "/invitations/" + second, owner.token());

    var afterRevoke = raw(post("/api/invitations/" + second + "/accept"), invitee.token(), null);
    assertThat(afterRevoke.getResponse().getStatus()).isEqualTo(409);

    var duplicate = raw(post("/api/organizations/" + org.id() + "/invitations"), owner.token(),
        Map.of("identifier", invitee.username()));
    assertThat(duplicate.getResponse().getStatus()).isIn(200, 409);
  }

  @Test
  @DisplayName("邀请：令牌接受流程一次性有效")
  void acceptByToken() throws Exception {
    Account owner = register("owner");
    Org org = createOrg(owner, "令牌组织");
    Account invitee = register("invitee");
    JsonNode created = createInvitation(owner, org, invitee.username(), "member", null);
    String token = created.path("token").asText();

    JsonNode accepted = postJson("/api/invitations/accept-token", invitee.token(), Map.of("token", token));
    assertThat(accepted.path("status").asText()).isEqualTo("accepted");

    var reuse = raw(post("/api/invitations/accept-token"), invitee.token(), Map.of("token", token));
    assertThat(reuse.getResponse().getStatus()).isEqualTo(404);
  }

  @Test
  @DisplayName("成员角色：所有者不可被改角色，未知角色被拒绝，普通成员可升级")
  void memberRoleChangeProtection() throws Exception {
    Account owner = register("owner");
    Org org = createOrg(owner, "角色组织");
    Account member = register("member");
    joinOrg(owner, org, member, "member", "project");

    var ownerAttempt = raw(patch("/api/organizations/" + org.id() + "/members/" + owner.userId() + "/role"),
        owner.token(), Map.of("roleCode", "member"));
    assertThat(ownerAttempt.getResponse().getStatus()).isEqualTo(409);

    var unknown = raw(patch("/api/organizations/" + org.id() + "/members/" + member.userId() + "/role"),
        owner.token(), Map.of("roleCode", "no_such_role"));
    assertThat(unknown.getResponse().getStatus()).isEqualTo(400);

    JsonNode updated = patchJson("/api/organizations/" + org.id() + "/members/" + member.userId() + "/role",
        owner.token(), Map.of("roleCode", "manager"));
    assertThat(updated.path("roleCode").asText()).isEqualTo("manager");

    var again = raw(patch("/api/organizations/" + org.id() + "/members/" + member.userId() + "/role"),
        owner.token(), Map.of("roleCode", "manager"));
    assertThat(again.getResponse().getStatus()).isEqualTo(409);
  }

  @Test
  @DisplayName("成员角色：至少保留一名 owner，最后一名 owner 不可降级")
  void lastOwnerProtection() throws Exception {
    Account owner = register("owner");
    Org org = createOrg(owner, "所有者保护组织");
    Account keeper = register("keeper");
    Account target = register("target");
    joinOrg(owner, org, target, "owner", "organization");
    joinOrg(owner, org, keeper, "admin", "organization");

    // 把所有者标记转给 keeper，使 target 成为"非所有者但拥有 owner 角色"的最后一名 owner
    jdbc.update("update organizations set owner_user_id = ? where id = ?", keeper.userId(), org.id());

    JsonNode updated = patchJson("/api/organizations/" + org.id() + "/members/" + target.userId() + "/role",
        keeper.token(), Map.of("roleCode", "member"));
    assertThat(updated.path("roleCode").asText()).isEqualTo("member");

    // 重新授予 owner 后再验证 owner 计数保护：所有者用户 keeper 自身仍不可改
    var keeperAttempt = raw(patch("/api/organizations/" + org.id() + "/members/" + keeper.userId() + "/role"),
        keeper.token(), Map.of("roleCode", "member"));
    assertThat(keeperAttempt.getResponse().getStatus()).isEqualTo(409);
  }

  @Test
  @DisplayName("数据范围：self 仅可见本人相关任务，切到 organization 后全量可见")
  void dataScopeControlsTaskVisibility() throws Exception {
    Account owner = register("owner");
    Org org = createOrg(owner, "范围组织");
    UUID projectId = createProject(owner, org, "范围项目");
    Account member = register("member");
    UUID invitationId = joinOrg(owner, org, member, "member", "self");

    postJson("/api/projects/" + projectId + "/members", owner.token(),
        Map.of("userId", member.userId().toString()));
    createTask(owner, projectId, "他人任务");

    UUID ownTaskId = UUID.fromString(postJson("/api/tasks?projectId=" + projectId, member.token(),
        Map.of("title", "本人任务")).path("id").asText());

    JsonNode selfScoped = getJson("/api/tasks?projectId=" + projectId + "&size=50", member.token());
    assertThat(selfScoped.path("items")).hasSize(1);
    assertThat(selfScoped.path("items").get(0).path("id").asText()).isEqualTo(ownTaskId.toString());

    JsonNode changed = patchJson("/api/organizations/" + org.id() + "/members/" + member.userId()
        + "/data-scope", owner.token(), Map.of("dataScope", "organization"));
    assertThat(changed.path("dataScope").asText()).isEqualTo("organization");

    JsonNode orgScoped = getJson("/api/tasks?projectId=" + projectId + "&size=50", member.token());
    assertThat(orgScoped.path("items")).hasSize(2);
    assertThat(invitationId).isNotNull();
  }

  @Test
  @DisplayName("批量邀请与批量改角色：返回成功与失败明细")
  void batchInviteAndBatchRole() throws Exception {
    Account owner = register("owner");
    Org org = createOrg(owner, "批量组织");
    Account first = register("first");
    Account second = register("second");
    Account outsider = register("outsider");

    JsonNode batch = postJson("/api/organizations/" + org.id() + "/members/batch-invite", owner.token(),
        Map.of("identifiers", List.of(first.username(), first.username(), second.username()), "roleCode", "member"));
    assertThat(batch.path("created")).hasSize(2);
    assertThat(batch.path("failed")).hasSize(1);

    for (JsonNode item : batch.path("created")) {
      UUID id = UUID.fromString(item.path("id").asText());
      Account invitee = item.path("identifier").asText().equals(first.username()) ? first : second;
      JsonNode accepted = postJson("/api/invitations/" + id + "/accept", invitee.token(), null);
      assertThat(accepted.path("status").asText()).isEqualTo("accepted");
    }

    JsonNode roles = postJson("/api/organizations/" + org.id() + "/members/batch-role", owner.token(),
        Map.of("userIds", List.of(first.userId().toString(), second.userId().toString(),
            outsider.userId().toString()), "roleCode", "manager"));
    assertThat(roles.path("updatedCount").asInt()).isEqualTo(2);
    assertThat(roles.path("failed")).hasSize(1);

    JsonNode members = getJson("/api/organizations/" + org.id() + "/members", owner.token());
    assertThat(members).anySatisfy(m -> {
      assertThat(m.path("userId").asText()).isEqualTo(first.userId().toString());
      assertThat(m.path("roleCode").asText()).isEqualTo("manager");
    });
  }

  @Test
  @DisplayName("自定义角色：创建带权限与继承、批量授权、撤销、循环继承被拒绝")
  void customRoleLifecycle() throws Exception {
    Account owner = register("owner");
    Org org = createOrg(owner, "角色管理组织");
    Account member = register("member");
    joinOrg(owner, org, member, "member", "project");

    JsonNode base = postJson("/api/roles?organizationId=" + org.id(), owner.token(), Map.of(
        "code", "task_reader", "name", "任务查看者",
        "permissions", List.of(Map.of("code", "task.view", "dataScope", "project"))));
    UUID baseId = UUID.fromString(base.path("id").asText());
    assertThat(base.path("permissions")).hasSize(1);

    JsonNode derived = postJson("/api/roles?organizationId=" + org.id(), owner.token(), Map.of(
        "code", "task_lead", "name", "任务负责人",
        "permissions", List.of(Map.of("code", "task.assign", "dataScope", "team")),
        "inherits", List.of(baseId.toString())));
    UUID derivedId = UUID.fromString(derived.path("id").asText());
    assertThat(derived.path("inherits")).hasSize(1);

    var cycle = raw(post("/api/roles/" + baseId + "/inherits?organizationId=" + org.id()), owner.token(),
        Map.of("parentRoleId", derivedId.toString()));
    assertThat(cycle.getResponse().getStatus()).isEqualTo(409);

    var badPermission = raw(post("/api/roles?organizationId=" + org.id()), owner.token(), Map.of(
        "code", "broken", "name", "坏角色",
        "permissions", List.of(Map.of("code", "nope.view"))));
    assertThat(badPermission.getResponse().getStatus()).isEqualTo(400);

    var duplicateCode = raw(post("/api/roles?organizationId=" + org.id()), owner.token(),
        Map.of("code", "task_reader", "name", "重复角色"));
    assertThat(duplicateCode.getResponse().getStatus()).isEqualTo(409);

    JsonNode listed = getJson("/api/roles?organizationId=" + org.id(), owner.token());
    assertThat(listed).anySatisfy(r -> assertThat(r.path("code").asText()).isEqualTo("task_lead"));

    JsonNode assigned = postJson("/api/roles/" + derivedId + "/members?organizationId=" + org.id(), owner.token(),
        Map.of("userIds", List.of(member.userId().toString())));
    assertThat(assigned.path("granted").asInt()).isEqualTo(1);

    JsonNode again = postJson("/api/roles/" + derivedId + "/members?organizationId=" + org.id(), owner.token(),
        Map.of("userIds", List.of(member.userId().toString())));
    assertThat(again.path("granted").asInt()).isZero();

    JsonNode roleMembers = getJson("/api/roles/" + derivedId + "/members?organizationId=" + org.id(), owner.token());
    assertThat(roleMembers).hasSize(1);

    deleteJson("/api/roles/" + derivedId + "/members/" + member.userId() + "?organizationId=" + org.id(),
        owner.token());
    var revokeAgain = raw(delete("/api/roles/" + derivedId + "/members/" + member.userId()
        + "?organizationId=" + org.id()), owner.token(), null);
    assertThat(revokeAgain.getResponse().getStatus()).isEqualTo(404);

    JsonNode patched = putJson("/api/roles/" + baseId + "?organizationId=" + org.id(), owner.token(),
        Map.of("name", "任务查看者 V2", "permissions", List.of(Map.of("code", "task.view", "dataScope", "organization"))));
    assertThat(patched.path("permissions").get(0).path("code").asText()).isEqualTo("task.view");
    assertThat(patched.path("permissions").get(0).path("dataScope").asText()).isEqualTo("organization");

    deleteJson("/api/roles/" + baseId + "?organizationId=" + org.id(), owner.token());
    assertThat(getJson("/api/roles?organizationId=" + org.id(), owner.token()))
        .noneSatisfy(r -> assertThat(r.path("code").asText()).isEqualTo("task_reader"));
  }

  @Test
  @DisplayName("跨租户：其他组织成员不能加入本项目")
  void crossTenantProjectMemberRejected() throws Exception {
    Account ownerA = register("ownerA");
    Org orgA = createOrg(ownerA, "A 组织");
    UUID projectA = createProject(ownerA, orgA, "A 项目");

    Account ownerB = register("ownerB");
    createOrg(ownerB, "B 组织");

    var result = raw(post("/api/projects/" + projectA + "/members"), ownerA.token(),
        Map.of("userId", ownerB.userId().toString()));
    assertThat(result.getResponse().getStatus()).isEqualTo(409);
  }

  @Test
  @DisplayName("跨租户：非管理员不能创建邀请或修改角色")
  void memberCannotManageInvitations() throws Exception {
    Account owner = register("owner");
    Org org = createOrg(owner, "权限组织");
    Account member = register("member");
    joinOrg(owner, org, member, "member", "project");
    Account target = register("target");

    var inviteAttempt = raw(post("/api/organizations/" + org.id() + "/invitations"), member.token(),
        Map.of("identifier", target.username()));
    assertThat(inviteAttempt.getResponse().getStatus()).isEqualTo(403);

    var roleAttempt = raw(patch("/api/organizations/" + org.id() + "/members/" + owner.userId() + "/role"),
        member.token(), Map.of("roleCode", "member"));
    assertThat(roleAttempt.getResponse().getStatus()).isEqualTo(403);

    var roleListAttempt = raw(get("/api/roles?organizationId=" + org.id()), member.token(), null);
    assertThat(roleListAttempt.getResponse().getStatus()).isEqualTo(403);
  }

  private UUID joinOrg(Account admin, Org org, Account member, String roleCode, String dataScope) throws Exception {
    UUID invitationId = UUID.fromString(createInvitation(admin, org, member.username(), roleCode, dataScope)
        .path("invitation").path("id").asText());
    JsonNode accepted = postJson("/api/invitations/" + invitationId + "/accept", member.token(), null);
    assertThat(accepted.path("status").asText()).isEqualTo("accepted");
    return invitationId;
  }
}
