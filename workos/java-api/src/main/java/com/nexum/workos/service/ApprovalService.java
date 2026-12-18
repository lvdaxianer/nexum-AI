package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.domain.ApprovalRecord;
import com.nexum.workos.domain.Project;
import com.nexum.workos.domain.Task;
import com.nexum.workos.domain.WorkflowTransition;
import com.nexum.workos.repo.ApprovalRecordRepository;
import com.nexum.workos.repo.TaskRepository;
import com.nexum.workos.repo.WorkflowTransitionRepository;
import com.nexum.workos.security.Perm;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 任务审批服务。
 *
 * <p>审批覆盖两类决策：评审阶段（待评审 → 已批准 / 退回草稿）与验收阶段（待验收 → 已完成 / 退回执行中）。
 * 审批必须由具备 {@code task.approve} 权限的成员发起，并且只能沿项目工作流中标记了
 * {@code requires_approval} 的边迁移；普通 {@code PUT /api/tasks/{id}} 修改状态会被拒绝，保证评审结论不可绕过。</p>
 *
 * <p>幂等：{@code Idempotency-Key} 在项目内唯一，重复提交返回首次决策结果而不是报错；并发同键请求由数据库
 * 唯一索引兜底，后到者回落到「读取首条记录」。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Service
public class ApprovalService {
  /** 动作 → 合法目标状态，按当前状态分组 */
  private static final Map<String, Map<String, String>> ACTION_TARGETS = Map.of(
      "pending_review", Map.of("approve", "approved", "reject", "draft"),
      "pending_acceptance", Map.of("accept", "done", "reject", "in_progress"));

  private static final Set<String> ACTIONS = Set.of("approve", "reject", "accept");

  private final TaskRepository tasks;
  private final ApprovalRecordRepository approvals;
  private final WorkflowTransitionRepository transitions;
  private final ProjectService projects;
  private final StatusHistoryService history;
  private final AuditService audit;
  private final NotificationService notifications;
  private final NamedParameterJdbcTemplate jdbc;

  public ApprovalService(TaskRepository tasks, ApprovalRecordRepository approvals,
      WorkflowTransitionRepository transitions, ProjectService projects, StatusHistoryService history,
      AuditService audit, NotificationService notifications, NamedParameterJdbcTemplate jdbc) {
    this.tasks = tasks;
    this.approvals = approvals;
    this.transitions = transitions;
    this.projects = projects;
    this.history = history;
    this.audit = audit;
    this.notifications = notifications;
    this.jdbc = jdbc;
  }

  /** 审批记录视图 */
  public record ApprovalView(UUID id, UUID taskId, String fromStatus, String toStatus, String action,
      UUID actorId, String actorName, String reason, Long durationMs, Instant createdAt) {}

  /** 审批队列条目：待评审 / 待验收任务 */
  public record PendingView(UUID taskId, String number, String title, String status, String priority,
      UUID assigneeId, Instant dueAt, Instant pendingSince, long pendingHours) {}

  /**
   * 执行一次审批决策。
   *
   * @param user 当前用户
   * @param taskId 任务 ID
   * @param action approve / reject / accept
   * @param reason 原因（驳回必填）
   * @param idempotencyKey 幂等键，重复提交返回首次结果
   * @return 审批记录
   */
  @Transactional
  public ApprovalView decide(CurrentUser user, UUID taskId, String action, String reason, String idempotencyKey) {
    String normalized = action == null ? "" : action.trim().toLowerCase();
    if (!ACTIONS.contains(normalized)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "不支持的审批动作：" + action);
    }
    Task task = tasks.findByIdAndDeletedAtIsNull(taskId).orElseThrow(() -> ApiException.notFound("任务不存在"));
    Project project = projects.requireProject(user, task.getProjectId(), Perm.TASK_APPROVE);

    // 幂等重放：同项目同键直接返回首次决策，不再校验当前状态（任务已被首次请求推进）
    if (idempotencyKey != null && !idempotencyKey.isBlank()) {
      ApprovalRecord existing = approvals
          .findByProjectIdAndIdempotencyKey(project.getId(), idempotencyKey.trim()).orElse(null);
      if (existing != null) return map(existing);
    }

