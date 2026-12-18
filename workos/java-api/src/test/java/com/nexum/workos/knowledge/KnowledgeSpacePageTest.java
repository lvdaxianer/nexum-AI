package com.nexum.workos.knowledge;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.nexum.workos.support.ApiTestBase;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 第 35 章知识库：空间 / 页面树 / 版本 / 发布状态机 / 评论 / 搜索。 */
class KnowledgeSpacePageTest extends ApiTestBase {

  private UUID createSpace(Account account, Org org, String name, String visibility) throws Exception {
    JsonNode data = postJson("/api/knowledge/spaces?organizationId=" + org.id(), account.token(),
        Map.of("name", name, "description", name + " 描述", "visibility", visibility));
    return UUID.fromString(data.path("id").asText());
  }

  private JsonNode createPage(Account account, UUID spaceId, String title, String content, UUID parentPageId)
      throws Exception {
    Map<String, Object> body = new HashMap<>();
    body.put("title", title);
    body.put("content", content);
    body.put("labels", List.of("onboarding", "sop"));
    if (parentPageId != null) body.put("parentPageId", parentPageId.toString());
    return postJson("/api/knowledge/spaces/" + spaceId + "/pages", account.token(), body);
  }

  @Test
  @DisplayName("知识空间 → 页面树 → 提交评审 → 发布 → 版本历史（内容不可变）")
  void spacePageTreePublishAndVersions() throws Exception {
    Account owner = register("kowner");
    Org org = createOrg(owner, "知识库组织");
    UUID spaceId = createSpace(owner, org, "产品手册", "organization");

    assertThat(getJson("/api/knowledge/spaces?organizationId=" + org.id(), owner.token())).hasSize(1);
    assertThat(jdbc.queryForObject("select count(*) from knowledge_space where id = ?", Integer.class, spaceId))
        .isEqualTo(1);

    JsonNode root = createPage(owner, spaceId, "入门指南", "欢迎使用 Nexum WorkOS", null);
    UUID rootId = UUID.fromString(root.path("id").asText());
    assertThat(root.path("status").asText()).isEqualTo("draft");
    assertThat(root.path("contentVersion").asInt()).isEqualTo(1);
    assertThat(root.path("labels")).hasSize(2);

    JsonNode child = createPage(owner, spaceId, "安装部署", "部署步骤", rootId);
    UUID childId = UUID.fromString(child.path("id").asText());
    assertThat(child.path("parentPageId").asText()).isEqualTo(rootId.toString());

    JsonNode tree = getJson("/api/knowledge/spaces/" + spaceId + "/tree", owner.token());
    assertThat(tree).hasSize(1);
    assertThat(tree.get(0).path("id").asText()).isEqualTo(rootId.toString());
    assertThat(tree.get(0).path("children")).hasSize(1);
    assertThat(tree.get(0).path("children").get(0).path("id").asText()).isEqualTo(childId.toString());

    // draft 不能跳过评审直接发布
    var direct = raw(post("/api/knowledge/pages/" + rootId + "/publish"), owner.token(), null);
    assertThat(direct.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(direct).path("error").path("code").asText()).isEqualTo("INVALID_STATE_TRANSITION");

    JsonNode review = postJson("/api/knowledge/pages/" + rootId + "/submit-review", owner.token(),
        Map.of("note", "请评审"));
    assertThat(review.path("status").asText()).isEqualTo("in_review");

    JsonNode published = postJson("/api/knowledge/pages/" + rootId + "/publish", owner.token(),
        Map.of("note", "首个发布版本"));
    assertThat(published.path("status").asText()).isEqualTo("published");
    // v1 = 创建时的内容快照，v2 = 发布时把当前内容写入的新版本
    assertThat(published.path("publishedVersion").asInt()).isEqualTo(2);
    assertThat(published.path("contentVersion").asInt()).isEqualTo(2);

    JsonNode versions = getJson("/api/knowledge/pages/" + rootId + "/versions", owner.token());
    assertThat(versions).hasSize(2);
    assertThat(versions.get(0).path("versionNo").asInt()).isEqualTo(2);
    assertThat(versions.get(0).path("status").asText()).isEqualTo("published");
    assertThat(versions.get(0).path("changeNote").asText()).isEqualTo("首个发布版本");

    // 更新内容产生 v3，但历史版本内容不变
    JsonNode updated = putJson("/api/knowledge/pages/" + rootId, owner.token(),
        Map.of("title", "入门指南 V2", "content", "更新后的正文"));
    assertThat(updated.path("contentVersion").asInt()).isEqualTo(3);
    assertThat(updated.path("content").asText()).isEqualTo("更新后的正文");
    assertThat(updated.path("status").asText()).isEqualTo("published");

    JsonNode firstVersion = getJson("/api/knowledge/pages/" + rootId + "/versions/1", owner.token());
    assertThat(firstVersion.path("content").asText()).isEqualTo("欢迎使用 Nexum WorkOS");
    assertThat(firstVersion.path("title").asText()).isEqualTo("入门指南");
    JsonNode secondVersion = getJson("/api/knowledge/pages/" + rootId + "/versions/2", owner.token());
    assertThat(secondVersion.path("content").asText()).isEqualTo("欢迎使用 Nexum WorkOS");
    assertThat(jdbc.queryForObject("select count(*) from knowledge_page_version where page_id = ?",
        Integer.class, rootId)).isEqualTo(3);

    // 废弃 → 归档 → 归档后不可编辑
    assertThat(postJson("/api/knowledge/pages/" + rootId + "/deprecate", owner.token(), null)
        .path("status").asText()).isEqualTo("deprecated");
    assertThat(postJson("/api/knowledge/pages/" + rootId + "/archive", owner.token(), null)
        .path("status").asText()).isEqualTo("archived");
    var archivedEdit = raw(put("/api/knowledge/pages/" + rootId), owner.token(), Map.of("title", "改名"));
    assertThat(archivedEdit.getResponse().getStatus()).isEqualTo(409);

    JsonNode logs = getJson("/api/audit-logs?organizationId=" + org.id() + "&module=knowledge&size=50",
        owner.token());
    assertThat(logs.path("items")).anySatisfy(item ->
        assertThat(item.path("action").asText()).isEqualTo("knowledge.page.publish"));
  }

