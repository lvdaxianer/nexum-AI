package com.nexum.workos.okr;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.Perm;
import com.nexum.workos.service.AuditService;
import java.math.BigDecimal;
import java.time.Instant;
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
 * 目标与 OKR 领域服务。
 *
 * <p>所有读写都强制 organization_id 边界；周期锁定后目标与关键结果默认只读，只有具备
 * goal.score 权限的更正操作可以携带 correction=true 修改，并写入审计日志。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@Service
public class OkrService {
  private static final Map<String, Set<String>> CYCLE_TRANSITIONS = Map.of(
      "draft", Set.of("open", "archived"),
      "open", Set.of("locked", "archived"),
      "locked", Set.of("scoring", "archived"),
      "scoring", Set.of("review", "archived"),
      "review", Set.of("archived"),
      "archived", Set.of());

  private static final Map<String, Set<String>> GOAL_TRANSITIONS = Map.of(
      "draft", Set.of("active", "archived"),
      "active", Set.of("at_risk", "achieved", "missed", "archived"),
      "at_risk", Set.of("active", "achieved", "missed", "archived"),
      "achieved", Set.of("archived"),
      "missed", Set.of("archived"),
      "archived", Set.of());

  private static final int MAX_DEPTH = 5;

  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;
  private final ObjectMapper json;

  public OkrService(NamedParameterJdbcTemplate jdbc, AuditService audit, ObjectMapper json) {
    this.jdbc = jdbc;
    this.audit = audit;
    this.json = json;
  }

