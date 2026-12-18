package com.nexum.workos.service;

import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.Perm;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * 交付运营摘要（SLA）服务。
 *
 * <p>所有指标都由固定数量的聚合 SQL 计算，不存在「先查列表再逐条查明细」的 N+1：项目级摘要 1 条、
 * 审批指标 1 条、吞吐 1 条、负责人分页 2 条（计数 + 聚合分页）。</p>
 *
 * <p>缓存策略：摘要结果按「项目 + 时间窗 + 分页参数」缓存 {@code workos.perf.ops-cache-ttl-ms}（默认 10s）。
 * 缓存键不含用户，但进入缓存前必须先通过项目权限校验，因此不会造成跨用户越权读取。写入后最多陈旧一个
 * TTL，运营看板可接受；需要强一致时可把 TTL 设为 0 关闭缓存。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Service
public class OpsService {
  private final ProjectService projects;
  private final NamedParameterJdbcTemplate jdbc;
  private final long cacheTtlMillis;
  private final Map<String, CacheEntry> cache = new java.util.concurrent.ConcurrentHashMap<>();

  /** 缓存条目 */
  private record CacheEntry(Object value, long expiresAt) {}

  /**
   * 构造运营服务。
   *
   * @param projects 项目服务
   * @param jdbc JDBC 模板
   * @param cacheTtlMillis 摘要缓存 TTL（毫秒）
   */
  public OpsService(ProjectService projects, NamedParameterJdbcTemplate jdbc,
      @Value("${workos.perf.ops-cache-ttl-ms:10000}") long cacheTtlMillis) {
    this.projects = projects;
    this.jdbc = jdbc;
    this.cacheTtlMillis = cacheTtlMillis;
  }

  /** 项目级 SLA 摘要 */
  public record Summary(long totalTasks, long openTasks, long doneTasks, long cancelledTasks, long overdueTasks,
      long dueSoonTasks, long blockedTasks, double avgBlockedHours, long createdInRange, long completedInRange,
      long approvalsInRange, long rejectedInRange, double avgApprovalHours, double failureRate,
      Instant from, Instant to) {}

  /** 负责人维度的分页行 */
  public record AssigneeRow(UUID assigneeId, String assigneeName, long openTasks, long overdueTasks,
      long doneInRange, double avgCycleHours) {}

  /**
   * 汇总项目运营摘要。
   *
   * @param user 当前用户
   * @param projectId 项目 ID
   * @param from 时间窗起点
   * @param to 时间窗终点
   * @param page 负责人分页页码
   * @param size 每页数量
   * @return 摘要 + 负责人分页
   */
  public OpsView summary(CurrentUser user, UUID projectId, Instant from, Instant to, int page, int size) {
    projects.requireProject(user, projectId, Perm.PROJECT_OPS_VIEW);
    String key = "ops|" + projectId + "|" + from + "|" + to + "|" + page + "|" + size;
    long now = System.currentTimeMillis();
    CacheEntry hit = cache.get(key);
    if (cacheTtlMillis > 0 && hit != null && hit.expiresAt() > now) return (OpsView) hit.value();
    OpsView view = compute(projectId, from, to, page, size);
    if (cacheTtlMillis > 0) {
      if (cache.size() > 5_000) cache.clear();
      cache.put(key, new CacheEntry(view, now + cacheTtlMillis));
    }
    return view;
  }

