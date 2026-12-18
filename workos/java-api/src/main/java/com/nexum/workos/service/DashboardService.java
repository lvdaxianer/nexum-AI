package com.nexum.workos.service;

import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.security.Perm;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class DashboardService {
  private final NamedParameterJdbcTemplate jdbc;

  public DashboardService(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public Map<String, Object> personal(CurrentUser user) {
    Map<String, Object> counts = jdbc.queryForMap("""
        select
          count(*) filter (where status not in ('done','cancelled')) as open_tasks,
          count(*) filter (where status = 'in_progress') as in_progress,
          count(*) filter (where status = 'done') as done_tasks,
          count(*) filter (where due_at::date = current_date and status not in ('done','cancelled')) as due_today,
          count(*) filter (where due_at < now() and status not in ('done','cancelled')) as overdue,
          count(*) filter (where status = 'blocked') as blocked
        from tasks where assignee_id = :userId and deleted_at is null
        """, Map.of("userId", user.id()));
    List<Map<String, Object>> trend = jdbc.queryForList("""
        select to_char(d.day, 'MM-DD') as day,
               (select count(*) from tasks t where t.assignee_id = :userId
                  and t.completed_at is not null and t.completed_at::date = d.day) as completed
        from generate_series(current_date - interval '6 days', current_date, interval '1 day') as d(day)
        order by d.day
        """, Map.of("userId", user.id()));
    List<Map<String, Object>> upcoming = jdbc.queryForList("""
        select t.id, t.number, t.title, t.status, t.priority, t.due_at, p.name as project_name
        from tasks t join projects p on p.id = t.project_id
        where t.assignee_id = :userId and t.deleted_at is null and t.status not in ('done','cancelled')
        order by t.due_at nulls last limit 8
        """, Map.of("userId", user.id()));
    List<Map<String, Object>> recent = jdbc.queryForList("""
        select actor_name, action, object_type, object_id, created_at from audit_logs
        where actor_id = :userId order by created_at desc limit 10
        """, Map.of("userId", user.id()));
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("counts", counts);
    result.put("trend", trend);
    result.put("upcoming", upcoming);
    result.put("recentActivity", recent);
    return result;
  }

  public Map<String, Object> operation(CurrentUser user) {
    if (!user.platformAdmin() && !user.has(Perm.OPERATION_VIEW)) {
      throw com.nexum.workos.common.ApiException.forbidden("缺少权限：" + Perm.OPERATION_VIEW);
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("users", jdbc.queryForMap("""
        select
          (select count(*) from login_logs where success and created_at::date = current_date) as daily_active,
          (select count(*) from login_logs where success and created_at > now() - interval '30 days') as monthly_active,
          (select count(*) from users where deleted_at is null) as total_users,
          (select count(*) from users where created_at > now() - interval '7 days' and deleted_at is null) as new_users_7d
        """, Map.of()));
    result.put("organizations", jdbc.queryForMap("""
        select
          (select count(*) from organizations where deleted_at is null) as total,
          (select count(distinct organization_id) from tasks where created_at > now() - interval '7 days' and deleted_at is null) as active_7d
        """, Map.of()));
    result.put("projects", jdbc.queryForMap("""
        select
          (select count(*) from projects where deleted_at is null) as total,
          (select count(distinct project_id) from tasks where updated_at > now() - interval '7 days' and deleted_at is null) as active_7d
        """, Map.of()));
    result.put("tasks", jdbc.queryForMap("""
        select
          (select count(*) from tasks where deleted_at is null) as total,
          (select count(*) from tasks where created_at > now() - interval '7 days' and deleted_at is null) as created_7d,
          (select count(*) from tasks where completed_at > now() - interval '7 days') as completed_7d,
          (select count(*) from tasks where due_at < now() and status not in ('done','cancelled') and deleted_at is null) as overdue
        """, Map.of()));
    result.put("notifications", jdbc.queryForMap("""
        select
          count(*) as total,
          count(*) filter (where is_read) as read_count,
          count(*) filter (where created_at > now() - interval '7 days') as last_7d
        from notifications
        """, Map.of()));
    result.put("jobs", jdbc.queryForMap("""
        select
          count(*) as total,
          count(*) filter (where status = 'failed') as failed,
          count(*) filter (where status = 'pending') as pending
        from job_executions
        """, Map.of()));
    result.put("taskTrend", jdbc.queryForList("""
        select to_char(d.day, 'MM-DD') as day,
               (select count(*) from tasks t where t.created_at::date = d.day and t.deleted_at is null) as created,
               (select count(*) from tasks t where t.completed_at::date = d.day) as completed
        from generate_series(current_date - interval '6 days', current_date, interval '1 day') as d(day)
        order by d.day
        """, Map.of()));
    return result;
  }

  public List<Map<String, Object>> orgStatistics(CurrentUser user, UUID organizationId) {
    user.require(organizationId, Perm.ORG_VIEW);
    return jdbc.queryForList("""
        select d.name as department,
               (select count(*) from department_members dm where dm.department_id = d.id) as members,
               (select count(*) from tasks t where t.organization_id = :orgId and t.deleted_at is null) as org_tasks
        from departments d where d.organization_id = :orgId and d.deleted_at is null order by d.name
        """, Map.of("orgId", organizationId));
  }
}
