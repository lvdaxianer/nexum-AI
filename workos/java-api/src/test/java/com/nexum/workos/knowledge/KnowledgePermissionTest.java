package com.nexum.workos.knowledge;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.nexum.workos.support.ApiTestBase;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 第 35 章知识库：权限、私有空间可见性、软删除回收站与跨组织隔离。 */
class KnowledgePermissionTest extends ApiTestBase {

  private UUID createSpace(Account account, Org org, String name, String visibility) throws Exception {
    JsonNode data = postJson("/api/knowledge/spaces?organizationId=" + org.id(), account.token(),
        Map.of("name", name, "visibility", visibility));
    return UUID.fromString(data.path("id").asText());
  }

  private JsonNode createPage(Account account, UUID spaceId, String title, String content) throws Exception {
    Map<String, Object> body = new HashMap<>();
    body.put("title", title);
    body.put("content", content);
    return postJson("/api/knowledge/spaces/" + spaceId + "/pages", account.token(), body);
  }

  @Test
  @DisplayName("普通成员可读可评论，但发布/归档/物理删除均 403")
  void memberCannotPublishOrPurge() throws Exception {
    Account owner = register("kperm_owner");
    Org org = createOrg(owner, "权限组织");
    Account member = register("kperm_member");
    invite(owner, org, member, "member");

    UUID spaceId = createSpace(owner, org, "全员手册", "organization");
    UUID pageId = UUID.fromString(createPage(owner, spaceId, "入职指引", "入职第一周清单").path("id").asText());

    // 普通成员具备 knowledge.view，可读、可评论
    assertThat(getJson("/api/knowledge/pages/" + pageId, member.token()).path("title").asText())
        .isEqualTo("入职指引");
    JsonNode comment = postJson("/api/knowledge/pages/" + pageId + "/comments", member.token(),
        Map.of("content", "成员提问：需要补充权限申请流程"));
    assertThat(comment.path("authorId").asText()).isEqualTo(member.userId().toString());

    // 发布需要 knowledge.publish
    var publish = raw(post("/api/knowledge/pages/" + pageId + "/publish"), member.token(), null);
    assertThat(publish.getResponse().getStatus()).isEqualTo(403);
    assertThat(json(publish).path("error").path("code").asText()).isEqualTo("FORBIDDEN");

    var archive = raw(post("/api/knowledge/pages/" + pageId + "/archive"), member.token(), null);
    assertThat(archive.getResponse().getStatus()).isEqualTo(403);

    // 物理删除需要 knowledge.delete（普通成员只是软删除权限范围内的自己页面）
    var purge = raw(delete("/api/knowledge/pages/" + pageId + "/purge"), member.token(), null);
    assertThat(purge.getResponse().getStatus()).isEqualTo(403);

    // 回收站列表同样需要 knowledge.delete
    var bin = raw(get("/api/knowledge/recycle-bin?organizationId=" + org.id()), member.token(), null);
    assertThat(bin.getResponse().getStatus()).isEqualTo(403);

    // 拥有 knowledge.publish 的 owner 可以发布
    postJson("/api/knowledge/pages/" + pageId + "/submit-review", owner.token(), null);
    assertThat(postJson("/api/knowledge/pages/" + pageId + "/publish", owner.token(), null)
        .path("status").asText()).isEqualTo("published");
  }

