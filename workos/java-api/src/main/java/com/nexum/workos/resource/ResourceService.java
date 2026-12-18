package com.nexum.workos.resource;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.Perm;
import com.nexum.workos.service.AuditService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 工时、容量、资源分配与成本领域服务。
 *
 * <p>工时状态机为 draft → submitted → approved / rejected，驳回后允许修改重提；
 * 已批准工时不可直接删除，只能通过冲销记录更正。日/周工时上限来自 system_configs，
 * 超限必须填写原因。所有读写强制 organization_id 边界。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@Service
public class ResourceService {
  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;

  public ResourceService(NamedParameterJdbcTemplate jdbc, AuditService audit) {
    this.jdbc = jdbc;
    this.audit = audit;
  }

  @Transactional
  public Map<String, Object> createWorklog(CurrentUser user, UUID orgId, UUID projectId, UUID taskId,
      LocalDate workDate, Integer minutes, String description, String workType, String costCenter, Boolean billable,
      String overflowReason, String idempotencyKey) {
    user.require(orgId, Perm.WORKLOG_CREATE);
    if (projectId == null || workDate == null || minutes == null || minutes <= 0 || minutes > 1440) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "项目、日期和 1-1440 分钟的工时为必填项");
    }
    requireProject(orgId, projectId);
    if (taskId != null) requireTask(orgId, projectId, taskId);
    if (idempotencyKey != null && !idempotencyKey.isBlank()) {
      List<UUID> existing = jdbc.queryForList("""
          select id from worklog where organization_id = :orgId and idempotency_key = :key and deleted_at is null
          """, Map.of("orgId", orgId, "key", idempotencyKey.trim()), UUID.class);
      if (!existing.isEmpty()) return worklog(orgId, existing.get(0));
    }
    if (workDate.isAfter(LocalDate.now()) && !user.can(orgId, Perm.WORKLOG_APPROVE)) {
      throw new ApiException(ErrorCode.FORBIDDEN, "没有补录未来日期工时的权限");
    }
    int dailyLimit = configInt("worklog.daily_limit_minutes", 600);
    int weeklyLimit = configInt("worklog.weekly_limit_minutes", 3000);
    int dayTotal = sumMinutes(orgId, user.id(), workDate, null);
    int weekTotal = sumMinutes(orgId, user.id(), null, workDate);
    boolean overflow = dayTotal + minutes > dailyLimit || weekTotal + minutes > weeklyLimit;
    if (overflow && (overflowReason == null || overflowReason.isBlank())) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "超过日/周工时上限，必须填写 overflowReason");
    }
    UUID id = jdbc.queryForObject("""
        insert into worklog (organization_id, project_id, task_id, user_id, work_date, minutes, description,
                             work_type, cost_center, billable, overflow_reason, idempotency_key)
        values (:orgId, :projectId, :taskId, :userId, :workDate, :minutes, :description, :workType,
                :costCenter, :billable, :overflowReason, :idempotencyKey)
        returning id
        """, params("orgId", orgId, "projectId", projectId, "taskId", taskId, "userId", user.id(),
        "workDate", workDate, "minutes", minutes, "description", description,
        "workType", workType == null ? "task" : workType, "costCenter", costCenter,
        "billable", billable == null || billable, "overflowReason", overflowReason,
        "idempotencyKey", idempotencyKey), UUID.class);
    audit.log(orgId, user, "worklog", "worklog.create", "worklog", id, "success");
    return worklog(orgId, id);
  }

  public PageResult<Map<String, Object>> listWorklogs(CurrentUser user, UUID orgId, UUID projectId, UUID userId,
      String status, LocalDate from, LocalDate to, int page, int size) {
    user.require(orgId, Perm.WORKLOG_VIEW);
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), 100);
    // 普通成员只能查看自己的工时，具备审批权限才能查看他人
    UUID effectiveUser = user.can(orgId, Perm.WORKLOG_APPROVE) ? userId : user.id();
    Map<String, Object> params = params("orgId", orgId, "projectId", projectId, "userId", effectiveUser,
        "status", status, "from", from, "to", to);
    String where = """
        where w.organization_id = :orgId and w.deleted_at is null
          and (cast(:projectId as uuid) is null or w.project_id = cast(:projectId as uuid))
          and (cast(:userId as uuid) is null or w.user_id = cast(:userId as uuid))
          and (cast(:status as varchar) is null or w.status = cast(:status as varchar))
          and (cast(:from as date) is null or w.work_date >= cast(:from as date))
          and (cast(:to as date) is null or w.work_date <= cast(:to as date))
        """;
    Long total = jdbc.queryForObject("select count(*) from worklog w " + where, params, Long.class);
    params.put("limit", safeSize);
    params.put("offset", safePage * safeSize);
    List<Map<String, Object>> items = jdbc.queryForList("""
        select w.id, w.project_id as "projectId", p.name as "projectName", w.task_id as "taskId",
               w.user_id as "userId", u.nickname as "userName", w.work_date as "workDate", w.minutes,
               w.description, w.work_type as "workType", w.cost_center as "costCenter", w.billable,
               w.status, w.overflow_reason as "overflowReason", w.is_reversal as "isReversal",
               w.reversal_of as "reversalOf", w.version
          from worklog w
          join projects p on p.id = w.project_id
          join users u on u.id = w.user_id
        """ + where + " order by w.work_date desc, w.created_at desc limit :limit offset :offset", params);
    return PageResult.of(items, total == null ? 0 : total, safePage, safeSize);
  }

  @Transactional
  public Map<String, Object> submit(CurrentUser user, UUID orgId, List<UUID> ids) {
    user.require(orgId, Perm.WORKLOG_CREATE);
    if (ids == null || ids.isEmpty()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "ids 不能为空");
    boolean approve = user.can(orgId, Perm.WORKLOG_APPROVE);
    int submitted = 0;
    for (UUID id : ids) {
      Map<String, Object> log = worklog(orgId, id);
      if (!approve && !user.id().equals(log.get("userId"))) {
        throw new ApiException(ErrorCode.FORBIDDEN, "不能提交他人的工时");
      }
      String status = String.valueOf(log.get("status"));
      if (!Set.of("draft", "rejected").contains(status)) {
        throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "工时 " + id + " 处于 " + status + "，不能提交");
      }
      jdbc.update("""
          update worklog set status = 'submitted', updated_at = now(), version = version + 1
           where id = :id and organization_id = :orgId and deleted_at is null
          """, Map.of("id", id, "orgId", orgId));
      submitted++;
    }
    audit.log(orgId, user, "worklog", "worklog.submit", "worklog", String.join(",", ids.stream().map(UUID::toString).toList()), "success");
    return Map.of("submitted", submitted);
  }

  @Transactional
  public Map<String, Object> approve(CurrentUser user, UUID orgId, UUID worklogId, String decision, String comment) {
    user.require(orgId, Perm.WORKLOG_APPROVE);
    Map<String, Object> log = worklog(orgId, worklogId);
    String status = String.valueOf(log.get("status"));
    String normalized = "approve".equals(decision) ? "approve" : "reject".equals(decision) ? "reject" : "";
    if (normalized.isEmpty()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "decision 只能是 approve 或 reject");
    if (status.equals("approved") || status.equals("rejected")) {
      return log;
    }
    if (!"submitted".equals(status)) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "只有已提交工时可以审批，当前状态：" + status);
    }
    if ("reject".equals(normalized) && (comment == null || comment.isBlank())) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "驳回必须填写意见");
    }
    jdbc.update("""
        update worklog set status = :status, approved_by = :actor, approved_at = now(),
               updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("status", "approve".equals(normalized) ? "approved" : "rejected",
        "actor", user.id(), "id", worklogId, "orgId", orgId));
    jdbc.update("""
        insert into worklog_approval (organization_id, worklog_id, decision, comment, actor_id)
        values (:orgId, :worklogId, :decision, :comment, :actorId)
        """, params("orgId", orgId, "worklogId", worklogId, "decision", normalized, "comment", comment,
        "actorId", user.id()));
    audit.log(orgId, user, "worklog", "worklog." + normalized, "worklog", worklogId, "success");
    return worklog(orgId, worklogId);
  }

  @Transactional
  public Map<String, Object> reverse(CurrentUser user, UUID orgId, UUID worklogId, String reason) {
    user.require(orgId, Perm.WORKLOG_APPROVE);
    Map<String, Object> log = worklog(orgId, worklogId);
    if (!"approved".equals(log.get("status"))) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "只有已批准工时可以冲销");
    }
    UUID reversalId = jdbc.queryForObject("""
        insert into worklog (organization_id, project_id, task_id, user_id, work_date, minutes, description,
                             work_type, status, is_reversal, reversal_of, approved_by, approved_at)
        values (:orgId, :projectId, :taskId, :userId, :workDate, :minutes, :description,
                'reversal', 'approved', true, :reversalOf, :actor, now())
        returning id
        """, params("orgId", orgId, "projectId", log.get("projectId"), "taskId", log.get("taskId"),
        "userId", log.get("userId"), "workDate", log.get("workDate"),
        "minutes", -Math.abs(((Number) log.get("minutes")).intValue()),
        "description", reason == null ? "冲销工时" : reason, "reversalOf", worklogId, "actor", user.id()), UUID.class);
    jdbc.update("update worklog set status = 'reversed', updated_at = now(), version = version + 1 where id = :id and organization_id = :orgId",
        Map.of("id", worklogId, "orgId", orgId));
    audit.log(orgId, user, "worklog", "worklog.reverse", "worklog", worklogId, "success");
    return worklog(orgId, reversalId);
  }

  @Transactional
  public Map<String, Object> createAllocation(CurrentUser user, UUID orgId, UUID userId, UUID projectId,
      LocalDate startDate, LocalDate endDate, Integer plannedMinutes, String role) {
    user.require(orgId, Perm.CAPACITY_MANAGE);
    if (userId == null || projectId == null || startDate == null || endDate == null
        || plannedMinutes == null || plannedMinutes <= 0) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "资源分配参数不完整");
    }
    if (endDate.isBefore(startDate)) throw new ApiException(ErrorCode.VALIDATION_FAILED, "结束日期不能早于开始日期");
    requireMember(orgId, userId);
    requireProject(orgId, projectId);
    UUID id = jdbc.queryForObject("""
        insert into resource_allocation (organization_id, user_id, project_id, start_date, end_date, planned_minutes, role)
        values (:orgId, :userId, :projectId, :startDate, :endDate, :plannedMinutes, :role)
        returning id
        """, params("orgId", orgId, "userId", userId, "projectId", projectId, "startDate", startDate,
        "endDate", endDate, "plannedMinutes", plannedMinutes, "role", role), UUID.class);
    audit.log(orgId, user, "resource", "allocation.create", "resource_allocation", id, "success");
    return allocation(orgId, id);
  }

  @Transactional
  public Map<String, Object> updateAllocation(CurrentUser user, UUID orgId, UUID allocationId,
      Map<String, Object> patch) {
    user.require(orgId, Perm.CAPACITY_MANAGE);
    Map<String, Object> current = allocation(orgId, allocationId);
    Map<String, Object> updates = new HashMap<>();
    if (patch.containsKey("plannedMinutes")) {
      int minutes = ((Number) patch.get("plannedMinutes")).intValue();
      if (minutes <= 0) throw new ApiException(ErrorCode.VALIDATION_FAILED, "计划分钟必须大于 0");
      updates.put("planned_minutes", minutes);
    }
    if (patch.containsKey("startDate")) updates.put("start_date", LocalDate.parse(String.valueOf(patch.get("startDate"))));
    if (patch.containsKey("endDate")) updates.put("end_date", LocalDate.parse(String.valueOf(patch.get("endDate"))));
    if (patch.containsKey("status")) updates.put("status", String.valueOf(patch.get("status")));
    if (updates.isEmpty()) return current;
    updates.put("id", allocationId);
    updates.put("orgId", orgId);
    updates.put("version", patch.get("version") == null ? current.get("version") : ((Number) patch.get("version")).longValue());
    List<String> sets = new ArrayList<>();
    updates.forEach((column, value) -> {
      if (!Set.of("id", "orgId", "version").contains(column)) sets.add(column + " = :" + column);
    });
    sets.add("updated_at = now()");
    sets.add("version = version + 1");
    int changed = jdbc.update("update resource_allocation set " + String.join(", ", sets)
        + " where id = :id and organization_id = :orgId and deleted_at is null and version = :version", updates);
    if (changed == 0) throw new ApiException(ErrorCode.CONFLICT, "资源分配已被修改，请刷新后重试");
    audit.log(orgId, user, "resource", "allocation.update", "resource_allocation", allocationId, "success");
    return allocation(orgId, allocationId);
  }

  public List<Map<String, Object>> listAllocations(CurrentUser user, UUID orgId, UUID projectId, UUID userId) {
    user.require(orgId, Perm.CAPACITY_VIEW);
    return jdbc.queryForList("""
        select a.id, a.user_id as "userId", u.nickname as "userName", a.project_id as "projectId",
               p.name as "projectName", a.start_date as "startDate", a.end_date as "endDate",
               a.planned_minutes as "plannedMinutes", a.role, a.status, a.version
          from resource_allocation a
          join users u on u.id = a.user_id
          join projects p on p.id = a.project_id
         where a.organization_id = :orgId and a.deleted_at is null
           and (cast(:projectId as uuid) is null or a.project_id = cast(:projectId as uuid))
           and (cast(:userId as uuid) is null or a.user_id = cast(:userId as uuid))
         order by a.start_date asc
        """, params("orgId", orgId, "projectId", projectId, "userId", userId));
  }

  public Map<String, Object> capacity(CurrentUser user, UUID orgId, LocalDate from, LocalDate to, UUID teamId) {
    user.require(orgId, Perm.CAPACITY_VIEW);
    if (from == null || to == null || to.isBefore(from)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "容量查询需要合法的起止日期");
    }
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select m.user_id as "userId", u.nickname as "userName",
               coalesce((select c.workday_minutes from resource_capacity c
                          where c.organization_id = :orgId and c.user_id = m.user_id and c.deleted_at is null
                            and c.effective_from <= :to and (c.effective_to is null or c.effective_to >= :from)
                          order by c.effective_from desc limit 1), 480) as "workdayMinutes",
               coalesce((select c.availability_pct from resource_capacity c
                          where c.organization_id = :orgId and c.user_id = m.user_id and c.deleted_at is null
                            and c.effective_from <= :to and (c.effective_to is null or c.effective_to >= :from)
                          order by c.effective_from desc limit 1), 100) as "availabilityPct",
               (select count(*) from generate_series(cast(:from as date), cast(:to as date), interval '1 day') d
                 where extract(isodow from d) < 6) as "workdays",
               coalesce((select sum(a.planned_minutes) from resource_allocation a
                          where a.organization_id = :orgId and a.user_id = m.user_id and a.deleted_at is null
                            and a.status <> 'cancelled' and a.start_date <= :to and a.end_date >= :from), 0) as "allocatedMinutes"
          from organization_members m
          join users u on u.id = m.user_id
         where m.organization_id = :orgId and m.deleted_at is null and m.status = 'active'
           and (cast(:teamId as uuid) is null or exists (
             select 1 from team_members tm where tm.team_id = cast(:teamId as uuid) and tm.user_id = m.user_id
           ))
         order by u.nickname asc
        """, params("orgId", orgId, "from", from, "to", to, "teamId", teamId));
    List<Map<String, Object>> members = new ArrayList<>();
    int overloaded = 0;
    for (Map<String, Object> row : rows) {
      int workdays = ((Number) row.get("workdays")).intValue();
      int workdayMinutes = ((Number) row.get("workdayMinutes")).intValue();
      BigDecimal pct = (BigDecimal) row.get("availabilityPct");
      long capacityMinutes = Math.round(workdays * workdayMinutes * (pct.doubleValue() / 100.0));
      long allocated = ((Number) row.get("allocatedMinutes")).longValue();
      BigDecimal utilization = capacityMinutes == 0 ? BigDecimal.ZERO
          : BigDecimal.valueOf(allocated).multiply(BigDecimal.valueOf(100))
              .divide(BigDecimal.valueOf(capacityMinutes), 2, RoundingMode.HALF_UP);
      boolean over = allocated > capacityMinutes;
      if (over) overloaded++;
      Map<String, Object> member = new HashMap<>(row);
      member.put("capacityMinutes", capacityMinutes);
      member.put("allocatedMinutes", allocated);
      member.put("utilization", utilization);
      member.put("overloaded", over);
      members.add(member);
    }
    return Map.of("from", from, "to", to, "members", members, "overloadedCount", overloaded);
  }

  public Map<String, Object> projectCost(CurrentUser user, UUID orgId, UUID projectId) {
    user.require(orgId, Perm.WORKLOG_VIEW);
    requireProject(orgId, projectId);
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select coalesce(sum(w.minutes), 0) as "minutes",
               coalesce(sum(case when r.hourly_rate is null then 0 else (w.minutes / 60.0) * r.hourly_rate end), 0) as "cost",
               count(*) as "entries",
               coalesce(max(r.currency), 'CNY') as "currency"
          from worklog w
          left join lateral (
            select rc.hourly_rate, rc.currency from rate_card rc
             where rc.organization_id = w.organization_id and rc.user_id = w.user_id
               and rc.effective_from <= w.work_date and rc.deleted_at is null
             order by rc.effective_from desc limit 1
          ) r on true
         where w.organization_id = :orgId and w.project_id = :projectId
           and w.status = 'approved' and w.deleted_at is null
        """, Map.of("orgId", orgId, "projectId", projectId));
    Map<String, Object> row = rows.isEmpty() ? Map.of() : rows.get(0);
    BigDecimal minutes = row.get("minutes") == null ? BigDecimal.ZERO : new BigDecimal(String.valueOf(row.get("minutes")));
    Map<String, Object> result = new HashMap<>(row);
    result.put("hours", minutes.divide(BigDecimal.valueOf(60), 2, RoundingMode.HALF_UP));
    result.put("projectId", projectId);
    return result;
  }

  @Transactional
  public Map<String, Object> createRateCard(CurrentUser user, UUID orgId, UUID userId, UUID teamId,
      BigDecimal hourlyRate, String currency, LocalDate effectiveFrom) {
    user.require(orgId, Perm.CAPACITY_MANAGE);
    if (hourlyRate == null || hourlyRate.compareTo(BigDecimal.ZERO) < 0) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "费率必须大于等于 0");
    }
    if (userId == null && teamId == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, "费率必须绑定用户或团队");
    if (userId != null) requireMember(orgId, userId);
    UUID id = jdbc.queryForObject("""
        insert into rate_card (organization_id, user_id, team_id, hourly_rate, currency, effective_from)
        values (:orgId, :userId, :teamId, :rate, :currency, :effectiveFrom) returning id
        """, params("orgId", orgId, "userId", userId, "teamId", teamId, "rate", hourlyRate,
        "currency", currency == null ? "CNY" : currency,
        "effectiveFrom", effectiveFrom == null ? LocalDate.now() : effectiveFrom), UUID.class);
    audit.log(orgId, user, "resource", "rate_card.create", "rate_card", id, "success");
    return jdbc.queryForMap("""
        select id, user_id as "userId", team_id as "teamId", hourly_rate as "hourlyRate",
               currency, effective_from as "effectiveFrom"
          from rate_card where id = :id
        """, Map.of("id", id));
  }

  private Map<String, Object> worklog(UUID orgId, UUID id) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select id, project_id as "projectId", task_id as "taskId", user_id as "userId",
               work_date as "workDate", minutes, description, work_type as "workType",
               cost_center as "costCenter", billable, status, overflow_reason as "overflowReason",
               is_reversal as "isReversal", reversal_of as "reversalOf", approved_by as "approvedBy",
               approved_at as "approvedAt", version
          from worklog where id = :id and organization_id = :orgId and deleted_at is null
        """, Map.of("id", id, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("工时记录不存在");
    return rows.get(0);
  }

  private Map<String, Object> allocation(UUID orgId, UUID id) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select id, user_id as "userId", project_id as "projectId", start_date as "startDate",
               end_date as "endDate", planned_minutes as "plannedMinutes", role, status, version
          from resource_allocation where id = :id and organization_id = :orgId and deleted_at is null
        """, Map.of("id", id, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("资源分配不存在");
    return rows.get(0);
  }

  private int sumMinutes(UUID orgId, UUID userId, LocalDate day, LocalDate weekAnchor) {
    Map<String, Object> params = params("orgId", orgId, "userId", userId, "day", day, "week", weekAnchor);
    Integer total = jdbc.queryForObject("""
        select coalesce(sum(minutes), 0) from worklog
         where organization_id = :orgId and user_id = :userId and deleted_at is null
           and status in ('draft', 'submitted', 'approved')
           and (cast(:day as date) is null or work_date = cast(:day as date))
           and (cast(:week as date) is null or date_trunc('week', work_date) = date_trunc('week', cast(:week as date)))
        """, params, Integer.class);
    return total == null ? 0 : total;
  }

  private int configInt(String key, int fallback) {
    List<String> values = jdbc.queryForList("select value from system_configs where key = :key",
        Map.of("key", key), String.class);
    if (values.isEmpty()) return fallback;
    try {
      return Integer.parseInt(values.get(0));
    } catch (NumberFormatException e) {
      return fallback;
    }
  }

  private void requireMember(UUID orgId, UUID userId) {
    Long count = jdbc.queryForObject("""
        select count(*) from organization_members
         where organization_id = :orgId and user_id = :userId and deleted_at is null and status = 'active'
        """, Map.of("orgId", orgId, "userId", userId), Long.class);
    if (count == null || count == 0) throw new ApiException(ErrorCode.VALIDATION_FAILED, "用户不是该组织成员");
  }

  private void requireProject(UUID orgId, UUID projectId) {
    Long count = jdbc.queryForObject("""
        select count(*) from projects where id = :id and organization_id = :orgId and deleted_at is null
        """, Map.of("id", projectId, "orgId", orgId), Long.class);
    if (count == null || count == 0) throw ApiException.notFound("项目不存在");
  }

  private void requireTask(UUID orgId, UUID projectId, UUID taskId) {
    Long count = jdbc.queryForObject("""
        select count(*) from tasks where id = :id and organization_id = :orgId and project_id = :projectId
           and deleted_at is null
        """, Map.of("id", taskId, "orgId", orgId, "projectId", projectId), Long.class);
    if (count == null || count == 0) throw new ApiException(ErrorCode.VALIDATION_FAILED, "任务不存在或不属于该项目");
  }

  private static Map<String, Object> params(Object... pairs) {
    Map<String, Object> map = new HashMap<>();
    for (int i = 0; i < pairs.length; i += 2) map.put(String.valueOf(pairs[i]), pairs[i + 1]);
    return map;
  }
}
