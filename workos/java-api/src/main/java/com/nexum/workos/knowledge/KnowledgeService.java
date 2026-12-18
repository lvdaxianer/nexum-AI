package com.nexum.workos.knowledge;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.knowledge.domain.KnowledgePage;
import com.nexum.workos.knowledge.domain.KnowledgePageVersion;
import com.nexum.workos.knowledge.domain.KnowledgeSpace;
import com.nexum.workos.knowledge.repo.KnowledgePageRepository;
import com.nexum.workos.knowledge.repo.KnowledgePageVersionRepository;
import com.nexum.workos.knowledge.repo.KnowledgeSpaceRepository;
import com.nexum.workos.security.Perm;
import com.nexum.workos.service.AuditService;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 知识库业务域：空间、页面树、版本、状态机（发布/废弃/归档）、回收站（软删除）、搜索。
 *
 * <p>权限：knowledge.view 读、knowledge.create 建、knowledge.update 改、knowledge.delete 删除与回收站、
 * knowledge.publish 发布与私有空间可见。私有空间（visibility=private）仅创建者与具备
 * knowledge.publish 的用户可见，因此普通成员在列表、搜索、详情与评论入口看到的范围一致。</p>
 */
@Service
public class KnowledgeService {
  private static final Set<String> STATUSES = Set.of(KnowledgePage.STATUS_DRAFT,
      KnowledgePage.STATUS_IN_REVIEW, KnowledgePage.STATUS_PUBLISHED,
      KnowledgePage.STATUS_DEPRECATED, KnowledgePage.STATUS_ARCHIVED);

  /**
   * 页面状态机：draft → in_review → published → deprecated → archived。
   * 评审可打回（in_review → draft），废弃后可重新发布（deprecated → published）。
   */
  private static final Map<String, Set<String>> TRANSITIONS = Map.of(
      KnowledgePage.STATUS_DRAFT, Set.of(KnowledgePage.STATUS_IN_REVIEW),
      KnowledgePage.STATUS_IN_REVIEW, Set.of(KnowledgePage.STATUS_DRAFT, KnowledgePage.STATUS_PUBLISHED),
      KnowledgePage.STATUS_PUBLISHED,
      Set.of(KnowledgePage.STATUS_DEPRECATED, KnowledgePage.STATUS_ARCHIVED),
      KnowledgePage.STATUS_DEPRECATED,
      Set.of(KnowledgePage.STATUS_PUBLISHED, KnowledgePage.STATUS_ARCHIVED),
      KnowledgePage.STATUS_ARCHIVED, Set.of());

  private static final Set<String> VISIBILITIES = Set.of("organization", "private");

  private final KnowledgeSpaceRepository spaces;
  private final KnowledgePageRepository pages;
  private final KnowledgePageVersionRepository versions;
  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;
  private final ObjectMapper mapper;

  public KnowledgeService(KnowledgeSpaceRepository spaces, KnowledgePageRepository pages,
      KnowledgePageVersionRepository versions, NamedParameterJdbcTemplate jdbc, AuditService audit,
      ObjectMapper mapper) {
    this.spaces = spaces;
    this.pages = pages;
    this.versions = versions;
    this.jdbc = jdbc;
    this.audit = audit;
    this.mapper = mapper;
  }

  public record SpaceView(UUID id, UUID organizationId, String name, String description, String visibility,
      int sortOrder, UUID createdBy, long pageCount, Instant createdAt, Instant updatedAt) {}

  public record PageSummary(UUID id, UUID spaceId, UUID parentPageId, String title, List<String> labels,
      String status, int contentVersion, Integer publishedVersion, int sortOrder, UUID createdBy, UUID updatedBy,
      Instant createdAt, Instant updatedAt) {}

  public record PageDetail(UUID id, UUID spaceId, UUID parentPageId, String title, String content, List<String> labels,
      String status, int contentVersion, Integer publishedVersion, int sortOrder, UUID createdBy, UUID updatedBy,
      Instant createdAt, Instant updatedAt) {}

  public record PageNode(UUID id, UUID parentPageId, String title, String status, int sortOrder,
      List<PageNode> children) {}

  public record VersionSummary(int versionNo, String title, String status, String changeNote, int contentLength,
      UUID createdBy, Instant createdAt) {}

  public record VersionDetail(int versionNo, String title, String content, List<String> labels, String status,
      String changeNote, UUID createdBy, Instant createdAt) {}

  public record SearchHit(UUID id, UUID spaceId, String spaceName, UUID parentPageId, String title, String snippet,
      String status, Instant updatedAt) {}

  public record RecycleEntry(UUID id, UUID spaceId, UUID parentPageId, String title, String status, UUID deletedBy,
      Instant deletedAt) {}