  @Test
  @DisplayName("私有空间：仅创建者与 knowledge.publish 持有者可见，列表/详情/搜索/评论一致")
  void privateSpaceOnlyVisibleToCreatorAndPublishers() throws Exception {
    Account owner = register("kpriv_admin");
    Org org = createOrg(owner, "私有空间组织");
    Account creator = register("kpriv_creator");
    Account guest = register("kpriv_guest");
    invite(owner, org, creator, "member");
    invite(owner, org, guest, "guest");

    UUID privateSpace = createSpace(creator, org, "战略草稿", "private");
    UUID privatePage = UUID.fromString(createPage(creator, privateSpace, "并购方案", "机密：并购标的清单")
        .path("id").asText());

    // 创建者自己可见
    assertThat(getJson("/api/knowledge/spaces/" + privateSpace, creator.token()).path("visibility").asText())
        .isEqualTo("private");
    // 具备 knowledge.publish 的组织管理员可见
    assertThat(getJson("/api/knowledge/spaces/" + privateSpace, owner.token()).path("name").asText())
        .isEqualTo("战略草稿");

    // 普通成员/访客不可见
    var hidden = raw(get("/api/knowledge/spaces/" + privateSpace), guest.token(), null);
    assertThat(hidden.getResponse().getStatus()).isEqualTo(403);
    var hiddenPage = raw(get("/api/knowledge/pages/" + privatePage), guest.token(), null);
    assertThat(hiddenPage.getResponse().getStatus()).isEqualTo(403);
    var hiddenComment = raw(post("/api/knowledge/pages/" + privatePage + "/comments"), guest.token(),
        Map.of("content", "越权评论"));
    assertThat(hiddenComment.getResponse().getStatus()).isEqualTo(403);

    JsonNode guestSpaces = getJson("/api/knowledge/spaces?organizationId=" + org.id(), guest.token());
    assertThat(guestSpaces).noneSatisfy(space ->
        assertThat(space.path("id").asText()).isEqualTo(privateSpace.toString()));

    JsonNode guestSearch = getJson("/api/knowledge/search?organizationId=" + org.id() + "&keyword=并购",
        guest.token());
    assertThat(guestSearch.path("total").asInt()).isZero();

    // 有发布权限的用户搜索结果可见
    JsonNode adminSearch = getJson("/api/knowledge/search?organizationId=" + org.id() + "&keyword=并购",
        owner.token());
    assertThat(adminSearch.path("total").asInt()).isEqualTo(1);
  }

  @Test
  @DisplayName("跨组织隔离：其他组织无法读取、搜索、建页与评论")
  void crossOrganizationIsolation() throws Exception {
    Account ownerA = register("korg_a");
    Org orgA = createOrg(ownerA, "隔离组织 A");
    UUID spaceA = createSpace(ownerA, orgA, "A 组织手册", "organization");
    UUID pageA = UUID.fromString(createPage(ownerA, spaceA, "A 组织机密", "仅 A 组织可见的内容")
        .path("id").asText());

    Account ownerB = register("korg_b");
    Org orgB = createOrg(ownerB, "隔离组织 B");

    assertThat(raw(get("/api/knowledge/pages/" + pageA), ownerB.token(), null).getResponse().getStatus())
        .isEqualTo(403);
    assertThat(raw(get("/api/knowledge/spaces/" + spaceA), ownerB.token(), null).getResponse().getStatus())
        .isEqualTo(403);
    assertThat(raw(post("/api/knowledge/pages/" + pageA + "/comments"), ownerB.token(),
        Map.of("content", "越权评论")).getResponse().getStatus()).isEqualTo(403);
    assertThat(raw(post("/api/knowledge/spaces/" + spaceA + "/pages"), ownerB.token(),
        Map.of("title", "越权建页")).getResponse().getStatus()).isEqualTo(403);

    // B 组织内的搜索不返回 A 组织的页面
    JsonNode searchB = getJson("/api/knowledge/search?organizationId=" + orgB.id() + "&keyword=机密",
        ownerB.token());
    assertThat(searchB.path("total").asInt()).isZero();
    // A 组织自己的搜索可见
    JsonNode searchA = getJson("/api/knowledge/search?organizationId=" + orgA.id() + "&keyword=机密",
        ownerA.token());
    assertThat(searchA.path("total").asInt()).isEqualTo(1);
  }

