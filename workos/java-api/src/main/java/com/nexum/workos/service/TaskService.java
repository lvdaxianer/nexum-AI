package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.domain.Project;
import com.nexum.workos.domain.Task;
import com.nexum.workos.domain.TaskDependency;
import com.nexum.workos.domain.WorkflowState;
import com.nexum.workos.domain.WorkflowTransition;
import com.nexum.workos.repo.TaskDependencyRepository;
import com.nexum.workos.repo.TaskRepository;
import com.nexum.workos.repo.WorkflowStateRepository;
import com.nexum.workos.repo.WorkflowTransitionRepository;
import com.nexum.workos.security.DataScope;
import com.nexum.workos.security.Perm;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TaskService {
  private static final int MAX_DEPTH = 5;

  /** 任务列表查询主语句（含子任务统计） */
  private static final String LIST_SELECT = """
      select t.*, u.nickname as assignee_name,
             (select count(*) from tasks s where s.parent_id = t.id and s.deleted_at is null) as subtask_total,
             (select count(*) from tasks s where s.parent_id = t.id and s.deleted_at is null and s.status = 'done') as subtask_done
      from tasks t left join users u on u.id = t.assignee_id
      where t.project_id = :projectId and t.deleted_at is null
      """;

  /** 任务列表计数语句 */
  private static final String COUNT_SELECT =
      "select count(*) from tasks t where t.project_id = :projectId and t.deleted_at is null";

  /** self 范围：仅本人创建或负责的任务 */
  private static final String SELF_SCOPE_CLAUSE =
      " and (t.assignee_id = :scopeUser or t.creator_id = :scopeUser)";

  /** team 范围：本人 + 与本人同团队的成员负责或未分配的任务 */
  private static final String TEAM_SCOPE_CLAUSE = """
       and (t.assignee_id is null or t.assignee_id = :scopeUser
            or exists (select 1 from team_members tm
                        where tm.user_id = t.assignee_id
                          and tm.team_id in (select tm2.team_id from team_members tm2 where tm2.user_id = :scopeUser)))""";

  /** department 范围：本人 + 与本人同部门的成员负责或未分配的任务 */
  private static final String DEPARTMENT_SCOPE_CLAUSE = """
       and (t.assignee_id is null or t.assignee_id = :scopeUser
            or exists (select 1 from department_members dm
                        where dm.user_id = t.assignee_id
                          and dm.department_id in (select dm2.department_id from department_members dm2
                                                    where dm2.user_id = :scopeUser)))""";

  private final TaskRepository tasks;
  private final TaskDependencyRepository dependencies;
  private final WorkflowStateRepository states;
  private final WorkflowTransitionRepository transitions;
  private final ProjectService projects;
  private final NotificationService notifications;
  private final AuditService audit;
  private final NamedParameterJdbcTemplate jdbc;
  private final CountCache countCache;
  private final StatusHistoryService history;

  public TaskService(TaskRepository tasks, TaskDependencyRepository dependencies, WorkflowStateRepository states,
      WorkflowTransitionRepository transitions, ProjectService projects, NotificationService notifications,
      AuditService audit, NamedParameterJdbcTemplate jdbc, CountCache countCache, StatusHistoryService history) {
    this.tasks = tasks;
    this.dependencies = dependencies;
    this.states = states;
    this.transitions = transitions;
    this.projects = projects;
    this.notifications = notifications;
    this.audit = audit;
    this.jdbc = jdbc;
    this.countCache = countCache;
    this.history = history;
  }

  public record TaskView(UUID id, String number, UUID projectId, String title, String description, String type,
      String status, String priority, UUID creatorId, UUID assigneeId, String assigneeName, UUID parentId,
      UUID milestoneId,
      Instant startAt, Instant dueAt, Instant completedAt, Integer estimateMinutes, int progress, boolean isFavorite,
      boolean overdue, long subtaskTotal, long subtaskDone, Instant createdAt, Instant updatedAt) {}

  /**
   * 分页查询项目任务。
   *
   * @param user 当前用户
   * @param projectId 项目 ID
   * @param filters 过滤与排序条件
   * @param page 页码（从 0 开始）
   * @param size 每页数量
   * @return 分页结果
   */
  public PageResult<TaskView> list(CurrentUser user, UUID projectId, Map<String, String> filters, int page, int size) {
    Project project = projects.requireProject(user, projectId, Perm.TASK_VIEW);
    StringBuilder sql = new StringBuilder(LIST_SELECT);
    StringBuilder countSql = new StringBuilder(COUNT_SELECT);
    Map<String, Object> params = new HashMap<>();
    params.put("projectId", projectId);
    applyDataScope(user, project.getOrganizationId(), sql, countSql, params);
    appendFilters(filters, sql, countSql, params);
    sql.append(buildSort(filters)).append(" limit :limit offset :offset");
    params.put("limit", size);
    params.put("offset", page * size);
    List<TaskView> items = jdbc.query(sql.toString(), params, (rs, i) -> mapTask(rs));
    // 总数走短 TTL 缓存：count(*) 是本接口最贵的一条查询
    long total = countCache.get(countKey(countSql.toString(), params),
        () -> jdbc.queryForObject(countSql.toString(), params, Long.class));
    // 计数异常返回 null 时按 0 处理，避免空指针
    return PageResult.of(items, total, page, size);
  }

  /**
   * 生成计数缓存键。
   *
   * @param countSql 计数语句
   * @param params 查询参数（已包含数据范围与过滤条件）
   * @return 缓存键
   */
  private String countKey(String countSql, Map<String, Object> params) {
    // 参数按 key 排序拼接，保证同一查询条件生成稳定键
    return countSql + "|" + new java.util.TreeMap<>(params);
  }

  /**
   * 追加列表与计数的全部过滤条件。
   *
   * @param filters 过滤条件
   * @param sql 列表查询语句
   * @param countSql 计数查询语句
   * @param params 查询参数
   */
  private void appendFilters(Map<String, String> filters, StringBuilder sql, StringBuilder countSql,
      Map<String, Object> params) {
    appendEnumFilters(filters, sql, countSql, params);
    appendRelationFilters(filters, sql, countSql, params);
    appendFlagFilters(filters, sql, countSql, params);
    appendKeywordFilter(filters, sql, countSql, params);
  }

  /**
   * 追加枚举类过滤（状态、优先级、类型）。
   *
   * @param filters 过滤条件
   * @param sql 列表查询语句
   * @param countSql 计数查询语句
   * @param params 查询参数
   */
  private void appendEnumFilters(Map<String, String> filters, StringBuilder sql, StringBuilder countSql,
      Map<String, Object> params) {
    // 状态支持逗号分隔多值
    if (filters.containsKey("status")) {
      appendScopeClause(sql, countSql, " and t.status in (:statuses)");
      params.put("statuses", List.of(filters.get("status").split(",")));
    }
    // 优先级支持逗号分隔多值
    if (filters.containsKey("priority")) {
      appendScopeClause(sql, countSql, " and t.priority in (:priorities)");
      params.put("priorities", List.of(filters.get("priority").split(",")));
    }
    // 任务类型为单值
    if (filters.containsKey("type")) {
      appendScopeClause(sql, countSql, " and t.type = :type");
      params.put("type", filters.get("type"));
    }
  }

  /**
   * 追加关联关系过滤（负责人、父任务、标签）。
   *
   * @param filters 过滤条件
   * @param sql 列表查询语句
   * @param countSql 计数查询语句
   * @param params 查询参数
   */
  private void appendRelationFilters(Map<String, String> filters, StringBuilder sql, StringBuilder countSql,
      Map<String, Object> params) {
    // 负责人过滤
    if (filters.containsKey("assigneeId")) {
      appendScopeClause(sql, countSql, " and t.assignee_id = :assigneeId");
      params.put("assigneeId", UUID.fromString(filters.get("assigneeId")));
    }
    // 里程碑过滤
    if (filters.containsKey("milestoneId")) {
      appendScopeClause(sql, countSql, " and t.milestone_id = :milestoneId");
      params.put("milestoneId", UUID.fromString(filters.get("milestoneId")));
    }
    // 父任务过滤（子任务视图）
    if (filters.containsKey("parentId")) {
      appendScopeClause(sql, countSql, " and t.parent_id = :parentId");
      params.put("parentId", UUID.fromString(filters.get("parentId")));
    }
    // 标签过滤走存在子查询，避免关联重复行
    if (filters.containsKey("tagId")) {
      appendScopeClause(sql, countSql,
          " and exists (select 1 from task_tags tt where tt.task_id = t.id and tt.tag_id = :tagId)");
      params.put("tagId", UUID.fromString(filters.get("tagId")));
    }
  }

  /**
   * 追加标记类过滤（逾期、收藏）。
   *
   * @param filters 过滤条件
   * @param sql 列表查询语句
   * @param countSql 计数查询语句
   * @param params 查询参数
   */
  private void appendFlagFilters(Map<String, String> filters, StringBuilder sql, StringBuilder countSql,
      Map<String, Object> params) {
    // 逾期：截止时间已过且未完结
    if ("true".equals(filters.get("overdue"))) {
      appendScopeClause(sql, countSql, " and t.due_at < now() and t.status not in ('done','cancelled')");
    }
    // 仅我收藏
    if ("true".equals(filters.get("favorite"))) {
      appendScopeClause(sql, countSql, " and t.is_favorite = true");
    }
  }

  /**
   * 追加关键字过滤（标题或编号模糊匹配）。
   *
   * @param filters 过滤条件
   * @param sql 列表查询语句
   * @param countSql 计数查询语句
   * @param params 查询参数
   */
  private void appendKeywordFilter(Map<String, String> filters, StringBuilder sql, StringBuilder countSql,
      Map<String, Object> params) {
    String keyword = filters.get("keyword");
    // 空关键字等同于不过滤
    if (keyword == null || keyword.isBlank()) return;
    appendScopeClause(sql, countSql, " and (t.title ilike :keyword or t.number ilike :keyword)");
    params.put("keyword", "%" + keyword.trim() + "%");
  }

  /**
   * 构造排序子句。
   *
   * @param filters 过滤条件（含 sort）
   * @return 排序 SQL 片段
   */
  private String buildSort(Map<String, String> filters) {
    return switch (filters.getOrDefault("sort", "created")) {
      case "due" -> " order by t.due_at nulls last";
      case "priority" -> " order by case t.priority when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 else 3 end";
      case "position" -> " order by t.position asc";
      // 默认按创建时间倒序
      default -> " order by t.created_at desc";
    };
  }

  /**
   * 按成员数据范围收窄任务可见性。
   *
   * <p>self 仅本人相关任务；team/department 依归属关系扩展；project 及以上在本项目内全量可见。</p>
   *
   * @param user 当前用户
   * @param organizationId 项目所属组织 ID
   * @param sql 列表查询语句
   * @param countSql 计数查询语句
   * @param params 查询参数
   */
  private void applyDataScope(CurrentUser user, UUID organizationId, StringBuilder sql, StringBuilder countSql,
      Map<String, Object> params) {
    DataScope scope = user.scopeOf(organizationId);
    params.put("scopeUser", user.id());
    switch (scope) {
      case SELF -> appendScopeClause(sql, countSql, SELF_SCOPE_CLAUSE);
      case TEAM -> appendScopeClause(sql, countSql, TEAM_SCOPE_CLAUSE);
      case DEPARTMENT -> appendScopeClause(sql, countSql, DEPARTMENT_SCOPE_CLAUSE);
      // project 及以上范围（含平台管理员）在本项目内不额外收窄
      default -> {
      }
    }
  }

  /**
   * 为列表与计数语句追加相同的数据范围条件。
   *
   * @param sql 列表查询语句
   * @param countSql 计数查询语句
   * @param clause 条件片段
   */
  private void appendScopeClause(StringBuilder sql, StringBuilder countSql, String clause) {
    sql.append(clause);
    countSql.append(clause);
  }

  private TaskView mapTask(java.sql.ResultSet rs) throws java.sql.SQLException {
    Instant dueAt = rs.getTimestamp("due_at") == null ? null : rs.getTimestamp("due_at").toInstant();
    String status = rs.getString("status");
    boolean overdue = dueAt != null && dueAt.isBefore(Instant.now()) && !Set.of("done", "cancelled").contains(status);
    return new TaskView(
        rs.getObject("id", UUID.class), rs.getString("number"), rs.getObject("project_id", UUID.class),
        rs.getString("title"), rs.getString("description"), rs.getString("type"), status, rs.getString("priority"),
        rs.getObject("creator_id", UUID.class), rs.getObject("assignee_id", UUID.class), rs.getString("assignee_name"),
        rs.getObject("parent_id", UUID.class), rs.getObject("milestone_id", UUID.class),
        rs.getTimestamp("start_at") == null ? null : rs.getTimestamp("start_at").toInstant(),
        dueAt,
        rs.getTimestamp("completed_at") == null ? null : rs.getTimestamp("completed_at").toInstant(),
        (Integer) rs.getObject("estimate_minutes"), rs.getInt("progress"), rs.getBoolean("is_favorite"), overdue,
        rs.getLong("subtask_total"), rs.getLong("subtask_done"),
        rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("updated_at").toInstant());
  }

  @Transactional
  public TaskView create(CurrentUser user, UUID projectId, String title, String description, String type,
      String priority, UUID assigneeId, UUID parentId, Instant startAt, Instant dueAt, Integer estimateMinutes,
      UUID milestoneId) {
    Project project = projects.requireProject(user, projectId, Perm.TASK_CREATE);
    if (parentId != null) {
      Task parent = tasks.findByIdAndDeletedAtIsNull(parentId)
          .orElseThrow(() -> ApiException.notFound("父任务不存在"));
      if (!parent.getProjectId().equals(projectId)) throw ApiException.conflict("父任务必须属于同一项目");
      if (depthOf(parent) >= MAX_DEPTH) throw ApiException.conflict("子任务层级超过上限 " + MAX_DEPTH);
    }
    Task task = new Task();
    task.setOrganizationId(project.getOrganizationId());
    task.setWorkspaceId(project.getWorkspaceId());
    task.setProjectId(projectId);
    task.setNumber(project.getCode() + "-" + jdbc.queryForObject("select nextval('task_number_seq')", Map.of(), Long.class));
    task.setTitle(title);
    task.setDescription(description);
    task.setType(type == null || type.isBlank() ? "task" : type);
    task.setStatus(initialState(projectId));
    task.setPriority(priority == null || priority.isBlank() ? "medium" : priority);
    task.setCreatorId(user.id());
    task.setAssigneeId(assigneeId);
    task.setParentId(parentId);
    task.setStartAt(startAt);
    task.setDueAt(dueAt);
    task.setEstimateMinutes(estimateMinutes);
    task.setPosition(nextPosition(projectId));
    if (milestoneId != null) {
      Long milestoneCount = jdbc.queryForObject(
          "select count(*) from milestones where id = :id and project_id = :projectId and deleted_at is null",
          Map.of("id", milestoneId, "projectId", projectId), Long.class);
      if (milestoneCount == null || milestoneCount == 0) throw ApiException.conflict("里程碑不属于当前项目");
    }
    task.setMilestoneId(milestoneId);
    tasks.saveAndFlush(task);
    history.record(task, null, task.getStatus(), user, null, "create");

    if (assigneeId != null && !assigneeId.equals(user.id())) {
      notifications.notify(assigneeId, project.getOrganizationId(), "task.assigned",
          "你有一个新任务：" + task.getNumber(), task.getTitle(), "task", task.getId());
    }
    if (dueAt != null) {
      jdbc.update("""
          insert into reminders (task_id, user_id, organization_id, kind, remind_at)
          values (:taskId, :userId, :orgId, 'due_soon', :remindAt)
          on conflict do nothing
          """, Map.of("taskId", task.getId(), "userId", assigneeId == null ? user.id() : assigneeId,
          "orgId", project.getOrganizationId(), "remindAt", java.time.OffsetDateTime.ofInstant(dueAt.minus(60, ChronoUnit.MINUTES), java.time.ZoneOffset.UTC)));
    }
    recalcParent(parentId);
    audit.log(project.getOrganizationId(), user, "task", "task.create", "task", task.getId(), "success");
    return detail(user, task.getId());
  }

  public TaskView detail(CurrentUser user, UUID taskId) {
    Task task = requireTask(user, taskId, Perm.TASK_VIEW);
    return jdbc.query("""
        select t.*, u.nickname as assignee_name,
               (select count(*) from tasks s where s.parent_id = t.id and s.deleted_at is null) as subtask_total,
               (select count(*) from tasks s where s.parent_id = t.id and s.deleted_at is null and s.status = 'done') as subtask_done
        from tasks t left join users u on u.id = t.assignee_id where t.id = :id
        """, Map.of("id", task.getId()), rs -> rs.next() ? mapTask(rs) : null);
  }

  public Task requireTask(CurrentUser user, UUID taskId, String permission) {
    Task task = tasks.findByIdAndDeletedAtIsNull(taskId).orElseThrow(() -> ApiException.notFound("任务不存在"));
    projects.requireProject(user, task.getProjectId(), permission);
    return task;
  }

  @Transactional
  public TaskView update(CurrentUser user, UUID taskId, Map<String, Object> patch) {
    Task task = requireTask(user, taskId, Perm.TASK_UPDATE);
    Project project = projects.requireProject(user, task.getProjectId(), Perm.TASK_VIEW);
    if (patch.containsKey("title") && patch.get("title") != null) {
      String title = String.valueOf(patch.get("title")).trim();
      if (title.isEmpty()) throw new ApiException(com.nexum.workos.common.ErrorCode.VALIDATION_FAILED, "标题不能为空");
      task.setTitle(title);
    }
    if (patch.containsKey("description")) task.setDescription(patch.get("description") == null ? null : String.valueOf(patch.get("description")));
    if (patch.containsKey("priority")) task.setPriority(String.valueOf(patch.get("priority")));
    if (patch.containsKey("type")) task.setType(String.valueOf(patch.get("type")));
    if (patch.containsKey("startAt")) task.setStartAt(parseInstant(patch.get("startAt")));
    if (patch.containsKey("dueAt")) {
      task.setDueAt(parseInstant(patch.get("dueAt")));
      if (task.getDueAt() != null) {
        jdbc.update("""
            insert into reminders (task_id, user_id, organization_id, kind, remind_at)
            values (:taskId, :userId, :orgId, 'due_soon', :remindAt) on conflict do nothing
            """, Map.of("taskId", task.getId(), "userId", task.getAssigneeId() == null ? user.id() : task.getAssigneeId(),
            "orgId", project.getOrganizationId(), "remindAt", java.time.OffsetDateTime.ofInstant(task.getDueAt().minus(60, ChronoUnit.MINUTES), java.time.ZoneOffset.UTC)));
      }
    }
    if (patch.containsKey("estimateMinutes") && patch.get("estimateMinutes") != null) {
      task.setEstimateMinutes(((Number) patch.get("estimateMinutes")).intValue());
    }
    if (patch.containsKey("isFavorite") && patch.get("isFavorite") != null) {
      task.setFavorite(Boolean.parseBoolean(String.valueOf(patch.get("isFavorite"))));
    }
    if (patch.containsKey("progress") && patch.get("progress") != null) {
      task.setProgress(Math.max(0, Math.min(100, ((Number) patch.get("progress")).intValue())));
    }
    if (patch.containsKey("assigneeId")) {
      UUID newAssignee = patch.get("assigneeId") == null ? null : UUID.fromString(String.valueOf(patch.get("assigneeId")));
      applyAssignee(user, project, task, newAssignee);
    }
    if (patch.containsKey("status")) {
      String target = String.valueOf(patch.get("status"));
      Object reason = patch.get("reason");
      applyTransition(user, project, task, target, reason == null ? null : String.valueOf(reason));
    }
    tasks.save(task);
    recalcParent(task.getParentId());
    audit.log(project.getOrganizationId(), user, "task", "task.update", "task", task.getId(), "success");
    return detail(user, task.getId());
  }

  private void applyAssignee(CurrentUser user, Project project, Task task, UUID newAssignee) {
    UUID previous = task.getAssigneeId();
    if (java.util.Objects.equals(previous, newAssignee)) return;
    task.setAssigneeId(newAssignee);
    if (newAssignee != null && !newAssignee.equals(user.id())) {
      notifications.notify(newAssignee, project.getOrganizationId(), "task.assigned",
          "任务已分配给你：" + task.getNumber(), task.getTitle(), "task", task.getId());
    }
    if (previous != null) {
      notifications.notify(previous, project.getOrganizationId(), "task.unassigned",
          "任务已转交：" + task.getNumber(), task.getTitle(), "task", task.getId());
    }
  }

  private void applyTransition(CurrentUser user, Project project, Task task, String target, String reason) {
    String current = task.getStatus();
    if (current.equals(target)) return;
    WorkflowState targetState = states.findByProjectIdAndCode(task.getProjectId(), target)
        .orElseThrow(() -> new ApiException(com.nexum.workos.common.ErrorCode.INVALID_STATE_TRANSITION,
            "项目工作流中不存在状态：" + target));
    WorkflowTransition transition = transitions
        .findByProjectIdAndFromStateAndToState(task.getProjectId(), current, target)
        .orElseThrow(() -> new ApiException(com.nexum.workos.common.ErrorCode.INVALID_STATE_TRANSITION,
            "不允许从 " + current + " 转换到 " + target));
    if (transition.isRequiresApproval()) {
      throw new ApiException(com.nexum.workos.common.ErrorCode.INVALID_STATE_TRANSITION,
          "状态 " + current + " → " + target + " 需要审批，请调用 POST /api/tasks/{id}/approvals");
    }
    if (transition.isRequireComment() && (reason == null || reason.isBlank())) {
      throw new ApiException(com.nexum.workos.common.ErrorCode.VALIDATION_FAILED,
          "进入状态 " + targetState.getName() + " 必须填写原因");
    }
    task.setStatus(target);
    if (targetState.isFinalState()) {
      task.setCompletedAt("cancelled".equals(target) ? null : Instant.now());
      task.setProgress("cancelled".equals(target) ? task.getProgress() : 100);
    } else {
      task.setCompletedAt(null);
    }
    if ("blocked".equals(target)) task.setBlockedReason(reason);
    history.record(task, current, target, user, reason, "manual");
    notifications.notify(task.getAssigneeId(), project.getOrganizationId(), "task.status_changed",
        "任务状态更新：" + task.getNumber(), task.getTitle() + " → " + targetState.getName(), "task", task.getId());
  }

  @Transactional
  public TaskView complete(CurrentUser user, UUID taskId) {
    Task task = requireTask(user, taskId, Perm.TASK_UPDATE);
    WorkflowState done = states.findByProjectIdAndCode(task.getProjectId(), "done")
        .orElseThrow(() -> ApiException.conflict("项目未配置 done 状态"));
    transitions.findByProjectIdAndFromStateAndToState(task.getProjectId(), task.getStatus(), "done")
        .filter(WorkflowTransition::isRequiresApproval)
        .ifPresent(t -> {
          throw new ApiException(com.nexum.workos.common.ErrorCode.INVALID_STATE_TRANSITION,
              "当前状态完成前需要通过验收审批，请调用 POST /api/tasks/{id}/approvals");
        });
    String before = task.getStatus();
    task.setStatus("done");
    task.setCompletedAt(Instant.now());
    task.setProgress(100);
    tasks.save(task);
    history.record(task, before, "done", user, null, "manual");
    recalcParent(task.getParentId());
    audit.log(task.getOrganizationId(), user, "task", "task.complete", "task", taskId, "success");
    notifications.notify(task.getAssigneeId(), task.getOrganizationId(), "task.completed",
        "任务已完成：" + task.getNumber(), task.getTitle(), "task", task.getId());
    return detail(user, taskId);
  }

  @Transactional
  public TaskView restore(CurrentUser user, UUID taskId) {
    Task task = requireTask(user, taskId, Perm.TASK_UPDATE);
    if (!"done".equals(task.getStatus())) {
      throw ApiException.conflict("任务未处于完成状态，无法恢复");
    }
    // 回退到进入完成状态之前的状态；历史缺失或状态已被工作流移除时回到初始状态
    String before = task.getStatus();
    String target = history.lastFromStatus(taskId);
    if (target == null || states.findByProjectIdAndCode(task.getProjectId(), target).isEmpty()) {
      target = states.findFirstByProjectIdAndInitialTrueOrderBySortOrderAsc(task.getProjectId())
          .map(com.nexum.workos.domain.WorkflowState::getCode)
          .orElse("todo");
    }
    task.setStatus(target);
    task.setCompletedAt(null);
    if (task.getProgress() >= 100) task.setProgress(0);
    tasks.save(task);
    history.record(task, before, target, user, "恢复完成状态", "manual");
    recalcParent(task.getParentId());
    audit.log(task.getOrganizationId(), user, "task", "task.restore", "task", taskId, "success");
    return detail(user, taskId);
  }

  @Transactional
  public void delete(CurrentUser user, UUID taskId) {
    Task task = requireTask(user, taskId, Perm.TASK_DELETE);
    task.setDeletedAt(Instant.now());
    tasks.save(task);
    recalcParent(task.getParentId());
    audit.log(task.getOrganizationId(), user, "task", "task.delete", "task", taskId, "success");
  }

  @Transactional
  public int batchUpdate(CurrentUser user, UUID projectId, List<UUID> taskIds, Map<String, Object> patch) {
    projects.requireProject(user, projectId, Perm.TASK_BULK_UPDATE);
    if (taskIds == null || taskIds.isEmpty()) return 0;
    if (taskIds.size() > 200) throw new ApiException(com.nexum.workos.common.ErrorCode.VALIDATION_FAILED, "单次批量操作不能超过 200 条");
    int updated = 0;
    for (UUID taskId : taskIds) {
      Task task = tasks.findByIdAndDeletedAtIsNull(taskId).orElse(null);
      if (task == null || !task.getProjectId().equals(projectId)) continue;
      Map<String, Object> single = new LinkedHashMap<>(patch);
      if (patch.containsKey("status")) {
        applyTransition(user, projects.requireProject(user, projectId, Perm.TASK_VIEW), task,
            String.valueOf(patch.get("status")), patch.get("reason") == null ? null : String.valueOf(patch.get("reason")));
        single.remove("status");
      }
      if (patch.containsKey("assigneeId")) {
        applyAssignee(user, projects.requireProject(user, projectId, Perm.TASK_VIEW), task,
            patch.get("assigneeId") == null ? null : UUID.fromString(String.valueOf(patch.get("assigneeId"))));
        single.remove("assigneeId");
      }
      String beforeStatus = task.getStatus();
      if (single.containsKey("priority")) task.setPriority(String.valueOf(single.get("priority")));
      if (single.containsKey("dueAt")) task.setDueAt(parseInstant(single.get("dueAt")));
      tasks.save(task);
      if (!beforeStatus.equals(task.getStatus())) {
        history.record(task, beforeStatus, task.getStatus(), user, null, "bulk");
      }
      updated++;
    }
    audit.log(null, user, "task", "task.batch_update", "project", projectId, "success");
    return updated;
  }

  @Transactional
  public void addDependency(CurrentUser user, UUID taskId, UUID dependsOnTaskId) {
    Task task = requireTask(user, taskId, Perm.TASK_UPDATE);
    Task target = tasks.findByIdAndDeletedAtIsNull(dependsOnTaskId)
        .orElseThrow(() -> ApiException.notFound("前置任务不存在"));
    if (!task.getProjectId().equals(target.getProjectId())) throw ApiException.conflict("依赖任务必须属于同一项目");
    if (taskId.equals(dependsOnTaskId)) throw ApiException.conflict("任务不能依赖自己");
    if (dependencies.existsByTaskIdAndDependsOnTaskId(taskId, dependsOnTaskId)) {
      throw ApiException.duplicate("依赖关系已存在");
    }
    if (createsCycle(taskId, dependsOnTaskId)) {
      throw new ApiException(com.nexum.workos.common.ErrorCode.CIRCULAR_REFERENCE, "该依赖会形成循环");
    }
    TaskDependency dependency = new TaskDependency();
    dependency.setTaskId(taskId);
    dependency.setDependsOnTaskId(dependsOnTaskId);
    dependency.setType("blocks");
    dependencies.save(dependency);
    audit.log(task.getOrganizationId(), user, "task", "task.dependency.add", "task", taskId, "success");
  }

  private boolean createsCycle(UUID taskId, UUID dependsOnTaskId) {
    Deque<UUID> queue = new ArrayDeque<>();
    Set<UUID> visited = new HashSet<>();
    queue.add(dependsOnTaskId);
    while (!queue.isEmpty()) {
      UUID current = queue.poll();
      if (current.equals(taskId)) return true;
      if (!visited.add(current)) continue;
      dependencies.findByTaskId(current).forEach(dep -> queue.add(dep.getDependsOnTaskId()));
    }
    return false;
  }

  public List<Map<String, Object>> listDependencies(CurrentUser user, UUID taskId) {
    requireTask(user, taskId, Perm.TASK_VIEW);
    return jdbc.queryForList("""
        select d.id, d.task_id, d.depends_on_task_id, d.type, t.number, t.title, t.status
        from task_dependencies d join tasks t on t.id = d.depends_on_task_id
        where d.task_id = :taskId
        """, Map.of("taskId", taskId));
  }

  public List<Map<String, Object>> activity(CurrentUser user, UUID taskId) {
    requireTask(user, taskId, Perm.TASK_VIEW);
    return jdbc.queryForList("""
        select actor_name, action, result, created_at from audit_logs
        where object_type = 'task' and object_id = :objectId order by created_at desc limit 50
        """, Map.of("objectId", taskId.toString()));
  }

  private int depthOf(Task task) {
    int depth = 0;
    UUID parentId = task.getParentId();
    Set<UUID> seen = new HashSet<>();
    while (parentId != null && seen.add(parentId)) {
      depth++;
      parentId = tasks.findByIdAndDeletedAtIsNull(parentId).map(Task::getParentId).orElse(null);
    }
    return depth;
  }

  private void recalcParent(UUID parentId) {
    if (parentId == null) return;
    tasks.findByIdAndDeletedAtIsNull(parentId).ifPresent(parent -> {
      Map<String, Object> counts = jdbc.queryForMap("""
          select count(*) as total, count(*) filter (where status = 'done') as done
          from tasks where parent_id = :id and deleted_at is null
          """, Map.of("id", parentId));
      long total = ((Number) counts.get("total")).longValue();
      long done = ((Number) counts.get("done")).longValue();
      parent.setProgress(total == 0 ? parent.getProgress() : (int) Math.round(done * 100.0 / total));
      tasks.save(parent);
    });
  }

  private String initialState(UUID projectId) {
    return states.findByProjectIdOrderBySortOrderAsc(projectId).stream()
        .filter(WorkflowState::isInitial)
        .map(WorkflowState::getCode)
        .findFirst()
        .orElse("todo");
  }

  private int nextPosition(UUID projectId) {
    // 走 ix_tasks_project_position 部分索引（project_id, position desc where deleted_at is null），
    // 避免每次创建任务都全表扫描。deleted_at 过滤与索引谓词保持一致。
    Integer max = jdbc.queryForObject(
        "select coalesce(max(position), 0) from tasks where project_id = :id and deleted_at is null",
        Map.of("id", projectId), Integer.class);
    return (max == null ? 0 : max) + 10;
  }

  private static Instant parseInstant(Object value) {
    if (value == null) return null;
    String text = String.valueOf(value);
    if (text.isBlank()) return null;
    return Instant.parse(text);
  }
}