  /* ===================== 空间 ===================== */

  public List<SpaceView> listSpaces(CurrentUser user, UUID organizationId, String keyword) {
    user.require(organizationId, Perm.KNOWLEDGE_VIEW);
    Map<String, Object> params = new HashMap<>();
    params.put("orgId", organizationId);
    params.put("userId", user.id());
    params.put("all", user.can(organizationId, Perm.KNOWLEDGE_PUBLISH));
    StringBuilder sql = new StringBuilder("""
        select s.*, (select count(*) from knowledge_page p
                     where p.space_id = s.id and p.deleted_at is null) as page_count
        from knowledge_space s
        where s.organization_id = :orgId and s.deleted_at is null
          and (:all = true or s.visibility = 'organization' or s.created_by = :userId)
        """);
    if (keyword != null && !keyword.isBlank()) {
      sql.append(" and s.name ilike :kw");
      params.put("kw", "%" + keyword.trim() + "%");
    }
    sql.append(" order by s.sort_order asc, s.created_at asc");
    return jdbc.query(sql.toString(), params, (rs, i) -> mapSpace(rs));
  }

  private SpaceView mapSpace(java.sql.ResultSet rs) throws java.sql.SQLException {
    return new SpaceView(rs.getObject("id", UUID.class), rs.getObject("organization_id", UUID.class),
        rs.getString("name"), rs.getString("description"), rs.getString("visibility"), rs.getInt("sort_order"),
        rs.getObject("created_by", UUID.class), rs.getLong("page_count"),
        rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("updated_at").toInstant());
  }

  @Transactional
  public SpaceView createSpace(CurrentUser user, UUID organizationId, String name, String description,
      String visibility) {
    user.require(organizationId, Perm.KNOWLEDGE_CREATE);
    String trimmed = requireText(name, "知识空间名称不能为空");
    if (trimmed.length() > 128) throw validation("知识空间名称过长（最多 128 字符）");
    String vis = normalizeVisibility(visibility);
    Long duplicated = jdbc.queryForObject("""
        select count(*) from knowledge_space
        where organization_id = :orgId and deleted_at is null and lower(name) = lower(:name)
        """, Map.of("orgId", organizationId, "name", trimmed), Long.class);
    if (duplicated != null && duplicated > 0) throw ApiException.duplicate("同名知识空间已存在");

    KnowledgeSpace space = new KnowledgeSpace();
    space.setOrganizationId(organizationId);
    space.setName(trimmed);
    space.setDescription(description);
    space.setVisibility(vis);
    space.setSortOrder(0);
    space.setCreatedBy(user.id());
    spaces.save(space);

    audit.log(organizationId, user, "knowledge", "knowledge.space.create", "knowledge_space", space.getId(), "success");
    return new SpaceView(space.getId(), organizationId, space.getName(), space.getDescription(),
        space.getVisibility(), space.getSortOrder(), space.getCreatedBy(), 0, space.getCreatedAt(),
        space.getUpdatedAt());
  }

  public SpaceView spaceDetail(CurrentUser user, UUID spaceId) {
    KnowledgeSpace space = requireSpaceView(user, spaceId);
    return new SpaceView(space.getId(), space.getOrganizationId(), space.getName(), space.getDescription(),
        space.getVisibility(), space.getSortOrder(), space.getCreatedBy(),
        pages.countBySpaceIdAndDeletedAtIsNull(spaceId), space.getCreatedAt(), space.getUpdatedAt());
  }

  @Transactional
  public SpaceView updateSpace(CurrentUser user, UUID spaceId, Map<String, Object> patch) {
    KnowledgeSpace space = requireSpaceView(user, spaceId);
    user.require(space.getOrganizationId(), Perm.KNOWLEDGE_UPDATE);
    boolean owner = space.getCreatedBy().equals(user.id());
    if (!owner && !user.can(space.getOrganizationId(), Perm.KNOWLEDGE_PUBLISH)) {
      throw ApiException.forbidden("只有空间创建者或有发布权限的用户可以修改空间");
    }
    if (patch.containsKey("name")) {
      String name = requireText(patch.get("name"), "知识空间名称不能为空");
      if (name.length() > 128) throw validation("知识空间名称过长（最多 128 字符）");
      Long duplicated = jdbc.queryForObject("""
          select count(*) from knowledge_space
          where organization_id = :orgId and deleted_at is null and lower(name) = lower(:name) and id <> :id
          """, Map.of("orgId", space.getOrganizationId(), "name", name, "id", spaceId), Long.class);
      if (duplicated != null && duplicated > 0) throw ApiException.duplicate("同名知识空间已存在");
      space.setName(name);
    }
    if (patch.containsKey("description")) {
      space.setDescription(patch.get("description") == null ? null : String.valueOf(patch.get("description")));
    }
    if (patch.containsKey("visibility")) space.setVisibility(normalizeVisibility(patch.get("visibility")));
    if (patch.containsKey("sortOrder")) space.setSortOrder(intValue(patch.get("sortOrder"), space.getSortOrder()));
    spaces.save(space);
    audit.log(space.getOrganizationId(), user, "knowledge", "knowledge.space.update", "knowledge_space", spaceId,
        "success");
    return spaceDetail(user, spaceId);
  }