  @Test
  @DisplayName("软删除：查询与搜索不可见，回收站可见，版本与审计仍可追溯，可恢复也可物理删除")
  void softDeleteRecycleBinAndAuditTrail() throws Exception {
    Account owner = register("krecycle");
    Org org = createOrg(owner, "回收站组织");
    UUID spaceId = createSpace(owner, org, "运维文档", "organization");
    UUID pageId = UUID.fromString(createPage(owner, spaceId, "值班手册", "值班交接与告警处理").path("id").asText());
    UUID childId = UUID.fromString(postJson("/api/knowledge/spaces/" + spaceId + "/pages", owner.token(),
        Map.of("title", "告警分级", "content", "P0 到 P3 的分级标准",
            "parentPageId", pageId.toString())).path("id").asText());

    postJson("/api/knowledge/pages/" + pageId + "/submit-review", owner.token(), null);
    postJson("/api/knowledge/pages/" + pageId + "/publish", owner.token(), Map.of("note", "发布值班手册"));

    deleteJson("/api/knowledge/pages/" + pageId, owner.token());

    // 普通查询与搜索都查不到（页面与其子树一起进入回收站）
    assertThat(raw(get("/api/knowledge/pages/" + pageId), owner.token(), null).getResponse().getStatus())
        .isEqualTo(404);
    assertThat(raw(get("/api/knowledge/pages/" + childId), owner.token(), null).getResponse().getStatus())
        .isEqualTo(404);
    assertThat(getJson("/api/knowledge/search?organizationId=" + org.id() + "&keyword=值班", owner.token())
        .path("total").asInt()).isZero();
    assertThat(getJson("/api/knowledge/spaces/" + spaceId + "/pages", owner.token())).isEmpty();

    // 回收站可见
    JsonNode bin = getJson("/api/knowledge/recycle-bin?organizationId=" + org.id(), owner.token());
    assertThat(bin.path("total").asInt()).isEqualTo(2);
    assertThat(bin.path("items")).anySatisfy(item -> {
      assertThat(item.path("id").asText()).isEqualTo(pageId.toString());
      assertThat(item.path("deletedBy").asText()).isEqualTo(owner.userId().toString());
      assertThat(item.path("deletedAt").asText()).isNotBlank();
    });

    // 版本仍可审计（需要 knowledge.delete）
    assertThat(getJson("/api/knowledge/pages/" + pageId + "/versions", owner.token())).hasSize(2);
    assertThat(getJson("/api/knowledge/pages/" + pageId + "/versions/1", owner.token())
        .path("content").asText()).isEqualTo("值班交接与告警处理");

    // 审计日志记录了删除动作
    JsonNode logs = getJson("/api/audit-logs?organizationId=" + org.id()
        + "&module=knowledge&action=knowledge.page.delete&size=50", owner.token());
    assertThat(logs.path("items")).anySatisfy(item -> {
      assertThat(item.path("object_id").asText()).isEqualTo(pageId.toString());
      assertThat(item.path("actor_id").asText()).isEqualTo(owner.userId().toString());
      assertThat(item.path("result").asText()).isEqualTo("success");
    });

    // 恢复：页面及其同批删除的子树一起回到可用状态
    JsonNode restored = postJson("/api/knowledge/pages/" + pageId + "/restore", owner.token(), null);
    assertThat(restored.path("status").asText()).isEqualTo("published");
    assertThat(getJson("/api/knowledge/pages/" + childId, owner.token()).path("title").asText())
        .isEqualTo("告警分级");

    // 再次软删除后物理删除，数据行被真正清理
    deleteJson("/api/knowledge/pages/" + pageId, owner.token());
    deleteJson("/api/knowledge/pages/" + pageId + "/purge", owner.token());
    assertThat(raw(get("/api/knowledge/pages/" + pageId), owner.token(), null).getResponse().getStatus())
        .isEqualTo(404);
    assertThat(jdbc.queryForObject("select count(*) from knowledge_page where id = ?", Integer.class, pageId))
        .isZero();
    assertThat(jdbc.queryForObject("select count(*) from knowledge_page_version where page_id = ?",
        Integer.class, pageId)).isZero();
    assertThat(jdbc.queryForObject("select count(*) from knowledge_page where id = ?", Integer.class, childId))
        .isZero();

    // 不在回收站的页面不能物理删除
    UUID active = UUID.fromString(createPage(owner, spaceId, "未删除页面", "内容").path("id").asText());
    var premature = raw(delete("/api/knowledge/pages/" + active + "/purge"), owner.token(), null);
    assertThat(premature.getResponse().getStatus()).isEqualTo(409);
  }