    String current = task.getStatus();
    String target = ACTION_TARGETS.getOrDefault(current, Map.of()).get(normalized);
    if (target == null) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION,
          "任务当前状态 " + current + " 不允许执行审批动作 " + normalized);
    }
    WorkflowTransition transition = transitions
        .findByProjectIdAndFromStateAndToState(project.getId(), current, target)
        .orElseThrow(() -> new ApiException(ErrorCode.INVALID_STATE_TRANSITION,
            "项目工作流未配置 " + current + " → " + target + " 的审批迁移"));
    if (!transition.isRequiresApproval() || !normalized.equals(transition.getApprovalAction())) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION,
          "该迁移未开启审批门禁，请使用普通状态更新接口");
    }
    if (transition.isRequireComment() && (reason == null || reason.isBlank())) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "该审批动作必须填写原因");
    }

    // 审批耗时：从进入当前状态到现在
    Instant enteredAt = history.lastEnteredAt(taskId, current);
    // 夹紧到非负：enteredAt 来自墙钟，若发生时钟回拨会出现负耗时，指标里不应出现负值
    Long durationMs = enteredAt == null ? null
        : Math.max(0L, Duration.between(enteredAt, Instant.now()).toMillis());

    String before = current;
    task.setStatus(target);
    if ("done".equals(target)) {
      task.setCompletedAt(Instant.now());
      task.setProgress(100);
    } else if ("in_progress".equals(target)) {
      task.setCompletedAt(null);
    }
    tasks.save(task);
    history.record(task, before, target, user, reason, "approval");

    ApprovalRecord record = new ApprovalRecord();
    record.setOrganizationId(task.getOrganizationId());
    record.setProjectId(project.getId());
    record.setTaskId(taskId);
    record.setFromStatus(before);
    record.setToStatus(target);
    record.setAction(normalized);
    record.setActorId(user.id());
    record.setActorName(user.username());
    record.setReason(reason);
    record.setIdempotencyKey(idempotencyKey == null || idempotencyKey.isBlank() ? null : idempotencyKey.trim());
    record.setDurationMs(durationMs);
    // 并发同键不抛异常、不污染事务：唯一索引冲突时静默跳过，随后读取先写入的决策返回
    record = insertOrExisting(record);

    audit.log(task.getOrganizationId(), user, "task", "task." + normalized, "task", taskId, "success");
    String dedupe = "approval:" + record.getId();
    notifications.notifyEvent(task.getAssigneeId(), task.getOrganizationId(), "task.approval",
        "任务审批结果：" + task.getNumber(), task.getTitle() + " → " + target, "task", taskId, dedupe);
    notifications.notifyEvent(task.getCreatorId(), task.getOrganizationId(), "task.approval",
        "任务审批结果：" + task.getNumber(), task.getTitle() + " → " + target, "task", taskId, dedupe);
    return map(record);
  }

  /**
   * 查询任务的审批历史。
   *
   * @param user 当前用户
   * @param taskId 任务 ID
   * @return 审批记录列表（新到旧）
   */
  public List<ApprovalView> listByTask(CurrentUser user, UUID taskId) {
    Task task = tasks.findByIdAndDeletedAtIsNull(taskId).orElseThrow(() -> ApiException.notFound("任务不存在"));
    projects.requireProject(user, task.getProjectId(), Perm.TASK_VIEW);
    return jdbc.query("""
        select id, task_id, from_status, to_status, action, actor_id, actor_name, reason, duration_ms, created_at
          from approval_records where task_id = :taskId
         order by created_at desc limit 200
        """, Map.of("taskId", taskId), (rs, i) -> new ApprovalView(
        rs.getObject("id", UUID.class), rs.getObject("task_id", UUID.class), rs.getString("from_status"),
        rs.getString("to_status"), rs.getString("action"), rs.getObject("actor_id", UUID.class),
        rs.getString("actor_name"), rs.getString("reason"),
        rs.getObject("duration_ms") == null ? null : rs.getLong("duration_ms"),
        rs.getTimestamp("created_at").toInstant()));
  }

  /**
   * 待审批队列（待评审 / 待验收），按进入状态的时间升序，分页。
   *
   * @param user 当前用户
   * @param projectId 项目 ID
   * @param page 页码
   * @param size 每页数量
   * @return 分页结果
   */
  public com.nexum.workos.common.PageResult<PendingView> pending(CurrentUser user, UUID projectId, int page, int size) {
    projects.requireProject(user, projectId, Perm.TASK_VIEW);
    String where = """
        from tasks t
        left join lateral (
          select created_at, seq from task_status_history h
           where h.task_id = t.id and h.to_status = t.status
           order by seq desc limit 1
        ) h on true
        where t.project_id = :projectId and t.deleted_at is null and t.status in ('pending_review','pending_acceptance')
        """;
    Long total = jdbc.queryForObject("select count(*) " + where, Map.of("projectId", projectId), Long.class);
    List<PendingView> items = jdbc.query("""
        select t.id, t.number, t.title, t.status, t.priority, t.assignee_id, t.due_at,
               h.created_at as pending_since
        """ + where + " order by h.created_at asc nulls last limit :limit offset :offset",
        Map.of("projectId", projectId, "limit", size, "offset", page * size), (rs, i) -> {
          Instant since = rs.getTimestamp("pending_since") == null ? null
              : rs.getTimestamp("pending_since").toInstant();
          long hours = since == null ? 0 : Duration.between(since, Instant.now()).toHours();
          return new PendingView(rs.getObject("id", UUID.class), rs.getString("number"), rs.getString("title"),
              rs.getString("status"), rs.getString("priority"), rs.getObject("assignee_id", UUID.class),
              rs.getTimestamp("due_at") == null ? null : rs.getTimestamp("due_at").toInstant(), since, hours);
        });
    return com.nexum.workos.common.PageResult.of(items, total == null ? 0 : total, page, size);
  }

  private ApprovalRecord insertOrExisting(ApprovalRecord record) {
    // 走 JDBC 插入，ID 由应用生成（实体不再经 Hibernate persist）
    if (record.getId() == null) record.setId(UUID.randomUUID());
    Map<String, Object> params = new java.util.HashMap<>();
    params.put("id", record.getId());
    params.put("orgId", record.getOrganizationId());
    params.put("projectId", record.getProjectId());
    params.put("taskId", record.getTaskId());
    params.put("fromStatus", record.getFromStatus());
    params.put("toStatus", record.getToStatus());
    params.put("action", record.getAction());
    params.put("actorId", record.getActorId());
    params.put("actorName", record.getActorName());
    params.put("reason", record.getReason());
    params.put("idemKey", record.getIdempotencyKey());
    params.put("durationMs", record.getDurationMs());
    int inserted = record.getIdempotencyKey() == null ? insert(params) : insertWithKey(params);
    if (inserted > 0) return record;
    return approvals.findByProjectIdAndIdempotencyKey(record.getProjectId(), record.getIdempotencyKey())
        .orElse(record);
  }

  private int insert(Map<String, Object> params) {
    return jdbc.update("""
        insert into approval_records (id, organization_id, project_id, task_id, from_status, to_status, action,
                                      actor_id, actor_name, reason, idempotency_key, duration_ms, created_at)
        values (:id, :orgId, :projectId, :taskId, :fromStatus, :toStatus, :action, :actorId, :actorName,
                :reason, :idemKey, :durationMs, now())
        """, params);
  }

  private int insertWithKey(Map<String, Object> params) {
    return jdbc.update("""
        insert into approval_records (id, organization_id, project_id, task_id, from_status, to_status, action,
                                      actor_id, actor_name, reason, idempotency_key, duration_ms, created_at)
        values (:id, :orgId, :projectId, :taskId, :fromStatus, :toStatus, :action, :actorId, :actorName,
                :reason, :idemKey, :durationMs, now())
        on conflict (project_id, idempotency_key) where idempotency_key is not null do nothing
        """, params);
  }

  private ApprovalView map(ApprovalRecord r) {
    return new ApprovalView(r.getId(), r.getTaskId(), r.getFromStatus(), r.getToStatus(), r.getAction(),
        r.getActorId(), r.getActorName(), r.getReason(), r.getDurationMs(), r.getCreatedAt());
  }
}