  private OpsView compute(UUID projectId, Instant from, Instant to, int page, int size) {
    Map<String, Object> params = new HashMap<>();
    params.put("projectId", projectId);
    params.put("from", Timestamp.from(from));
    params.put("to", Timestamp.from(to));

    Summary summary = jdbc.queryForObject("""
        select count(*) as total_tasks,
               count(*) filter (where status not in ('done','cancelled')) as open_tasks,
               count(*) filter (where status = 'done') as done_tasks,
               count(*) filter (where status = 'cancelled') as cancelled_tasks,
               count(*) filter (where due_at < now() and status not in ('done','cancelled')) as overdue_tasks,
               count(*) filter (where due_at >= now() and due_at < now() + interval '24 hours'
                                 and status not in ('done','cancelled')) as due_soon_tasks,
               count(*) filter (where status = 'blocked') as blocked_tasks,
               coalesce(avg(extract(epoch from (now() - blocked_since)) / 3600)
                        filter (where status = 'blocked' and blocked_since is not null), 0) as avg_blocked_hours,
               count(*) filter (where created_at >= :from and created_at < :to) as created_in_range
          from (
            select t.*, (select max(h.created_at) from task_status_history h
                          where h.task_id = t.id and h.to_status = 'blocked') as blocked_since
              from tasks t
             where t.project_id = :projectId and t.deleted_at is null
          ) x
        """, params, (rs, i) -> new Summary(rs.getLong("total_tasks"), rs.getLong("open_tasks"),
        rs.getLong("done_tasks"), rs.getLong("cancelled_tasks"), rs.getLong("overdue_tasks"),
        rs.getLong("due_soon_tasks"), rs.getLong("blocked_tasks"), rs.getDouble("avg_blocked_hours"),
        rs.getLong("created_in_range"), 0, 0, 0, 0, 0, from, to));

    long completed = count("""
        select count(*) from task_status_history
         where project_id = :projectId and to_status = 'done' and created_at >= :from and created_at < :to
        """, params);
    long approvals = count("""
        select count(*) from approval_records
         where project_id = :projectId and created_at >= :from and created_at < :to
        """, params);
    long rejected = count("""
        select count(*) from approval_records
         where project_id = :projectId and action = 'reject' and created_at >= :from and created_at < :to
        """, params);
    Double avgApproval = jdbc.queryForObject("""
        select coalesce(avg(duration_ms) / 3600000.0, 0) from approval_records
         where project_id = :projectId and created_at >= :from and created_at < :to and duration_ms is not null
        """, params, Double.class);
    double failureRate = approvals == 0 ? 0 : Math.round(rejected * 10000.0 / approvals) / 100.0;

    summary = new Summary(summary.totalTasks(), summary.openTasks(), summary.doneTasks(),
        summary.cancelledTasks(), summary.overdueTasks(), summary.dueSoonTasks(), summary.blockedTasks(),
        summary.avgBlockedHours(), summary.createdInRange(), completed, approvals, rejected,
        avgApproval == null ? 0 : avgApproval, failureRate, from, to);

    long assigneeTotal = count("""
        select count(distinct assignee_id) from tasks
         where project_id = :projectId and deleted_at is null and assignee_id is not null
        """, params);
    params.put("limit", size);
    params.put("offset", page * size);
    List<AssigneeRow> rows = jdbc.query("""
        select t.assignee_id, u.nickname as assignee_name,
               count(*) filter (where t.status not in ('done','cancelled')) as open_tasks,
               count(*) filter (where t.due_at < now() and t.status not in ('done','cancelled')) as overdue_tasks,
               count(*) filter (where t.status = 'done' and t.completed_at >= :from and t.completed_at < :to) as done_in_range,
               coalesce(avg(extract(epoch from (t.completed_at - t.created_at)) / 3600)
                        filter (where t.completed_at >= :from and t.completed_at < :to), 0) as avg_cycle_hours
          from tasks t left join users u on u.id = t.assignee_id
         where t.project_id = :projectId and t.deleted_at is null and t.assignee_id is not null
         group by t.assignee_id, u.nickname
         order by open_tasks desc, t.assignee_id
         limit :limit offset :offset
        """, params, (rs, i) -> new AssigneeRow(rs.getObject("assignee_id", UUID.class),
        rs.getString("assignee_name"), rs.getLong("open_tasks"), rs.getLong("overdue_tasks"),
        rs.getLong("done_in_range"), rs.getDouble("avg_cycle_hours")));
    return new OpsView(summary, PageResult.of(rows, assigneeTotal, page, size),
        Duration.between(from, to).toHours(), cacheTtlMillis);
  }

  private long count(String sql, Map<String, Object> params) {
    Long value = jdbc.queryForObject(sql, params, Long.class);
    return value == null ? 0 : value;
  }

  /**
   * 运营摘要返回体。
   *
   * @param summary 摘要指标
   * @param assignees 负责人分页
   * @param windowHours 时间窗小时数
   * @param cacheTtlMs 缓存 TTL（毫秒），便于客户端判断陈旧窗口
   */
  public record OpsView(Summary summary, PageResult<AssigneeRow> assignees, long windowHours, long cacheTtlMs) {}
}