  @Test
  @DisplayName("页面无内容时不能发布；必须已有版本")
  void publishRequiresVersion() throws Exception {
    Account owner = register("kempty");
    Org org = createOrg(owner, "空页面组织");
    UUID spaceId = createSpace(owner, org, "草稿空间", "organization");
    UUID pageId = UUID.fromString(postJson("/api/knowledge/spaces/" + spaceId + "/pages", owner.token(),
        Map.of("title", "空页面")).path("id").asText());
    assertThat(getJson("/api/knowledge/pages/" + pageId + "/versions", owner.token())).isEmpty();

    postJson("/api/knowledge/pages/" + pageId + "/submit-review", owner.token(), null);
    var publish = raw(post("/api/knowledge/pages/" + pageId + "/publish"), owner.token(), null);
    assertThat(publish.getResponse().getStatus()).isEqualTo(409);

    // 补上内容后再发布成功，并产生发布版本
    putJson("/api/knowledge/pages/" + pageId, owner.token(), Map.of("content", "补充后的正文"));
    postJson("/api/knowledge/pages/" + pageId + "/transition", owner.token(), Map.of("to", "published"));
    JsonNode versions = getJson("/api/knowledge/pages/" + pageId + "/versions", owner.token());
    assertThat(versions).hasSize(2);
    assertThat(versions.get(0).path("status").asText()).isEqualTo("published");
    assertThat(jdbc.queryForObject("select published_version from knowledge_page where id = ?",
        Integer.class, pageId)).isEqualTo(versions.get(0).path("versionNo").asInt());
  }

  @Test
  @DisplayName("空间软删除后页面进入回收站，空间详情 404")
  void deleteSpaceMovesPagesToRecycleBin() throws Exception {
    Account owner = register("kspace_del");
    Org org = createOrg(owner, "空间删除组织");
    UUID spaceId = createSpace(owner, org, "待下线空间", "organization");
    UUID pageId = UUID.fromString(createPage(owner, spaceId, "待下线页面", "内容").path("id").asText());

    deleteJson("/api/knowledge/spaces/" + spaceId, owner.token());
    assertThat(raw(get("/api/knowledge/spaces/" + spaceId), owner.token(), null).getResponse().getStatus())
        .isEqualTo(404);
    JsonNode bin = getJson("/api/knowledge/recycle-bin?organizationId=" + org.id() + "&spaceId=" + spaceId,
        owner.token());
    assertThat(bin.path("total").asInt()).isEqualTo(1);
    assertThat(bin.path("items").get(0).path("id").asText()).isEqualTo(pageId.toString());
    assertThat(getJson("/api/knowledge/spaces?organizationId=" + org.id(), owner.token())).isEmpty();
  }

  @Test
  @DisplayName("空间名称在同一组织内唯一，跨组织可同名")
  void spaceNameUniquePerOrganization() throws Exception {
    Account ownerA = register("kuniq_a");
    Org orgA = createOrg(ownerA, "唯一性组织 A");
    createSpace(ownerA, orgA, "统一手册", "organization");
    var duplicate = raw(post("/api/knowledge/spaces?organizationId=" + orgA.id()), ownerA.token(),
        Map.of("name", "统一手册"));
    assertThat(duplicate.getResponse().getStatus()).isEqualTo(409);

    Account ownerB = register("kuniq_b");
    Org orgB = createOrg(ownerB, "唯一性组织 B");
    assertThat(createSpace(ownerB, orgB, "统一手册", "organization")).isNotNull();
  }
}