  @Transactional
  public Map<String, Object> createCycle(CurrentUser user, UUID orgId, String name, String periodType,
      LocalDate startDate, LocalDate endDate) {
    user.require(orgId, Perm.GOAL_CREATE);
    if (name == null || name.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "周期名称不能为空");
    if (startDate == null || endDate == null || endDate.isBefore(startDate)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "周期起止日期不合法");
    }
    UUID id = jdbc.queryForObject("""
        insert into okr_cycle (organization_id, name, period_type, start_date, end_date, created_by)
        values (:orgId, :name, :periodType, :startDate, :endDate, :userId)
        returning id
        """, Map.of("orgId", orgId, "name", name.trim(), "periodType", normalizePeriod(periodType),
        "startDate", startDate, "endDate", endDate, "userId", user.id()), UUID.class);
    audit.log(orgId, user, "goal", "cycle.create", "okr_cycle", id, "success");
    return cycle(orgId, id);
  }

  public List<Map<String, Object>> listCycles(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.GOAL_VIEW);
    return jdbc.queryForList("""
        select c.id, c.name, c.period_type as "periodType", c.start_date as "startDate",
               c.end_date as "endDate", c.status, c.locked_at as "lockedAt",
               (select count(*) from goal g where g.cycle_id = c.id and g.deleted_at is null) as "goalCount"
          from okr_cycle c
         where c.organization_id = :orgId and c.deleted_at is null
         order by c.start_date desc
        """, Map.of("orgId", orgId));
  }

  @Transactional
  public Map<String, Object> updateCycleStatus(CurrentUser user, UUID orgId, UUID cycleId, String status,
      String comment) {
    user.require(orgId, Perm.GOAL_UPDATE);
    Map<String, Object> current = cycle(orgId, cycleId);
    String from = String.valueOf(current.get("status"));
    String target = status == null ? "" : status.trim();
    if (!CYCLE_TRANSITIONS.getOrDefault(from, Set.of()).contains(target)) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "周期不能从 " + from + " 变更为 " + target);
    }
    jdbc.update("""
        update okr_cycle set status = :status, locked_at = case when :status in ('locked', 'scoring') then now() else locked_at end,
               updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, Map.of("status", target, "id", cycleId, "orgId", orgId));
    audit.log(orgId, user, "goal", "cycle.status." + target, "okr_cycle", cycleId, "success");
    return cycle(orgId, cycleId);
  }

  @Transactional
  public Map<String, Object> createGoal(CurrentUser user, UUID orgId, UUID cycleId, UUID parentGoalId, String title,
      String description, String level, UUID ownerId, String visibility, String priority, LocalDate startDate,
      LocalDate endDate, BigDecimal budget, String riskLevel) {
    user.require(orgId, Perm.GOAL_CREATE);
    if (title == null || title.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "目标标题不能为空");
    if (cycleId != null) {
      cycle(orgId, cycleId);
      requireEditable(user, orgId, cycleId, false);
    }
    if (parentGoalId != null) {
      requireAssignableParent(orgId, null, parentGoalId, cycleId);
    }
    requireMember(orgId, ownerId);
    UUID id = jdbc.queryForObject("""
        insert into goal (organization_id, cycle_id, parent_goal_id, title, description, level, owner_id,
                          visibility, priority, start_date, end_date, budget, risk_level, created_by)
        values (:orgId, :cycleId, :parentGoalId, :title, :description, :level, :ownerId,
                :visibility, :priority, :startDate, :endDate, :budget, :riskLevel, :userId)
        returning id
        """, params("orgId", orgId, "cycleId", cycleId, "parentGoalId", parentGoalId, "title", title.trim(),
        "description", description, "level", normalizeLevel(level), "ownerId", ownerId,
        "visibility", visibility == null ? "organization" : visibility,
        "priority", priority == null ? "medium" : priority, "startDate", startDate, "endDate", endDate,
        "budget", budget, "riskLevel", riskLevel, "userId", user.id()), UUID.class);
    audit.log(orgId, user, "goal", "goal.create", "goal", id, "success");
    return goalDetail(user, orgId, id);
  }

  public PageResult<Map<String, Object>> listGoals(CurrentUser user, UUID orgId, UUID cycleId, String level,
      UUID ownerId, String keyword, int page, int size) {
    user.require(orgId, Perm.GOAL_VIEW);
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), 100);
    Map<String, Object> params = params("orgId", orgId, "cycleId", cycleId, "level", level, "ownerId", ownerId,
        "keyword", keyword == null || keyword.isBlank() ? null : "%" + keyword.trim().toLowerCase() + "%");
    String where = """
        where g.organization_id = :orgId and g.deleted_at is null
          and (cast(:cycleId as uuid) is null or g.cycle_id = cast(:cycleId as uuid))
          and (cast(:level as varchar) is null or g.level = cast(:level as varchar))
          and (cast(:ownerId as uuid) is null or g.owner_id = cast(:ownerId as uuid))
          and (cast(:keyword as varchar) is null or lower(g.title) like cast(:keyword as varchar))
        """;
    Long total = jdbc.queryForObject("select count(*) from goal g " + where, params, Long.class);
    params.put("limit", safeSize);
    params.put("offset", safePage * safeSize);
    List<Map<String, Object>> items = jdbc.queryForList("""
        select g.id, g.cycle_id as "cycleId", g.parent_goal_id as "parentGoalId", g.title, g.description,
               g.level, g.owner_id as "ownerId", u.nickname as "ownerName", g.visibility, g.priority, g.status,
               g.progress::float8 as progress, g.budget, g.risk_level as "riskLevel",
               g.start_date as "startDate", g.end_date as "endDate", g.version,
               (select count(*) from key_result k where k.goal_id = g.id and k.deleted_at is null) as "keyResultCount"
          from goal g left join users u on u.id = g.owner_id
        """ + where + " order by g.created_at desc limit :limit offset :offset", params);
    return PageResult.of(items, total == null ? 0 : total, safePage, safeSize);
  }

  public Map<String, Object> goalDetail(CurrentUser user, UUID orgId, UUID goalId) {
    user.require(orgId, Perm.GOAL_VIEW);
    Map<String, Object> goal = goal(orgId, goalId);
    UUID cycleId = (UUID) goal.get("cycleId");
    goal.put("cycleStatus", cycleId == null ? null : cycle(orgId, cycleId).get("status"));
    goal.put("keyResults", jdbc.queryForList("""
        select k.id, k.title, k.metric_type as "metricType", k.start_value as "startValue",
               k.target_value as "targetValue", k.current_value as "currentValue", k.unit, k.trend,
               k.confidence, k.weight, k.linked_task_id as "linkedTaskId", k.linked_project_id as "linkedProjectId",
               k.version
          from key_result k where k.goal_id = :goalId and k.deleted_at is null order by k.created_at asc
        """, Map.of("goalId", goalId)));
    goal.put("children", jdbc.queryForList("""
        select g.id, g.title, g.status, g.progress::float8 as progress
          from goal g where g.parent_goal_id = :goalId and g.deleted_at is null order by g.created_at asc
        """, Map.of("goalId", goalId)));
    goal.put("checkIns", jdbc.queryForList("""
        select c.id, c.summary, c.confidence, c.risks, c.actions, c.created_at as "createdAt", u.nickname as "actorName"
          from goal_check_in c left join users u on u.id = c.actor_id
         where c.goal_id = :goalId order by c.created_at desc limit 20
        """, Map.of("goalId", goalId)));
    goal.put("scores", jdbc.queryForList("""
        select s.id, s.score::float8 as score, s.comment, s.created_at as "createdAt", u.nickname as "reviewerName"
          from goal_score s left join users u on u.id = s.reviewer_id
         where s.goal_id = :goalId order by s.created_at desc limit 20
        """, Map.of("goalId", goalId)));
    return goal;
  }

  @Transactional
  public Map<String, Object> updateGoal(CurrentUser user, UUID orgId, UUID goalId, Map<String, Object> patch) {
    user.require(orgId, Perm.GOAL_UPDATE);
    Map<String, Object> goal = goal(orgId, goalId);
    UUID cycleId = (UUID) goal.get("cycleId");
    boolean correction = Boolean.parseBoolean(String.valueOf(patch.getOrDefault("correction", "false")));
    requireEditable(user, orgId, cycleId, correction);

    Map<String, Object> updates = new LinkedHashMap<>();
    if (patch.containsKey("title")) {
      String title = String.valueOf(patch.get("title")).trim();
      if (title.isEmpty()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "目标标题不能为空");
      updates.put("title", title);
    }
    if (patch.containsKey("description")) updates.put("description", patch.get("description"));
    if (patch.containsKey("priority")) updates.put("priority", String.valueOf(patch.get("priority")));
    if (patch.containsKey("riskLevel")) updates.put("risk_level", patch.get("riskLevel"));
    if (patch.containsKey("ownerId")) {
      UUID ownerId = toUuid(patch.get("ownerId"));
      requireMember(orgId, ownerId);
      updates.put("owner_id", ownerId);
    }
    if (patch.containsKey("startDate")) updates.put("start_date", toDate(patch.get("startDate")));
    if (patch.containsKey("endDate")) updates.put("end_date", toDate(patch.get("endDate")));
    if (patch.containsKey("parentGoalId")) {
      UUID parentId = toUuid(patch.get("parentGoalId"));
      requireAssignableParent(orgId, goalId, parentId, cycleId);
      updates.put("parent_goal_id", parentId);
    }
    if (patch.containsKey("status")) {
      String target = String.valueOf(patch.get("status"));
      String from = String.valueOf(goal.get("status"));
      if (!GOAL_TRANSITIONS.getOrDefault(from, Set.of()).contains(target)) {
        throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "目标不能从 " + from + " 变更为 " + target);
      }
      updates.put("status", target);
    }
    if (patch.containsKey("progress")) {
      BigDecimal progress = new BigDecimal(String.valueOf(patch.get("progress")));
      if (progress.compareTo(BigDecimal.ZERO) < 0 || progress.compareTo(BigDecimal.valueOf(100)) > 0) {
        throw new ApiException(ErrorCode.VALIDATION_FAILED, "进度必须在 0-100 之间");
      }
      updates.put("progress", progress);
    }
    if (updates.isEmpty()) return goalDetail(user, orgId, goalId);

    List<String> sets = new ArrayList<>();
    updates.forEach((column, value) -> sets.add(column + " = :" + column));
    Map<String, Object> params = new HashMap<>(updates);
    params.put("id", goalId);
    params.put("orgId", orgId);
    params.put("version", patch.get("version") == null ? goal.get("version") : toLong(patch.get("version")));
    sets.add("updated_at = now()");
    sets.add("version = version + 1");
    int changed = jdbc.update("update goal set " + String.join(", ", sets)
        + " where id = :id and organization_id = :orgId and deleted_at is null and version = :version", params);
    if (changed == 0) {
      throw new ApiException(ErrorCode.CONFLICT, "目标已被其他操作修改，请刷新后重试");
    }
    recalcProgress(orgId, goalId, 0);
    audit.log(orgId, user, "goal", correction ? "goal.correction" : "goal.update", "goal", goalId, "success");
    return goalDetail(user, orgId, goalId);
  }

  @Transactional
  public void deleteGoal(CurrentUser user, UUID orgId, UUID goalId) {
    user.require(orgId, Perm.GOAL_DELETE);
    Map<String, Object> goal = goal(orgId, goalId);
    UUID cycleId = (UUID) goal.get("cycleId");
    requireEditable(user, orgId, cycleId, false);
    Long children = jdbc.queryForObject(
        "select count(*) from goal where parent_goal_id = :goalId and deleted_at is null", Map.of("goalId", goalId), Long.class);
    if (children != null && children > 0) {
      throw new ApiException(ErrorCode.CONFLICT, "目标存在子目标，请先迁移或删除子目标");
    }
    jdbc.update("update goal set deleted_at = now(), updated_at = now(), version = version + 1 where id = :id and organization_id = :orgId",
        Map.of("id", goalId, "orgId", orgId));
    audit.log(orgId, user, "goal", "goal.delete", "goal", goalId, "success");
  }

  public List<Map<String, Object>> goalTree(CurrentUser user, UUID orgId, UUID cycleId) {
    user.require(orgId, Perm.GOAL_VIEW);
    Map<String, Object> params = params("orgId", orgId, "cycleId", cycleId);
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select g.id, g.parent_goal_id as "parentGoalId", g.title, g.level, g.status,
               g.progress::float8 as progress, g.priority, u.nickname as "ownerName"
          from goal g left join users u on u.id = g.owner_id
         where g.organization_id = :orgId and g.deleted_at is null
           and (:cycleId is null or g.cycle_id = :cycleId)
         order by g.created_at asc
        """, params);
    Map<UUID, Map<String, Object>> indexed = new LinkedHashMap<>();
    for (Map<String, Object> row : rows) {
      row.put("children", new ArrayList<Map<String, Object>>());
      indexed.put((UUID) row.get("id"), row);
    }
    List<Map<String, Object>> roots = new ArrayList<>();
    for (Map<String, Object> row : indexed.values()) {
      UUID parentId = (UUID) row.get("parentGoalId");
      Map<String, Object> parent = parentId == null ? null : indexed.get(parentId);
      if (parent == null) roots.add(row);
      else {
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> children = (List<Map<String, Object>>) parent.get("children");
        children.add(row);
      }
    }
    return roots;
  }

  @Transactional
  public Map<String, Object> createKeyResult(CurrentUser user, UUID orgId, UUID goalId, String title,
      String metricType, BigDecimal startValue, BigDecimal targetValue, BigDecimal currentValue, String unit,
      String trend, Integer confidence, BigDecimal weight, UUID linkedTaskId, UUID linkedProjectId) {
    user.require(orgId, Perm.GOAL_UPDATE);
    Map<String, Object> goal = goal(orgId, goalId);
    requireEditable(user, orgId, (UUID) goal.get("cycleId"), false);
    if (title == null || title.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "关键结果标题不能为空");
    String metric = normalizeMetric(metricType);
    requireWeight(weight);
    if (linkedTaskId != null) requireTask(orgId, linkedTaskId);
    if (linkedProjectId != null) requireProject(orgId, linkedProjectId);
    UUID id = jdbc.queryForObject("""
        insert into key_result (organization_id, goal_id, title, metric_type, start_value, target_value,
                                current_value, unit, trend, confidence, weight, linked_task_id, linked_project_id)
        values (:orgId, :goalId, :title, :metricType, :startValue, :targetValue, :currentValue, :unit, :trend,
                :confidence, :weight, :linkedTaskId, :linkedProjectId)
        returning id
        """, params("orgId", orgId, "goalId", goalId, "title", title.trim(), "metricType", metric,
        "startValue", startValue == null ? BigDecimal.ZERO : startValue,
        "targetValue", targetValue == null ? BigDecimal.valueOf(100) : targetValue,
        "currentValue", currentValue == null ? BigDecimal.ZERO : currentValue,
        "unit", unit, "trend", trend == null ? "up" : trend,
        "confidence", confidence == null ? 70 : confidence,
        "weight", weight == null ? BigDecimal.ONE : weight,
        "linkedTaskId", linkedTaskId, "linkedProjectId", linkedProjectId), UUID.class);
    recalcProgress(orgId, goalId, 0);
    audit.log(orgId, user, "goal", "kr.create", "key_result", id, "success");
    return jdbc.queryForMap("""
        select k.id, k.goal_id as "goalId", k.title, k.metric_type as "metricType",
               k.start_value as "startValue", k.target_value as "targetValue", k.current_value as "currentValue",
               k.unit, k.trend, k.confidence, k.weight, k.version
          from key_result k where k.id = :id
        """, Map.of("id", id));
  }

  @Transactional
  public Map<String, Object> updateKeyResultProgress(CurrentUser user, UUID orgId, UUID keyResultId,
      BigDecimal currentValue, String note) {
    user.require(orgId, Perm.GOAL_UPDATE);
    if (currentValue == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, "currentValue 不能为空");
    Map<String, Object> kr = jdbc.queryForMap("""
        select k.id, k.goal_id as "goalId", k.current_value as "currentValue", k.version
          from key_result k where k.id = :id and k.organization_id = :orgId and k.deleted_at is null
        """, Map.of("id", keyResultId, "orgId", orgId));
    UUID goalId = (UUID) kr.get("goalId");
    Map<String, Object> goal = goal(orgId, goalId);
    requireEditable(user, orgId, (UUID) goal.get("cycleId"), false);
    BigDecimal previous = (BigDecimal) kr.get("currentValue");
    jdbc.update("update key_result set current_value = :value, updated_at = now(), version = version + 1 where id = :id",
        Map.of("value", currentValue, "id", keyResultId));
    jdbc.update("""
        insert into key_result_update (organization_id, key_result_id, previous_value, new_value, note, actor_id)
        values (:orgId, :krId, :previous, :value, :note, :actorId)
        """, params("orgId", orgId, "krId", keyResultId, "previous", previous, "value", currentValue, "note", note,
        "actorId", user.id()));
    recalcProgress(orgId, goalId, 0);
    audit.log(orgId, user, "goal", "kr.progress", "key_result", keyResultId, "success");
    Map<String, Object> result = new LinkedHashMap<>(kr);
    result.put("previousValue", previous);
    result.put("currentValue", currentValue);
    result.put("updates", jdbc.queryForList("""
        select previous_value as "previousValue", new_value as "newValue", note, created_at as "createdAt"
          from key_result_update where key_result_id = :id order by created_at desc limit 10
        """, Map.of("id", keyResultId)));
    return result;
  }

  @Transactional
  public Map<String, Object> checkIn(CurrentUser user, UUID orgId, UUID goalId, String summary, Integer confidence,
      String risks, String actions) {
    user.require(orgId, Perm.GOAL_UPDATE);
    Map<String, Object> goal = goal(orgId, goalId);
    requireEditable(user, orgId, (UUID) goal.get("cycleId"), false);
    if (summary == null || summary.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "检查总结不能为空");
    UUID id = jdbc.queryForObject("""
        insert into goal_check_in (organization_id, goal_id, summary, confidence, risks, actions, actor_id)
        values (:orgId, :goalId, :summary, :confidence, :risks, :actions, :actorId) returning id
        """, params("orgId", orgId, "goalId", goalId, "summary", summary, "confidence", confidence == null ? 70 : confidence,
        "risks", risks, "actions", actions, "actorId", user.id()), UUID.class);
    audit.log(orgId, user, "goal", "goal.check_in", "goal", goalId, "success");
    return jdbc.queryForMap("""
        select id, goal_id as "goalId", summary, confidence, risks, actions, created_at as "createdAt"
          from goal_check_in where id = :id
        """, Map.of("id", id));
  }

  @Transactional
  public Map<String, Object> score(CurrentUser user, UUID orgId, UUID goalId, BigDecimal score, String comment) {
    user.require(orgId, Perm.GOAL_SCORE);
    Map<String, Object> goal = goal(orgId, goalId);
    UUID cycleId = (UUID) goal.get("cycleId");
    if (cycleId == null) throw new ApiException(ErrorCode.CONFLICT, "目标未关联周期，不能评分");
    String cycleStatus = String.valueOf(cycle(orgId, cycleId).get("status"));
    if (!Set.of("locked", "scoring", "review").contains(cycleStatus)) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "周期未进入评分阶段");
    }
    if (score == null || score.compareTo(BigDecimal.ZERO) < 0 || score.compareTo(BigDecimal.valueOf(100)) > 0) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "评分必须在 0-100 之间");
    }
    UUID id = jdbc.queryForObject("""
        insert into goal_score (organization_id, goal_id, score, comment, reviewer_id)
        values (:orgId, :goalId, :score, :comment, :reviewerId) returning id
        """, params("orgId", orgId, "goalId", goalId, "score", score, "comment", comment,
        "reviewerId", user.id()), UUID.class);
    audit.log(orgId, user, "goal", "goal.score", "goal", goalId, "success");
    return jdbc.queryForMap("""
        select id, goal_id as "goalId", score::float8 as score, comment, created_at as "createdAt"
          from goal_score where id = :id
        """, Map.of("id", id));
  }

  @Transactional
  public Map<String, Object> review(CurrentUser user, UUID orgId, UUID goalId, Map<String, Object> body) {
    user.require(orgId, Perm.GOAL_UPDATE);
    Map<String, Object> goal = goal(orgId, goalId);
    UUID cycleId = (UUID) goal.get("cycleId");
    if (cycleId == null) throw new ApiException(ErrorCode.CONFLICT, "目标未关联周期，不能复盘");
    String cycleStatus = String.valueOf(cycle(orgId, cycleId).get("status"));
    if (!Set.of("review", "scoring").contains(cycleStatus)) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "周期未进入复盘阶段");
    }
    String content;
    try {
      content = json.writeValueAsString(body);
    } catch (JsonProcessingException e) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "复盘内容无法序列化");
    }
    jdbc.update("""
        update goal set review_json = :content, reviewed_at = now(), updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, Map.of("content", content, "id", goalId, "orgId", orgId));
    audit.log(orgId, user, "goal", "goal.review", "goal", goalId, "success");
    Map<String, Object> result = new LinkedHashMap<>(goal(orgId, goalId));
    result.put("review", body);
    return result;
  }

  private void recalcProgress(UUID orgId, UUID goalId, int depth) {
    if (depth > MAX_DEPTH) return;
    Map<String, Object> params = Map.of("goalId", goalId);
    BigDecimal kr = jdbc.queryForObject("""
        select sum(k.weight * case
                 when k.metric_type in ('numeric', 'percent') then
                   case when k.target_value = k.start_value then
                     case when k.current_value >= k.target_value then 100 else 0 end
                   else greatest(0, least(100, (k.current_value - k.start_value) / (k.target_value - k.start_value) * 100)) end
                 when k.metric_type = 'binary' then case when k.current_value >= 1 then 100 else 0 end
                 when k.metric_type = 'milestone' then
                   case when k.linked_task_id is not null and exists (
                     select 1 from tasks t where t.id = k.linked_task_id and t.status = 'done' and t.deleted_at is null
                   ) then 100 else 0 end
                 when k.metric_type = 'score' then greatest(0, least(100, k.current_value / 5 * 100))
               end) / nullif(sum(k.weight), 0)
          from key_result k where k.goal_id = :goalId and k.deleted_at is null
        """, params, BigDecimal.class);
    BigDecimal child = jdbc.queryForObject("""
        select avg(progress) from goal where parent_goal_id = :goalId and deleted_at is null
        """, params, BigDecimal.class);
    BigDecimal progress = kr != null ? kr : child;
    if (progress == null) progress = child;
    if (progress == null) return;
    jdbc.update("update goal set progress = :progress, updated_at = now() where id = :goalId and deleted_at is null",
        Map.of("progress", progress.max(BigDecimal.ZERO).min(BigDecimal.valueOf(100)), "goalId", goalId));
    UUID parent = jdbc.queryForObject(
        "select parent_goal_id from goal where id = :goalId", params, UUID.class);
    if (parent != null) recalcProgress(orgId, parent, depth + 1);
  }

  private Map<String, Object> cycle(UUID orgId, UUID cycleId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select id, name, period_type as "periodType", start_date as "startDate", end_date as "endDate",
               status, locked_at as "lockedAt", version
          from okr_cycle where id = :id and organization_id = :orgId and deleted_at is null
        """, Map.of("id", cycleId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("周期不存在");
    return rows.get(0);
  }

  private Map<String, Object> goal(UUID orgId, UUID goalId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select g.id, g.cycle_id as "cycleId", g.parent_goal_id as "parentGoalId", g.title, g.description,
               g.level, g.owner_id as "ownerId", g.visibility, g.priority, g.status,
               g.progress::float8 as progress, g.budget, g.risk_level as "riskLevel",
               g.start_date as "startDate", g.end_date as "endDate", g.review_json as "reviewJson",
               g.reviewed_at as "reviewedAt", g.version, g.created_at as "createdAt"
          from goal g where g.id = :id and g.organization_id = :orgId and g.deleted_at is null
        """, Map.of("id", goalId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("目标不存在");
    return rows.get(0);
  }

  private void requireEditable(CurrentUser user, UUID orgId, UUID cycleId, boolean correction) {
    if (cycleId == null) return;
    String status = String.valueOf(cycle(orgId, cycleId).get("status"));
    if (!Set.of("locked", "scoring", "review", "archived").contains(status)) return;
    if (!correction) throw new ApiException(ErrorCode.CONFLICT, "周期已锁定，禁止修改目标");
    user.require(orgId, Perm.GOAL_SCORE);
  }

  private void requireAssignableParent(UUID orgId, UUID goalId, UUID parentId, UUID cycleId) {
    if (parentId == null) return;
    if (parentId.equals(goalId)) throw new ApiException(ErrorCode.CIRCULAR_REFERENCE, "目标不能以自身作为父目标");
    Map<String, Object> parent = goal(orgId, parentId);
    UUID parentCycle = (UUID) parent.get("cycleId");
    if (cycleId != null && parentCycle != null && !cycleId.equals(parentCycle)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "父子目标必须属于同一周期");
    }
    if (goalId != null) {
      Long cycle = jdbc.queryForObject("""
          with recursive ancestors as (
            select id, parent_goal_id from goal where id = :parentId
            union all
            select g.id, g.parent_goal_id from goal g join ancestors a on g.id = a.parent_goal_id
          )
          select count(*) from ancestors where id = :goalId
          """, Map.of("parentId", parentId, "goalId", goalId), Long.class);
      if (cycle != null && cycle > 0) throw new ApiException(ErrorCode.CIRCULAR_REFERENCE, "目标父子关系形成循环");
    }
    Integer depth = jdbc.queryForObject("""
        with recursive chain as (
          select id, parent_goal_id, 1 depth from goal where id = :parentId
          union all
          select g.id, g.parent_goal_id, c.depth + 1 from goal g join chain c on g.id = c.parent_goal_id
        )
        select coalesce(max(depth), 0) from chain
        """, Map.of("parentId", parentId), Integer.class);
    if (depth != null && goalId == null && depth >= MAX_DEPTH) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "目标层级不能超过 " + MAX_DEPTH + " 层");
    }
  }

  private void requireMember(UUID orgId, UUID userId) {
    if (userId == null) return;
    Long count = jdbc.queryForObject("""
        select count(*) from organization_members
         where organization_id = :orgId and user_id = :userId and deleted_at is null and status = 'active'
        """, Map.of("orgId", orgId, "userId", userId), Long.class);
    if (count == null || count == 0) throw new ApiException(ErrorCode.VALIDATION_FAILED, "目标负责人不是该组织成员");
  }

  private void requireTask(UUID orgId, UUID taskId) {
    Long count = jdbc.queryForObject("""
        select count(*) from tasks where id = :id and organization_id = :orgId and deleted_at is null
        """, Map.of("id", taskId, "orgId", orgId), Long.class);
    if (count == null || count == 0) throw new ApiException(ErrorCode.VALIDATION_FAILED, "关联任务不存在或不属于该组织");
  }

  private void requireProject(UUID orgId, UUID projectId) {
    Long count = jdbc.queryForObject("""
        select count(*) from projects where id = :id and organization_id = :orgId and deleted_at is null
        """, Map.of("id", projectId, "orgId", orgId), Long.class);
    if (count == null || count == 0) throw new ApiException(ErrorCode.VALIDATION_FAILED, "关联项目不存在或不属于该组织");
  }

  private static void requireWeight(BigDecimal weight) {
    if (weight != null && weight.compareTo(BigDecimal.ZERO) <= 0) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "关键结果权重必须大于 0");
    }
  }

  private static String normalizePeriod(String value) {
    String period = value == null ? "quarter" : value.trim();
    if (!Set.of("quarter", "half", "year", "month", "custom").contains(period)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知周期类型：" + period);
    }
    return period;
  }

  private static String normalizeLevel(String value) {
    String level = value == null ? "team" : value.trim();
    if (!Set.of("platform", "organization", "department", "team", "project", "personal", "temporary").contains(level)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知目标层级：" + level);
    }
    return level;
  }

  private static String normalizeMetric(String value) {
    String metric = value == null ? "numeric" : value.trim();
    if (!Set.of("numeric", "percent", "binary", "milestone", "score").contains(metric)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知关键结果类型：" + metric);
    }
    return metric;
  }

  private static UUID toUuid(Object value) {
    if (value == null || String.valueOf(value).isBlank()) return null;
    return UUID.fromString(String.valueOf(value));
  }

  private static LocalDate toDate(Object value) {
    if (value == null || String.valueOf(value).isBlank()) return null;
    return LocalDate.parse(String.valueOf(value));
  }

  private static long toLong(Object value) {
    return Long.parseLong(String.valueOf(value));
  }

  private static Map<String, Object> params(Object... pairs) {
    Map<String, Object> map = new HashMap<>();
    for (int i = 0; i < pairs.length; i += 2) map.put(String.valueOf(pairs[i]), pairs[i + 1]);
    return map;
  }

  /** 供 Controller 复用时间戳类型。 */
  public static Instant now() {
    return Instant.now();
  }
}