  @Test
  @DisplayName("页面树：自引用 / 循环父子 / 跨空间父节点均返回 409，合法移动仍可用")
  void pageTreeRejectsCycleAndCrossSpaceParent() throws Exception {
    Account owner = register("ktree");
    Org org = createOrg(owner, "树组织");
    UUID spaceA = createSpace(owner, org, "空间 A", "organization");
    UUID spaceB = createSpace(owner, org, "空间 B", "organization");

    UUID pageA = UUID.fromString(createPage(owner, spaceA, "父页面", "内容 A", null).path("id").asText());
    UUID pageB = UUID.fromString(createPage(owner, spaceA, "子页面", "内容 B", pageA).path("id").asText());
    UUID foreign = UUID.fromString(createPage(owner, spaceB, "外部页面", "内容 C", null).path("id").asText());

    var selfParent = raw(put("/api/knowledge/pages/" + pageA), owner.token(),
        Map.of("parentPageId", pageA.toString()));
    assertThat(selfParent.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(selfParent).path("error").path("code").asText()).isEqualTo("CIRCULAR_REFERENCE");

    var cycle = raw(put("/api/knowledge/pages/" + pageA), owner.token(),
        Map.of("parentPageId", pageB.toString()));
    assertThat(cycle.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(cycle).path("error").path("code").asText()).isEqualTo("CIRCULAR_REFERENCE");

    var crossSpace = raw(put("/api/knowledge/pages/" + pageB), owner.token(),
        Map.of("parentPageId", foreign.toString()));
    assertThat(crossSpace.getResponse().getStatus()).isEqualTo(409);

    // 合法的移动：先脱离父节点，再挂回父节点
    JsonNode detach = mapper.createObjectNode().putNull("parentPageId");
    JsonNode detached = putJson("/api/knowledge/pages/" + pageB, owner.token(), detach);
    assertThat(detached.path("parentPageId").isMissingNode() || detached.path("parentPageId").isNull()).isTrue();
    JsonNode reattached = putJson("/api/knowledge/pages/" + pageB, owner.token(),
        Map.of("parentPageId", pageA.toString()));
    assertThat(reattached.path("parentPageId").asText()).isEqualTo(pageA.toString());
  }