  /** 软删除空间：空间本身与其页面一起进入回收站（页面仍可单独恢复）。 */
  @Transactional
  public void deleteSpace(CurrentUser user, UUID spaceId) {
    KnowledgeSpace space = requireSpaceView(user, spaceId);
    user.require(space.getOrganizationId(), Perm.KNOWLEDGE_DELETE);
    Map<String, Object> params = new HashMap<>();
    params.put("spaceId", spaceId);
    params.put("actor", user.id());
    jdbc.update("""
        update knowledge_page set deleted_at = now(), deleted_by = :actor, updated_at = now(), version = version + 1
        where space_id = :spaceId and deleted_at is null
        """, params);
    jdbc.update("""
        update knowledge_space set deleted_at = now(), updated_at = now(), version = version + 1
        where id = :spaceId and deleted_at is null
        """, params);
    audit.log(space.getOrganizationId(), user, "knowledge", "knowledge.space.delete", "knowledge_space", spaceId,
        "success");
  }

  /* ===================== 页面 ===================== */

  public List<PageSummary> listPages(CurrentUser user, UUID spaceId, String status, String keyword) {
    requireSpaceView(user, spaceId);
    Map<String, Object> params = new HashMap<>();
    params.put("spaceId", spaceId);
    StringBuilder sql = new StringBuilder("""
        select * from knowledge_page where space_id = :spaceId and deleted_at is null
        """);
    if (status != null && !status.isBlank()) {
      String normalized = status.trim();
      if (!STATUSES.contains(normalized)) throw validation("未知的页面状态：" + normalized);
      sql.append(" and status = :status");
      params.put("status", normalized);
    }
    if (keyword != null && !keyword.isBlank()) {
      sql.append(" and (title ilike :kw or content ilike :kw)");
      params.put("kw", "%" + keyword.trim() + "%");
    }
    sql.append(" order by sort_order asc, created_at asc");
    return jdbc.query(sql.toString(), params, (rs, i) -> mapSummary(rs));
  }

  public List<PageNode> spaceTree(CurrentUser user, UUID spaceId) {
    List<PageSummary> all = listPages(user, spaceId, null, null);
    Map<UUID, List<PageSummary>> byParent = new LinkedHashMap<>();
    for (PageSummary page : all) {
      byParent.computeIfAbsent(page.parentPageId(), key -> new ArrayList<>()).add(page);
    }
    return buildNodes(byParent, null, new HashSet<>());
  }

  private List<PageNode> buildNodes(Map<UUID, List<PageSummary>> byParent, UUID parentId, Set<UUID> guard) {
    List<PageSummary> children = byParent.getOrDefault(parentId, List.of());
    List<PageNode> nodes = new ArrayList<>(children.size());
    for (PageSummary child : children) {
      // 防御：异常数据导致的自引用/环路不能把接口拖死
      if (!guard.add(child.id())) continue;
      nodes.add(new PageNode(child.id(), child.parentPageId(), child.title(), child.status(), child.sortOrder(),
          buildNodes(byParent, child.id(), guard)));
    }
    return nodes;
  }

  public PageDetail pageDetail(CurrentUser user, UUID pageId) {
    return toDetail(requirePageView(user, pageId));
  }

  @Transactional
  public PageDetail createPage(CurrentUser user, UUID spaceId, String title, String content, UUID parentPageId,
      List<String> labels, Integer sortOrder) {
    KnowledgeSpace space = requireSpaceView(user, spaceId);
    user.require(space.getOrganizationId(), Perm.KNOWLEDGE_CREATE);
    String trimmed = requireText(title, "页面标题不能为空");
    if (trimmed.length() > 255) throw validation("页面标题过长（最多 255 字符）");
    String body = content == null ? "" : content;
    if (body.length() > 200_000) throw validation("页面内容过长（最多 200000 字符）");
    if (parentPageId != null) {
      KnowledgePage parent = requirePageView(user, parentPageId);
      if (!parent.getSpaceId().equals(spaceId)) throw ApiException.conflict("父页面不属于同一知识空间");
    }

    KnowledgePage page = new KnowledgePage();
    page.setOrganizationId(space.getOrganizationId());
    page.setSpaceId(spaceId);
    page.setParentPageId(parentPageId);
    page.setTitle(trimmed);
    page.setContent(body);
    page.setLabels(labelsToJson(labels));
    page.setStatus(KnowledgePage.STATUS_DRAFT);
    page.setContentVersion(0);
    page.setSortOrder(sortOrder == null ? 0 : sortOrder);
    page.setCreatedBy(user.id());
    page.setUpdatedBy(user.id());
    pages.save(page);
    // 首次写入内容即产生不可变版本 v1；无内容时不产生版本，发布会被拒绝
    if (!body.isBlank()) snapshot(page, KnowledgePage.STATUS_DRAFT, user, "创建页面");

    audit.log(space.getOrganizationId(), user, "knowledge", "knowledge.page.create", "knowledge_page", page.getId(),
        "success");
    return toDetail(page);
  }

