package com.nexum.workos.riskcompliance;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.Perm;
import com.nexum.workos.service.AuditService;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 风险登记册领域服务。
 *
 * <p>核心约束：</p>
 * <ul>
 *   <li>等级由 {@link RiskLevels} 依据概率 × 影响在后端计算，请求中即便携带等级也会被忽略；</li>
 *   <li>状态流转由 {@link #TRANSITIONS} 强制，非法流转抛 INVALID_STATE_TRANSITION；</li>
 *   <li>所有查询强制 organization_id 边界，跨组织按 ID 访问统一返回 NOT_FOUND；</li>
 *   <li>读操作需要 {@link Perm#RISK_VIEW}，写操作需要 {@link Perm#RISK_MANAGE}。</li>
 * </ul>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@Service
public class RiskService {
  /** 风险状态机：identified → assessing → treating → accepted|transferred|mitigated → closed，非 closed 均可 expired。 */
  static final Map<String, Set<String>> TRANSITIONS = Map.of(
      "identified", Set.of("assessing", "expired"),
      "assessing", Set.of("treating", "expired"),
      "treating", Set.of("accepted", "transferred", "mitigated", "expired"),
      "accepted", Set.of("closed", "expired"),
      "transferred", Set.of("closed", "expired"),
      "mitigated", Set.of("closed", "expired"),
      "closed", Set.of(),
      "expired", Set.of());

  static final Set<String> STATUSES = Set.of("identified", "assessing", "treating", "accepted", "transferred",
      "mitigated", "expired", "closed");

  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;

  public RiskService(NamedParameterJdbcTemplate jdbc, AuditService audit) {
    this.jdbc = jdbc;
    this.audit = audit;
  }

  /**
   * 创建风险，等级由概率与影响计算得出。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param code 组织内唯一编码
   * @param title 标题
   * @param description 描述
   * @param category 分类
   * @param probability 固有概率 1-5
   * @param impact 固有问题影响 1-5
   * @param residualProbability 剩余概率，缺省等于 probability
   * @param residualImpact 剩余影响，缺省等于 impact
   * @param ownerId 责任人
   * @param mitigation 缓解措施
   * @param contingency 应急方案
   * @param dueDate 到期日
   * @param linkedProjectId 关联项目
   * @param linkedGoalId 关联目标
   * @return 风险详情
   */
  @Transactional
  public Map<String, Object> createRisk(CurrentUser user, UUID orgId, String code, String title, String description,
      String category, Integer probability, Integer impact, Integer residualProbability, Integer residualImpact,
      UUID ownerId, String mitigation, String contingency, LocalDate dueDate, UUID linkedProjectId,
      UUID linkedGoalId) {
    user.require(orgId, Perm.RISK_MANAGE);
    String normalizedCode = RiskSupport.requireText(code, "风险编码", 64);
    String normalizedTitle = RiskSupport.requireText(title, "风险标题", 240);
    int inherentProbability = RiskSupport.scoreFactor(probability, "probability", 3);
    int inherentImpact = RiskSupport.scoreFactor(impact, "impact", 3);
    int residualP = RiskSupport.scoreFactor(residualProbability, "residualProbability", inherentProbability);
    int residualI = RiskSupport.scoreFactor(residualImpact, "residualImpact", inherentImpact);
    RiskSupport.requireMember(jdbc, orgId, ownerId, "风险责任人");
    if (linkedProjectId != null) requireProject(orgId, linkedProjectId);
    if (linkedGoalId != null) requireGoal(orgId, linkedGoalId);
    assertCodeAvailable(orgId, normalizedCode, null);

    UUID id = jdbc.queryForObject("""
        insert into risk (organization_id, code, title, description, category, probability, impact, inherent_level,
                          residual_probability, residual_impact, residual_level, owner_id, mitigation, contingency,
                          due_date, status, linked_project_id, linked_goal_id, created_by)
        values (:orgId, :code, :title, :description, :category, :probability, :impact, :inherentLevel,
                :residualProbability, :residualImpact, :residualLevel, :ownerId, :mitigation, :contingency,
                :dueDate, 'identified', :linkedProjectId, :linkedGoalId, :userId)
        returning id
        """, RiskSupport.params("orgId", orgId, "code", normalizedCode, "title", normalizedTitle,
        "description", RiskSupport.trimToNull(description),
        "category", category == null || category.isBlank() ? "operational" : category.trim(),
        "probability", inherentProbability, "impact", inherentImpact,
        "inherentLevel", RiskLevels.of(inherentProbability, inherentImpact),
        "residualProbability", residualP, "residualImpact", residualI,
        "residualLevel", RiskLevels.of(residualP, residualI), "ownerId", ownerId,
        "mitigation", mitigation, "contingency", contingency, "dueDate", dueDate,
        "linkedProjectId", linkedProjectId, "linkedGoalId", linkedGoalId, "userId", user.id()), UUID.class);
    recordStatus(orgId, id, null, "identified", "风险登记", user.id());
    audit.log(orgId, user, "risk", "risk.create", "risk", id, "success");
    return riskDetail(user, orgId, id);
  }

  /**
   * 分页查询风险登记册。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param status 状态过滤
   * @param level 等级过滤，命中固有等级或剩余等级
   * @param ownerId 责任人过滤
   * @param category 分类过滤
   * @param keyword 标题/编码模糊匹配
   * @param page 页码，从 0 开始
   * @param size 每页条数
   * @return 分页结果
   */
  public PageResult<Map<String, Object>> listRisks(CurrentUser user, UUID orgId, String status, String level,
      UUID ownerId, String category, String keyword, int page, int size) {
    user.require(orgId, Perm.RISK_VIEW);
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), 100);
    String keywordFilter = RiskSupport.trimToNull(keyword);
    Map<String, Object> params = RiskSupport.params("orgId", orgId, "status", RiskSupport.trimToNull(status),
        "level", RiskSupport.trimToNull(level), "ownerId", ownerId, "category", RiskSupport.trimToNull(category),
        "keyword", keywordFilter == null ? null : "%" + keywordFilter.toLowerCase() + "%");
    String where = """
        where r.organization_id = :orgId and r.deleted_at is null
          and (cast(:status as varchar) is null or r.status = cast(:status as varchar))
          and (cast(:level as varchar) is null or r.inherent_level = cast(:level as varchar)
               or r.residual_level = cast(:level as varchar))
          and (cast(:ownerId as uuid) is null or r.owner_id = cast(:ownerId as uuid))
          and (cast(:category as varchar) is null or r.category = cast(:category as varchar))
          and (cast(:keyword as varchar) is null or lower(r.title) like cast(:keyword as varchar)
               or lower(r.code) like cast(:keyword as varchar))
        """;
    Long total = jdbc.queryForObject("select count(*) from risk r " + where, params, Long.class);
    params.put("limit", safeSize);
    params.put("offset", safePage * safeSize);
    List<Map<String, Object>> items = jdbc.queryForList("""
        select r.id, r.code, r.title, r.category, r.probability, r.impact, r.inherent_level as "inherentLevel",
               (r.probability * r.impact) as "inherentScore",
               r.residual_probability as "residualProbability", r.residual_impact as "residualImpact",
               r.residual_level as "residualLevel", (r.residual_probability * r.residual_impact) as "residualScore",
               r.owner_id as "ownerId", u.nickname as "ownerName", r.status,
               to_char(r.due_date, 'YYYY-MM-DD') as "dueDate",
               (r.due_date is not null and r.due_date < current_date and r.status not in ('closed', 'expired'))
                 as "overdue",
               r.linked_project_id as "linkedProjectId", r.linked_goal_id as "linkedGoalId", r.version,
               (select count(*) from risk_control c
                 where c.risk_id = r.id and c.deleted_at is null) as "controlCount",
               (select count(*) from compliance_evidence e
                  join risk_control c2 on c2.id = e.control_id
                 where c2.risk_id = r.id and e.deleted_at is null) as "evidenceCount"
          from risk r left join users u on u.id = r.owner_id
        """ + where + " order by (r.probability * r.impact) desc, r.created_at desc limit :limit offset :offset",
        params);
    return PageResult.of(items, total == null ? 0 : total, safePage, safeSize);
  }

  /**
   * 风险详情，包含控制项与状态流转历史。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param riskId 风险 ID
   * @return 风险详情
   */
  public Map<String, Object> riskDetail(CurrentUser user, UUID orgId, UUID riskId) {
    user.require(orgId, Perm.RISK_VIEW);
    Map<String, Object> risk = risk(orgId, riskId);
    risk.put("controls", jdbc.queryForList("""
        select c.id, c.code, c.title, c.objective, c.frequency, c.owner_id as "ownerId",
               c.reviewer_id as "reviewerId", c.evidence_type as "evidenceType",
               to_char(c.effective_from, 'YYYY-MM-DD') as "effectiveFrom",
               to_char(c.effective_to, 'YYYY-MM-DD') as "effectiveTo", c.status, c.version,
               (select count(*) from compliance_evidence e
                 where e.control_id = c.id and e.deleted_at is null) as "evidenceCount"
          from risk_control c
         where c.risk_id = :riskId and c.organization_id = :orgId and c.deleted_at is null
         order by c.created_at asc
        """, RiskSupport.params("riskId", riskId, "orgId", orgId)));
    risk.put("statusHistory", jdbc.queryForList("""
        select h.id, h.from_status as "fromStatus", h.to_status as "toStatus", h.comment,
               h.created_at as "createdAt", u.nickname as "actorName"
          from risk_status_history h left join users u on u.id = h.actor_id
         where h.risk_id = :riskId
         order by h.created_at desc limit 50
        """, RiskSupport.params("riskId", riskId)));
    return risk;
  }

  /**
   * 更新风险。概率/影响变化时后端重算固有等级与剩余等级；状态走同一套状态机。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param riskId 风险 ID
   * @param patch 待更新字段
   * @return 风险详情
   */
  @Transactional
  public Map<String, Object> updateRisk(CurrentUser user, UUID orgId, UUID riskId, Map<String, Object> patch) {
    user.require(orgId, Perm.RISK_MANAGE);
    Map<String, Object> current = riskRow(orgId, riskId);

    Map<String, Object> updates = new LinkedHashMap<>();
    if (patch.containsKey("code")) {
      String code = RiskSupport.requireText(patch.get("code"), "风险编码", 64);
      assertCodeAvailable(orgId, code, riskId);
      updates.put("code", code);
    }
    if (patch.containsKey("title")) {
      updates.put("title", RiskSupport.requireText(patch.get("title"), "风险标题", 240));
    }
    if (patch.containsKey("description")) updates.put("description", RiskSupport.trimToNull(patch.get("description")));
    if (patch.containsKey("category")) {
      updates.put("category", RiskSupport.requireText(patch.get("category"), "风险分类", 32));
    }
    int probability = patch.containsKey("probability")
        ? RiskSupport.scoreFactor(RiskSupport.toInt(patch.get("probability"), "probability"), "probability", 3)
        : ((Number) current.get("probability")).intValue();
    int impact = patch.containsKey("impact")
        ? RiskSupport.scoreFactor(RiskSupport.toInt(patch.get("impact"), "impact"), "impact", 3)
        : ((Number) current.get("impact")).intValue();
    int residualProbability = patch.containsKey("residualProbability")
        ? RiskSupport.scoreFactor(RiskSupport.toInt(patch.get("residualProbability"), "residualProbability"),
            "residualProbability", probability)
        : ((Number) current.get("residual_probability")).intValue();
    int residualImpact = patch.containsKey("residualImpact")
        ? RiskSupport.scoreFactor(RiskSupport.toInt(patch.get("residualImpact"), "residualImpact"),
            "residualImpact", impact)
        : ((Number) current.get("residual_impact")).intValue();
    updates.put("probability", probability);
    updates.put("impact", impact);
    updates.put("residual_probability", residualProbability);
    updates.put("residual_impact", residualImpact);
    // 等级永远由后端推导，请求中的 inherentLevel / residualLevel 一律忽略
    updates.put("inherent_level", RiskLevels.of(probability, impact));
    updates.put("residual_level", RiskLevels.of(residualProbability, residualImpact));
    if (patch.containsKey("ownerId")) {
      UUID ownerId = RiskSupport.toUuid(patch.get("ownerId"));
      RiskSupport.requireMember(jdbc, orgId, ownerId, "风险责任人");
      updates.put("owner_id", ownerId);
    }
    if (patch.containsKey("mitigation")) updates.put("mitigation", RiskSupport.trimToNull(patch.get("mitigation")));
    if (patch.containsKey("contingency")) updates.put("contingency", RiskSupport.trimToNull(patch.get("contingency")));
    if (patch.containsKey("dueDate")) updates.put("due_date", RiskSupport.toDate(patch.get("dueDate")));
    if (patch.containsKey("linkedProjectId")) {
      UUID projectId = RiskSupport.toUuid(patch.get("linkedProjectId"));
      if (projectId != null) requireProject(orgId, projectId);
      updates.put("linked_project_id", projectId);
    }
    if (patch.containsKey("linkedGoalId")) {
      UUID goalId = RiskSupport.toUuid(patch.get("linkedGoalId"));
      if (goalId != null) requireGoal(orgId, goalId);
      updates.put("linked_goal_id", goalId);
    }

    String targetStatus = null;
    if (patch.containsKey("status")) {
      targetStatus = assertTransition(current, patch.get("status"));
      updates.put("status", targetStatus);
    }

    List<String> sets = new ArrayList<>();
    updates.forEach((column, value) -> sets.add(column + " = :" + column));
    sets.add("updated_at = now()");
    sets.add("version = version + 1");
    Map<String, Object> params = new HashMap<>(updates);
    params.put("id", riskId);
    params.put("orgId", orgId);
    Long expectedVersion = patch.get("version") == null
        ? ((Number) current.get("version")).longValue()
        : RiskSupport.toLong(patch.get("version"));
    params.put("version", expectedVersion);
    int changed = jdbc.update("update risk set " + String.join(", ", sets)
        + " where id = :id and organization_id = :orgId and deleted_at is null and version = :version", params);
    if (changed == 0) throw new ApiException(ErrorCode.CONFLICT, "风险已被其他操作修改，请刷新后重试");

    if (targetStatus != null) {
      recordStatus(orgId, riskId, String.valueOf(current.get("status")), targetStatus,
          RiskSupport.trimToNull(patch.get("comment")), user.id());
      audit.log(orgId, user, "risk", "risk.status." + targetStatus, "risk", riskId, "success");
    }
    audit.log(orgId, user, "risk", "risk.update", "risk", riskId, "success");
    return riskDetail(user, orgId, riskId);
  }

  /**
   * 状态流转。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param riskId 风险 ID
   * @param status 目标状态
   * @param comment 备注
   * @return 风险详情
   */
  @Transactional
  public Map<String, Object> changeStatus(CurrentUser user, UUID orgId, UUID riskId, String status, String comment) {
    user.require(orgId, Perm.RISK_MANAGE);
    Map<String, Object> current = riskRow(orgId, riskId);
    String from = String.valueOf(current.get("status"));
    String target = assertTransition(current, status);
    jdbc.update("""
        update risk set status = :status, updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, RiskSupport.params("status", target, "id", riskId, "orgId", orgId));
    recordStatus(orgId, riskId, from, target, RiskSupport.trimToNull(comment), user.id());
    audit.log(orgId, user, "risk", "risk.status." + target, "risk", riskId, "success");
    return riskDetail(user, orgId, riskId);
  }

  /**
   * 软删除风险，已闭环（关闭/过期）的风险不允许删除，避免丢失证据链。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param riskId 风险 ID
   */
  @Transactional
  public void deleteRisk(CurrentUser user, UUID orgId, UUID riskId) {
    user.require(orgId, Perm.RISK_MANAGE);
    Map<String, Object> current = riskRow(orgId, riskId);
    String status = String.valueOf(current.get("status"));
    if (Set.of("closed", "expired").contains(status)) {
      throw new ApiException(ErrorCode.CONFLICT, "风险已闭环，不允许删除");
    }
    jdbc.update("""
        update risk set deleted_at = now(), updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, RiskSupport.params("id", riskId, "orgId", orgId));
    audit.log(orgId, user, "risk", "risk.delete", "risk", riskId, "success");
  }

  /**
   * 读取组织内的风险原始行（内部字段为 snake_case），跨组织或不存在统一 NOT_FOUND。
   *
   * @param orgId 组织
   * @param riskId 风险 ID
   * @return 风险原始行
   */
  Map<String, Object> riskRow(UUID orgId, UUID riskId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select r.id, r.code, r.title, r.description, r.category, r.probability, r.impact,
               r.inherent_level, r.residual_probability, r.residual_impact, r.residual_level,
               r.owner_id, r.mitigation, r.contingency, to_char(r.due_date, 'YYYY-MM-DD') as due_date,
               r.status, r.linked_project_id, r.linked_goal_id, r.created_at, r.version
          from risk r
         where r.id = :id and r.organization_id = :orgId and r.deleted_at is null
        """, RiskSupport.params("id", riskId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("风险不存在");
    return rows.get(0);
  }

  /**
   * 组织内的风险对外视图，跨组织或不存在统一 NOT_FOUND。
   *
   * @param orgId 组织
   * @param riskId 风险 ID
   * @return 风险视图
   */
  public Map<String, Object> risk(UUID orgId, UUID riskId) {
    return view(riskRow(orgId, riskId));
  }

  /** 供控制项服务复用的风险存在性校验。 */
  void requireRisk(UUID orgId, UUID riskId) {
    Long count = jdbc.queryForObject("""
        select count(*) from risk where id = :id and organization_id = :orgId and deleted_at is null
        """, RiskSupport.params("id", riskId, "orgId", orgId), Long.class);
    if (count == null || count == 0) throw ApiException.notFound("风险不存在");
  }

  private Map<String, Object> view(Map<String, Object> row) {
    int probability = ((Number) row.get("probability")).intValue();
    int impact = ((Number) row.get("impact")).intValue();
    int residualProbability = ((Number) row.get("residual_probability")).intValue();
    int residualImpact = ((Number) row.get("residual_impact")).intValue();
    Map<String, Object> details = jdbc.queryForMap("""
        select u.nickname as "ownerName",
               (r.due_date is not null and r.due_date < current_date and r.status not in ('closed', 'expired'))
                 as "overdue"
          from risk r left join users u on u.id = r.owner_id
         where r.id = :id
        """, RiskSupport.params("id", row.get("id")));
    Map<String, Object> view = new LinkedHashMap<>();
    view.put("id", row.get("id"));
    view.put("code", row.get("code"));
    view.put("title", row.get("title"));
    view.put("description", row.get("description"));
    view.put("category", row.get("category"));
    view.put("probability", probability);
    view.put("impact", impact);
    view.put("inherentScore", probability * impact);
    view.put("inherentLevel", row.get("inherent_level"));
    view.put("residualProbability", residualProbability);
    view.put("residualImpact", residualImpact);
    view.put("residualScore", residualProbability * residualImpact);
    view.put("residualLevel", row.get("residual_level"));
    view.put("ownerId", row.get("owner_id"));
    view.put("ownerName", details.get("ownerName"));
    view.put("mitigation", row.get("mitigation"));
    view.put("contingency", row.get("contingency"));
    view.put("dueDate", row.get("due_date"));
    view.put("overdue", details.get("overdue"));
    view.put("status", row.get("status"));
    view.put("linkedProjectId", row.get("linked_project_id"));
    view.put("linkedGoalId", row.get("linked_goal_id"));
    view.put("createdAt", row.get("created_at"));
    view.put("version", row.get("version"));
    view.put("controlCount", jdbc.queryForObject("""
        select count(*) from risk_control where risk_id = :id and deleted_at is null
        """, RiskSupport.params("id", row.get("id")), Long.class));
    view.put("evidenceCount", jdbc.queryForObject("""
        select count(*) from compliance_evidence e join risk_control c on c.id = e.control_id
         where c.risk_id = :id and e.deleted_at is null
        """, RiskSupport.params("id", row.get("id")), Long.class));
    return view;
  }

  private String assertTransition(Map<String, Object> current, Object requested) {
    String from = String.valueOf(current.get("status"));
    String target = RiskSupport.trimToNull(requested);
    if (target == null || !STATUSES.contains(target)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知风险状态：" + requested);
    }
    if (!TRANSITIONS.getOrDefault(from, Set.of()).contains(target)) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "风险不能从 " + from + " 变更为 " + target);
    }
    return target;
  }

  private void recordStatus(UUID orgId, UUID riskId, String from, String to, String comment, UUID actorId) {
    jdbc.update("""
        insert into risk_status_history (organization_id, risk_id, from_status, to_status, comment, actor_id)
        values (:orgId, :riskId, :from, :to, :comment, :actorId)
        """, RiskSupport.params("orgId", orgId, "riskId", riskId, "from", from, "to", to, "comment", comment,
        "actorId", actorId));
  }

  private void assertCodeAvailable(UUID orgId, String code, UUID excludeId) {
    Long count = jdbc.queryForObject("""
        select count(*) from risk
         where organization_id = :orgId and lower(code) = lower(:code) and deleted_at is null
           and (cast(:excludeId as uuid) is null or id <> cast(:excludeId as uuid))
        """, RiskSupport.params("orgId", orgId, "code", code, "excludeId", excludeId), Long.class);
    if (count != null && count > 0) throw ApiException.duplicate("风险编码已存在：" + code);
  }

  private void requireProject(UUID orgId, UUID projectId) {
    Long count = jdbc.queryForObject("""
        select count(*) from projects where id = :id and organization_id = :orgId and deleted_at is null
        """, RiskSupport.params("id", projectId, "orgId", orgId), Long.class);
    if (count == null || count == 0) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "关联项目不存在或不属于该组织");
    }
  }

  private void requireGoal(UUID orgId, UUID goalId) {
    Long count = jdbc.queryForObject("""
        select count(*) from goal where id = :id and organization_id = :orgId and deleted_at is null
        """, RiskSupport.params("id", goalId, "orgId", orgId), Long.class);
    if (count == null || count == 0) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "关联目标不存在或不属于该组织");
    }
  }
}