  @Test
  @DisplayName("评论：父评论 + 需 knowledge.view；页面删除后不可评论与查询")
  void commentsAndDeletedPageIsolation() throws Exception {
    Account owner = register("kcomment");
    Org org = createOrg(owner, "评论组织");
    UUID spaceId = createSpace(owner, org, "评审空间", "organization");
    UUID pageId = UUID.fromString(createPage(owner, spaceId, "需求评审", "评审正文", null).path("id").asText());

    JsonNode first = postJson("/api/knowledge/pages/" + pageId + "/comments", owner.token(),
        Map.of("content", "第一条评论"));
    UUID firstId = UUID.fromString(first.path("id").asText());
    JsonNode reply = postJson("/api/knowledge/pages/" + pageId + "/comments", owner.token(),
        Map.of("content", "回复第一条", "parentCommentId", firstId.toString()));
    assertThat(reply.path("parentCommentId").asText()).isEqualTo(firstId.toString());

    JsonNode listed = getJson("/api/knowledge/pages/" + pageId + "/comments", owner.token());
    assertThat(listed).hasSize(2);
    assertThat(listed.get(1).path("parentCommentId").asText()).isEqualTo(firstId.toString());

    deleteJson("/api/knowledge/comments/" + firstId, owner.token());
    assertThat(getJson("/api/knowledge/pages/" + pageId + "/comments", owner.token())).hasSize(1);

    deleteJson("/api/knowledge/pages/" + pageId, owner.token());
    var commentOnDeleted = raw(post("/api/knowledge/pages/" + pageId + "/comments"), owner.token(),
        Map.of("content", "已删除页面的评论"));
    assertThat(commentOnDeleted.getResponse().getStatus()).isEqualTo(404);
    var listOnDeleted = raw(get("/api/knowledge/pages/" + pageId + "/comments"), owner.token(), null);
    assertThat(listOnDeleted.getResponse().getStatus()).isEqualTo(404);
  }

  @Test
  @DisplayName("搜索：按标题/内容模糊匹配，只返回未删除页面")
  void searchMatchesTitleAndContent() throws Exception {
    Account owner = register("ksearch");
    Org org = createOrg(owner, "搜索组织");
    UUID spaceId = createSpace(owner, org, "运维手册", "organization");

    UUID titleHit = UUID.fromString(createPage(owner, spaceId, "故障应急响应", "值班流程说明", null)
        .path("id").asText());
    UUID contentHit = UUID.fromString(createPage(owner, spaceId, "发布流程", "灰度回滚与故障复盘模板", null)
        .path("id").asText());
    createPage(owner, spaceId, "无关页面", "完全无关的内容", null);

    JsonNode byTitle = getJson("/api/knowledge/search?organizationId=" + org.id() + "&keyword=故障", owner.token());
    assertThat(byTitle.path("total").asInt()).isEqualTo(2);
    assertThat(byTitle.path("items")).anySatisfy(item ->
        assertThat(item.path("id").asText()).isEqualTo(titleHit.toString()));
    assertThat(byTitle.path("items")).anySatisfy(item ->
        assertThat(item.path("id").asText()).isEqualTo(contentHit.toString()));

    JsonNode byContent = getJson("/api/knowledge/search?organizationId=" + org.id() + "&keyword=灰度回滚",
        owner.token());
    assertThat(byContent.path("total").asInt()).isEqualTo(1);
    assertThat(byContent.path("items").get(0).path("id").asText()).isEqualTo(contentHit.toString());
    assertThat(byContent.path("items").get(0).path("spaceName").asText()).isEqualTo("运维手册");

    // 删除后不再出现在搜索结果
    deleteJson("/api/knowledge/pages/" + contentHit, owner.token());
    JsonNode afterDelete = getJson("/api/knowledge/search?organizationId=" + org.id() + "&keyword=灰度回滚",
        owner.token());
    assertThat(afterDelete.path("total").asInt()).isZero();

    // 关键词必填
    var missingKeyword = raw(get("/api/knowledge/search?organizationId=" + org.id()), owner.token(), null);
    assertThat(missingKeyword.getResponse().getStatus()).isEqualTo(400);
  }
}