  @Transactional
  public PageDetail updatePage(CurrentUser user, UUID pageId, Map<String, Object> patch) {
    KnowledgePage page = requirePageView(user, pageId);
    user.require(page.getOrganizationId(), Perm.KNOWLEDGE_UPDATE);
    if (KnowledgePage.STATUS_ARCHIVED.equals(page.getStatus())) {
      throw ApiException.conflict("已归档页面不可编辑");
    }
    boolean contentChanged = false;
    if (patch.containsKey("title")) {
      String title = requireText(patch.get("title"), "页面标题不能为空");
      if (title.length() > 255) throw validation("页面标题过长（最多 255 字符）");
      page.setTitle(title);
    }
    if (patch.containsKey("content")) {
      String content = patch.get("content") == null ? "" : String.valueOf(patch.get("content"));
      if (content.length() > 200_000) throw validation("页面内容过长（最多 200000 字符）");
      String current = page.getContent() == null ? "" : page.getContent();
      contentChanged = !current.equals(content);
      page.setContent(content);
    }
    if (patch.containsKey("labels")) page.setLabels(labelsToJson(stringList(patch.get("labels"))));
    if (patch.containsKey("parentPageId")) {
      UUID newParentId = patch.get("parentPageId") == null ? null
          : UUID.fromString(String.valueOf(patch.get("parentPageId")));
      movePage(page, newParentId);
    }
    if (patch.containsKey("sortOrder")) page.setSortOrder(intValue(patch.get("sortOrder"), page.getSortOrder()));
    page.setUpdatedBy(user.id());
    pages.save(page);
    if (contentChanged) snapshot(page, page.getStatus(), user, "内容更新");

    audit.log(page.getOrganizationId(), user, "knowledge", "knowledge.page.update", "knowledge_page", pageId,
        "success");
    return toDetail(page);
  }

  /** 移动页面：禁止自引用、跨空间与循环父子关系。 */
  private void movePage(KnowledgePage page, UUID newParentId) {
    if (newParentId == null) {
      page.setParentPageId(null);
      return;
    }
    if (newParentId.equals(page.getId())) {
      throw new ApiException(ErrorCode.CIRCULAR_REFERENCE, "页面不能作为自己的父页面");
    }
    KnowledgePage parent = pages.findByIdAndDeletedAtIsNull(newParentId)
        .orElseThrow(() -> ApiException.notFound("父页面不存在"));
    if (!parent.getSpaceId().equals(page.getSpaceId())) {
      throw ApiException.conflict("父页面不属于同一知识空间");
    }
    Set<UUID> visited = new HashSet<>();
    visited.add(parent.getId());
    UUID cursor = parent.getParentPageId();
    int guard = 0;
    while (cursor != null) {
      if (cursor.equals(page.getId())) {
        throw new ApiException(ErrorCode.CIRCULAR_REFERENCE, "父子关系不能形成循环");
      }
      if (!visited.add(cursor)) throw new ApiException(ErrorCode.CIRCULAR_REFERENCE, "父子关系不能形成循环");
      if (++guard > 500) throw new ApiException(ErrorCode.CIRCULAR_REFERENCE, "页面层级过深，疑似存在循环引用");
      KnowledgePage ancestor = pages.findById(cursor).orElse(null);
      if (ancestor == null) break;
      cursor = ancestor.getParentPageId();
    }
    page.setParentPageId(newParentId);
  }

  /** 状态机流转（含发布写入版本）。权限按目标状态区分：发布类需 knowledge.publish。 */
  @Transactional
  public PageDetail transition(CurrentUser user, UUID pageId, String target, String note) {
    KnowledgePage page = requirePageView(user, pageId);
    String to = requireText(target, "目标状态不能为空").trim();
    if (!STATUSES.contains(to)) throw validation("未知的页面状态：" + to);
    boolean publishClass = KnowledgePage.STATUS_PUBLISHED.equals(to)
        || KnowledgePage.STATUS_DEPRECATED.equals(to) || KnowledgePage.STATUS_ARCHIVED.equals(to);
    user.require(page.getOrganizationId(), publishClass ? Perm.KNOWLEDGE_PUBLISH : Perm.KNOWLEDGE_UPDATE);
    Set<String> allowed = TRANSITIONS.getOrDefault(page.getStatus(), Set.of());
    if (!allowed.contains(to)) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION,
          "非法的页面状态转换：" + page.getStatus() + " → " + to);
    }
    if (KnowledgePage.STATUS_PUBLISHED.equals(to)) {
      String content = page.getContent() == null ? "" : page.getContent();
      if (page.getContentVersion() < 1 || content.isBlank()) {
        throw ApiException.conflict("页面还没有可发布的版本，请先保存页面内容");
      }
      // 发布时把当前内容写入新版本，历史版本保持不变
      KnowledgePageVersion published = snapshot(page, KnowledgePage.STATUS_PUBLISHED, user,
          note == null || note.isBlank() ? "发布" : note.trim());
      page.setPublishedVersion(published.getVersionNo());
    }
    page.setStatus(to);
    page.setUpdatedBy(user.id());
    pages.save(page);
    audit.log(page.getOrganizationId(), user, "knowledge", auditAction(to), "knowledge_page", pageId, "success");
    return toDetail(page);
  }

  private static String auditAction(String target) {
    return switch (target) {
      case KnowledgePage.STATUS_IN_REVIEW -> "knowledge.page.submit_review";
      case KnowledgePage.STATUS_PUBLISHED -> "knowledge.page.publish";
      case KnowledgePage.STATUS_DEPRECATED -> "knowledge.page.deprecate";
      case KnowledgePage.STATUS_ARCHIVED -> "knowledge.page.archive";
      default -> "knowledge.page.reject_review";
    };
  }

  /** 写入不可变版本快照，并把页面的内容版本推进一格。 */
  private KnowledgePageVersion snapshot(KnowledgePage page, String status, CurrentUser user, String note) {
    int next = page.getContentVersion() + 1;
    KnowledgePageVersion version = new KnowledgePageVersion();
    version.setOrganizationId(page.getOrganizationId());
    version.setPageId(page.getId());
    version.setVersionNo(next);
    version.setTitle(page.getTitle());
    version.setContent(page.getContent() == null ? "" : page.getContent());
    version.setLabels(page.getLabels());
    version.setStatus(status);
    version.setChangeNote(note);
    version.setCreatedBy(user.id());
    versions.save(version);
    page.setContentVersion(next);
    pages.save(page);
    return version;
  }

  /**
   * 软删除页面（连同子树）→ 回收站。创建者可删除自己的页面，具备 knowledge.delete 的用户可删除任意页面。
   */
  @Transactional
  public void deletePage(CurrentUser user, UUID pageId) {
    KnowledgePage page = requirePageView(user, pageId);
    UUID organizationId = page.getOrganizationId();
    boolean moderator = user.can(organizationId, Perm.KNOWLEDGE_DELETE);
    boolean own = page.getCreatedBy().equals(user.id()) && user.can(organizationId, Perm.KNOWLEDGE_UPDATE);
    if (!moderator && !own) throw ApiException.forbidden("只能删除自己创建的页面");
    List<UUID> ids = subtreeIds(pageId, Scope.ACTIVE);
    Map<String, Object> params = new HashMap<>();
    params.put("ids", ids);
    params.put("actor", user.id());
    int affected = jdbc.update("""
        update knowledge_page set deleted_at = now(), deleted_by = :actor, updated_at = now(),
               version = version + 1
        where id in (:ids) and deleted_at is null
        """, params);
    if (affected == 0) throw ApiException.conflict("页面已被删除");
    audit.log(organizationId, user, "knowledge", "knowledge.page.delete", "knowledge_page", pageId, "success");
  }

  /** 物理删除（清空回收站）：只有具备 knowledge.delete 的用户可执行。 */
  @Transactional
  public void purgePage(CurrentUser user, UUID pageId) {
    KnowledgePage page = pages.findById(pageId).orElseThrow(() -> ApiException.notFound("知识页面不存在"));
    user.require(page.getOrganizationId(), Perm.KNOWLEDGE_DELETE);
    if (page.getDeletedAt() == null) throw ApiException.conflict("只有回收站中的页面才能物理删除");
    // 只清理仍在回收站中的子树行，已恢复的子孙页面不会被物理删除
    List<UUID> ids = subtreeIds(pageId, Scope.DELETED);
    Map<String, Object> params = Map.of("ids", ids);
    jdbc.update("delete from knowledge_comment where page_id in (:ids)", params);
    jdbc.update("delete from knowledge_page_version where page_id in (:ids)", params);
    jdbc.update("delete from knowledge_page where id in (:ids)", params);
    audit.log(page.getOrganizationId(), user, "knowledge", "knowledge.page.purge", "knowledge_page", pageId,
        "success");
  }

  /** 从回收站恢复页面及其同批删除的子树/祖先链。 */
  @Transactional
  public PageDetail restorePage(CurrentUser user, UUID pageId) {
    KnowledgePage page = pages.findById(pageId).orElseThrow(() -> ApiException.notFound("知识页面不存在"));
    user.require(page.getOrganizationId(), Perm.KNOWLEDGE_DELETE);
    if (page.getDeletedAt() == null) throw ApiException.conflict("页面不在回收站中");
    KnowledgeSpace space = spaces.findByIdAndDeletedAtIsNull(page.getSpaceId())
        .orElseThrow(() -> ApiException.conflict("知识空间已删除，请先恢复知识空间"));
    Instant stamp = page.getDeletedAt();

    List<UUID> ids = new ArrayList<>();
    UUID cursor = page.getParentPageId();
    int guard = 0;
    while (cursor != null) {
      KnowledgePage parent = pages.findById(cursor).orElse(null);
      if (parent == null) throw ApiException.conflict("父页面已不存在，无法恢复");
      if (parent.getDeletedAt() == null) break;
      if (!parent.getDeletedAt().equals(stamp)) {
        throw ApiException.conflict("父页面仍在回收站中，请先恢复父页面");
      }
      ids.add(parent.getId());
      cursor = parent.getParentPageId();
      if (++guard > 500) throw ApiException.conflict("页面层级异常，无法恢复");
    }
    ids.addAll(subtreeIdsByStamp(pageId));
    if (ids.isEmpty()) ids.add(pageId);

    jdbc.update("""
        update knowledge_page set deleted_at = null, deleted_by = null, updated_at = now(), version = version + 1
        where id in (:ids)
        """, Map.of("ids", ids));
    audit.log(space.getOrganizationId(), user, "knowledge", "knowledge.page.restore", "knowledge_page", pageId,
        "success");
    return pageDetail(user, pageId);
  }

  public PageResult<RecycleEntry> recycleBin(CurrentUser user, UUID organizationId, UUID spaceId, int page,
      int size) {
    user.require(organizationId, Perm.KNOWLEDGE_DELETE);
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), 100);
    Map<String, Object> params = new HashMap<>();
    params.put("orgId", organizationId);
    StringBuilder where = new StringBuilder(" where organization_id = :orgId and deleted_at is not null");
    if (spaceId != null) {
      where.append(" and space_id = :spaceId");
      params.put("spaceId", spaceId);
    }
    Long total = jdbc.queryForObject("select count(*) from knowledge_page" + where, params, Long.class);
    params.put("limit", safeSize);
    params.put("offset", safePage * safeSize);
    List<RecycleEntry> items = jdbc.query("""
        select id, space_id, parent_page_id, title, status, deleted_by, deleted_at
        from knowledge_page""" + where + " order by deleted_at desc, title asc limit :limit offset :offset",
        params, (rs, i) -> new RecycleEntry(rs.getObject("id", UUID.class),
            rs.getObject("space_id", UUID.class), rs.getObject("parent_page_id", UUID.class),
            rs.getString("title"), rs.getString("status"), rs.getObject("deleted_by", UUID.class),
            rs.getTimestamp("deleted_at").toInstant()));
    return PageResult.of(items, total == null ? 0 : total, safePage, safeSize);
  }

  /* ===================== 版本 ===================== */

  public List<VersionSummary> versionHistory(CurrentUser user, UUID pageId) {
    requireVersionAccess(user, pageId);
    return versions.findByPageIdOrderByVersionNoDesc(pageId).stream()
        .map(v -> new VersionSummary(v.getVersionNo(), v.getTitle(), v.getStatus(), v.getChangeNote(),
            v.getContent() == null ? 0 : v.getContent().length(), v.getCreatedBy(), v.getCreatedAt()))
        .toList();
  }

  public VersionDetail versionDetail(CurrentUser user, UUID pageId, int versionNo) {
    requireVersionAccess(user, pageId);
    KnowledgePageVersion version = versions.findByPageIdAndVersionNo(pageId, versionNo)
        .orElseThrow(() -> ApiException.notFound("页面版本不存在"));
    return new VersionDetail(version.getVersionNo(), version.getTitle(), version.getContent(),
        labelsFromJson(version.getLabels()), version.getStatus(), version.getChangeNote(), version.getCreatedBy(),
        version.getCreatedAt());
  }

  /**
   * 版本历史权限：未删除页面按页面可见性判定；已删除页面（回收站）需要 knowledge.delete，
   * 保证软删除后页面查不到但版本与审计仍可追溯。
   */
  private void requireVersionAccess(CurrentUser user, UUID pageId) {
    KnowledgePage page = pages.findById(pageId).orElseThrow(() -> ApiException.notFound("知识页面不存在"));
    if (page.getDeletedAt() == null) {
      requirePageView(user, pageId);
      return;
    }
    user.require(page.getOrganizationId(), Perm.KNOWLEDGE_DELETE);
  }

  /* ===================== 搜索 ===================== */

  public PageResult<SearchHit> search(CurrentUser user, UUID organizationId, String keyword, UUID spaceId, int page,
      int size) {
    user.require(organizationId, Perm.KNOWLEDGE_VIEW);
    String kw = requireText(keyword, "搜索关键词不能为空").trim();
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), 100);
    Map<String, Object> params = new HashMap<>();
    params.put("orgId", organizationId);
    params.put("userId", user.id());
    params.put("all", user.can(organizationId, Perm.KNOWLEDGE_PUBLISH));
    params.put("kw", "%" + kw.toLowerCase() + "%");
    StringBuilder where = new StringBuilder("""
        from knowledge_page p join knowledge_space s on s.id = p.space_id
        where p.organization_id = :orgId and p.deleted_at is null and s.deleted_at is null
          and (:all = true or s.visibility = 'organization' or s.created_by = :userId)
          and (lower(p.title) like :kw or lower(p.content) like :kw)
        """);
    if (spaceId != null) {
      where.append(" and p.space_id = :spaceId");
      params.put("spaceId", spaceId);
    }
    Long total = jdbc.queryForObject("select count(*) " + where, params, Long.class);
    params.put("limit", safeSize);
    params.put("offset", safePage * safeSize);
    List<SearchHit> items = jdbc.query("""
        select p.id, p.space_id, s.name as space_name, p.parent_page_id, p.title, p.status, p.updated_at,
               left(p.content, 200) as snippet
        """ + where + " order by p.updated_at desc limit :limit offset :offset", params,
        (rs, i) -> new SearchHit(rs.getObject("id", UUID.class), rs.getObject("space_id", UUID.class),
            rs.getString("space_name"), rs.getObject("parent_page_id", UUID.class), rs.getString("title"),
            snippet(rs.getString("snippet"), kw), rs.getString("status"),
            rs.getTimestamp("updated_at").toInstant()));
    return PageResult.of(items, total == null ? 0 : total, safePage, safeSize);
  }

  private static String snippet(String content, String keyword) {
    if (content == null || content.isBlank()) return "";
    String flat = content.replaceAll("\\s+", " ").trim();
    int index = flat.toLowerCase().indexOf(keyword.toLowerCase());
    if (index < 0) return flat.length() <= 160 ? flat : flat.substring(0, 160) + "…";
    int start = Math.max(0, index - 60);
    int end = Math.min(flat.length(), index + keyword.length() + 100);
    return (start > 0 ? "…" : "") + flat.substring(start, end) + (end < flat.length() ? "…" : "");
  }

  /* ===================== 内部工具 ===================== */

  /** 要求当前用户能看到该空间（含私有空间可见性）。 */
  public KnowledgeSpace requireSpaceView(CurrentUser user, UUID spaceId) {
    KnowledgeSpace space = spaces.findByIdAndDeletedAtIsNull(spaceId)
        .orElseThrow(() -> ApiException.notFound("知识空间不存在"));
    user.require(space.getOrganizationId(), Perm.KNOWLEDGE_VIEW);
    ensureSpaceVisible(user, space);
    return space;
  }

  /** 要求当前用户能看到该页面（页面已删除时按不存在处理）。 */
  public KnowledgePage requirePageView(CurrentUser user, UUID pageId) {
    KnowledgePage page = pages.findByIdAndDeletedAtIsNull(pageId)
        .orElseThrow(() -> ApiException.notFound("知识页面不存在"));
    user.require(page.getOrganizationId(), Perm.KNOWLEDGE_VIEW);
    KnowledgeSpace space = spaces.findByIdAndDeletedAtIsNull(page.getSpaceId())
        .orElseThrow(() -> ApiException.notFound("知识空间不存在"));
    ensureSpaceVisible(user, space);
    return page;
  }

  private void ensureSpaceVisible(CurrentUser user, KnowledgeSpace space) {
    if (!"private".equals(space.getVisibility())) return;
    boolean creator = space.getCreatedBy().equals(user.id());
    if (!creator && !user.can(space.getOrganizationId(), Perm.KNOWLEDGE_PUBLISH)) {
      throw ApiException.forbidden("私有知识空间仅创建者或有发布权限的用户可见");
    }
  }

  private enum Scope { ACTIVE, DELETED }

  private List<UUID> subtreeIds(UUID rootId, Scope scope) {
    String filter = switch (scope) {
      case ACTIVE -> " where deleted_at is null";
      case DELETED -> " where deleted_at is not null";
    };
    return jdbc.queryForList("""
        with recursive sub as (
          select id, deleted_at, parent_page_id from knowledge_page where id = :root
          union all
          select p.id, p.deleted_at, p.parent_page_id from knowledge_page p join sub on p.parent_page_id = sub.id
        )
        select id from sub
        """ + filter, Map.of("root", rootId), UUID.class);
  }

  /** 同一删除批次（同一 deleted_at 时间戳）的子树 id，用于整批恢复。 */
  private List<UUID> subtreeIdsByStamp(UUID rootId) {
    return jdbc.queryForList("""
        with recursive sub as (
          select id, deleted_at, parent_page_id from knowledge_page where id = :root
          union all
          select p.id, p.deleted_at, p.parent_page_id from knowledge_page p join sub on p.parent_page_id = sub.id
        )
        select id from sub
        where deleted_at = (select deleted_at from knowledge_page where id = :root)
        """, Map.of("root", rootId), UUID.class);
  }

  private PageSummary mapSummary(java.sql.ResultSet rs) throws java.sql.SQLException {
    return new PageSummary(rs.getObject("id", UUID.class), rs.getObject("space_id", UUID.class),
        rs.getObject("parent_page_id", UUID.class), rs.getString("title"), labelsFromJson(rs.getString("labels")),
        rs.getString("status"), rs.getInt("content_version"),
        rs.getObject("published_version") == null ? null : rs.getInt("published_version"),
        rs.getInt("sort_order"), rs.getObject("created_by", UUID.class), rs.getObject("updated_by", UUID.class),
        rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("updated_at").toInstant());
  }

  private PageDetail toDetail(KnowledgePage page) {
    return new PageDetail(page.getId(), page.getSpaceId(), page.getParentPageId(), page.getTitle(),
        page.getContent() == null ? "" : page.getContent(), labelsFromJson(page.getLabels()), page.getStatus(),
        page.getContentVersion(), page.getPublishedVersion(), page.getSortOrder(), page.getCreatedBy(),
        page.getUpdatedBy(), page.getCreatedAt(), page.getUpdatedAt());
  }

  private String normalizeVisibility(Object visibility) {
    String vis = visibility == null || String.valueOf(visibility).isBlank()
        ? "organization" : String.valueOf(visibility).trim();
    if (!VISIBILITIES.contains(vis)) throw validation("visibility 只能是 organization 或 private");
    return vis;
  }

  private static String requireText(Object value, String message) {
    String text = value == null ? "" : String.valueOf(value).trim();
    if (text.isEmpty()) throw validation(message);
    return text;
  }

  private static ApiException validation(String message) {
    return new ApiException(ErrorCode.VALIDATION_FAILED, message);
  }

  private static int intValue(Object value, int fallback) {
    if (value == null) return fallback;
    if (value instanceof Number number) return number.intValue();
    try {
      return Integer.parseInt(String.valueOf(value).trim());
    } catch (NumberFormatException e) {
      throw validation("数值格式非法：" + value);
    }
  }

  private static List<String> stringList(Object value) {
    if (value == null) return List.of();
    if (value instanceof List<?> list) {
      return list.stream().filter(Objects::nonNull).map(String::valueOf).map(String::trim)
          .filter(item -> !item.isEmpty()).toList();
    }
    if (value instanceof String text) {
      return text.isBlank() ? List.of() : List.of(text.trim());
    }
    throw validation("labels 必须是字符串数组");
  }

  private String labelsToJson(List<String> labels) {
    if (labels == null) return null;
    List<String> cleaned = labels.stream().filter(Objects::nonNull).map(String::trim)
        .filter(item -> !item.isEmpty()).distinct().toList();
    try {
      return mapper.writeValueAsString(cleaned);
    } catch (Exception e) {
      throw validation("labels 序列化失败");
    }
  }

  private List<String> labelsFromJson(String json) {
    if (json == null || json.isBlank()) return List.of();
    try {
      List<String> parsed = mapper.readValue(json, new TypeReference<List<String>>() {});
      return parsed == null ? List.of() : parsed;
    } catch (Exception e) {
      // labels 由服务端写入，解析失败按无标签处理，不影响主流程
      return List.of();
    }
  }
}
