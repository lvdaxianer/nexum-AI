package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.domain.OrganizationMember;
import com.nexum.workos.domain.Project;
import com.nexum.workos.domain.ProjectMember;
import com.nexum.workos.domain.WorkflowState;
import com.nexum.workos.domain.WorkflowTransition;
import com.nexum.workos.repo.OrganizationMemberRepository;
import com.nexum.workos.repo.ProjectMemberRepository;
import com.nexum.workos.repo.ProjectRepository;
import com.nexum.workos.repo.WorkflowStateRepository;
import com.nexum.workos.repo.WorkflowTransitionRepository;
import com.nexum.workos.security.Perm;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProjectService {
  private record StateSeed(String code, String name, String color, String category, int order, boolean initial, boolean fin) {}

  /** 需要审批的流转边定义 */
  private record ApprovalEdge(String from, String to, String action, boolean requireReason) {}

  /**
   * 交付状态流默认值：草稿 → 待评审 → 已批准 → 执行中 → 待验收 → 已完成 / 已阻塞 / 已取消。
   *
   * <p>保留 {@code todo} / {@code reviewing} / {@code done} / {@code cancelled} 这些既有 code，
   * 历史项目与历史数据无需迁移；新项目以 {@code draft} 作为初始状态。</p>
   */
  private static final List<StateSeed> DEFAULT_STATES = List.of(
      new StateSeed("draft", "草稿", "#94a3b8", "backlog", 0, true, false),
      new StateSeed("pending_review", "待评审", "#f59e0b", "review", 1, false, false),
      new StateSeed("approved", "已批准", "#0ea5e9", "in_progress", 2, false, false),
      new StateSeed("in_progress", "执行中", "#6366f1", "in_progress", 3, false, false),
      new StateSeed("pending_acceptance", "待验收", "#f97316", "review", 4, false, false),
      new StateSeed("done", "已完成", "#10b981", "done", 5, false, true),
      new StateSeed("blocked", "已阻塞", "#ef4444", "blocked", 6, false, false),
      new StateSeed("cancelled", "已取消", "#64748b", "cancelled", 7, false, true),
      new StateSeed("todo", "待处理", "#3b82f6", "todo", 8, false, false),
      new StateSeed("reviewing", "待审核", "#f59e0b", "review", 9, false, false));

  /** 必须走审批接口的状态迁移：from → (to, 动作, 是否需要原因) */
  private static final List<ApprovalEdge> APPROVAL_EDGES = List.of(
      new ApprovalEdge("pending_review", "approved", "approve", false),
      new ApprovalEdge("pending_review", "draft", "reject", true),
      new ApprovalEdge("pending_acceptance", "done", "accept", false),
      new ApprovalEdge("pending_acceptance", "in_progress", "reject", true));

  private final ProjectRepository projects;
  private final ProjectMemberRepository projectMembers;
  private final OrganizationMemberRepository orgMembers;
  private final WorkflowStateRepository states;
  private final WorkflowTransitionRepository transitions;
  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;

  public ProjectService(ProjectRepository projects, ProjectMemberRepository projectMembers,
      OrganizationMemberRepository orgMembers, WorkflowStateRepository states,
      WorkflowTransitionRepository transitions, NamedParameterJdbcTemplate jdbc, AuditService audit) {
    this.projects = projects;
    this.projectMembers = projectMembers;
    this.orgMembers = orgMembers;
    this.states = states;
    this.transitions = transitions;
    this.jdbc = jdbc;
    this.audit = audit;
  }

  public record ProjectView(UUID id, UUID organizationId, UUID workspaceId, String name, String code,
      String description, String icon, String color, String type, UUID ownerUserId, String status,
      LocalDate startDate, LocalDate endDate, BigDecimal budget, int progress, long taskCount, long doneCount,
      Instant createdAt) {}

  public record MemberView(UUID userId, String username, String nickname, String roleCode) {}

  public record StateView(String code, String name, String color, String category, int sortOrder, boolean isInitial, boolean isFinal) {}

  public List<ProjectView> list(CurrentUser user, UUID organizationId, String keyword) {
    user.require(organizationId, Perm.PROJECT_VIEW);
    boolean all = user.can(organizationId, Perm.PROJECT_MANAGE_MEMBERS);
    String scope = all ? "" : " and exists (select 1 from project_members pm where pm.project_id = p.id and pm.user_id = :userId and pm.deleted_at is null)";
    Map<String, Object> params = new java.util.HashMap<>();
    params.put("orgId", organizationId);
    params.put("userId", user.id());
    String sql = """
        select p.*, (select count(*) from tasks t where t.project_id = p.id and t.deleted_at is null) as task_count,
               (select count(*) from tasks t where t.project_id = p.id and t.deleted_at is null and t.status = 'done') as done_count
        from projects p
        where p.organization_id = :orgId and p.deleted_at is null
        """ + scope + " order by p.created_at desc";
    return jdbc.query(sql, params, (rs, i) -> new ProjectView(
        rs.getObject("id", UUID.class), rs.getObject("organization_id", UUID.class),
        rs.getObject("workspace_id", UUID.class), rs.getString("name"), rs.getString("code"),
        rs.getString("description"), rs.getString("icon"), rs.getString("color"), rs.getString("type"),
        rs.getObject("owner_user_id", UUID.class), rs.getString("status"),
        rs.getDate("start_date") == null ? null : rs.getDate("start_date").toLocalDate(),
        rs.getDate("end_date") == null ? null : rs.getDate("end_date").toLocalDate(),
        rs.getBigDecimal("budget"), rs.getInt("progress"), rs.getLong("task_count"), rs.getLong("done_count"),
        rs.getTimestamp("created_at").toInstant()));
  }

  @Transactional
  public ProjectView create(CurrentUser user, UUID organizationId, UUID workspaceId, String name, String code,
      String description, String color, UUID ownerUserId, LocalDate startDate, LocalDate endDate) {
    user.require(organizationId, Perm.PROJECT_CREATE);
    if (projects.existsByWorkspaceIdAndCodeAndDeletedAtIsNull(workspaceId, code)) {
      throw ApiException.duplicate("项目编码在该工作空间内已存在");
    }
    Project project = new Project();
    project.setOrganizationId(organizationId);
    project.setWorkspaceId(workspaceId);
    project.setName(name);
    project.setCode(code);
    project.setDescription(description);
    project.setColor(color == null ? "#2563eb" : color);
    project.setType("general");
    project.setOwnerUserId(ownerUserId == null ? user.id() : ownerUserId);
    project.setStatus("planning");
    project.setStartDate(startDate);
    project.setEndDate(endDate);
    project.setProgress(0);
    project.setCreatedBy(user.id());
    projects.save(project);

    for (StateSeed seed : DEFAULT_STATES) {
      WorkflowState state = new WorkflowState();
      state.setProjectId(project.getId());
      state.setCode(seed.code());
      state.setName(seed.name());
      state.setColor(seed.color());
      state.setCategory(seed.category());
      state.setSortOrder(seed.order());
      state.setInitial(seed.initial());
      state.setFinalState(seed.fin());
      states.save(state);
    }
    for (StateSeed from : DEFAULT_STATES) {
      for (StateSeed to : DEFAULT_STATES) {
        if (from.code().equals(to.code())) continue;
        WorkflowTransition transition = new WorkflowTransition();
        transition.setProjectId(project.getId());
        transition.setFromState(from.code());
        transition.setToState(to.code());
        transition.setRequireComment("blocked".equals(to.code()) || "cancelled".equals(to.code()));
        // 评审/验收结论必须由审批接口落地，普通状态修改被拒绝
        for (ApprovalEdge edge : APPROVAL_EDGES) {
          if (edge.from().equals(from.code()) && edge.to().equals(to.code())) {
            transition.setRequiresApproval(true);
            transition.setApprovalAction(edge.action());
            transition.setRequireComment(edge.requireReason());
          }
        }
        transitions.save(transition);
      }
    }

    ProjectMember member = new ProjectMember();
    member.setProjectId(project.getId());
    member.setUserId(project.getOwnerUserId());
    member.setRoleCode("admin");
    projectMembers.save(member);

    audit.log(organizationId, user, "project", "project.create", "project", project.getId(), "success");
    return new ProjectView(project.getId(), organizationId, workspaceId, project.getName(), project.getCode(),
        project.getDescription(), project.getIcon(), project.getColor(), project.getType(), project.getOwnerUserId(),
        project.getStatus(), project.getStartDate(), project.getEndDate(), project.getBudget(), 0, 0, 0,
        project.getCreatedAt());
  }

  public Project requireProject(CurrentUser user, UUID projectId, String permission) {
    Project project = projects.findByIdAndDeletedAtIsNull(projectId)
        .orElseThrow(() -> ApiException.notFound("项目不存在"));
    user.requireOrg(project.getOrganizationId());
    if (user.can(project.getOrganizationId(), permission)) return project;
    ProjectMember member = projectMembers.findByProjectIdAndUserIdAndDeletedAtIsNull(projectId, user.id()).orElse(null);
    if (member != null && projectRoleAllows(member.getRoleCode(), permission)) return project;
    throw ApiException.forbidden("没有项目权限：" + permission);
  }

  private static boolean projectRoleAllows(String roleCode, String permission) {
    Set<String> admin = Set.of(Perm.PROJECT_VIEW, Perm.PROJECT_UPDATE, Perm.PROJECT_ARCHIVE, Perm.PROJECT_DELETE,
        Perm.PROJECT_MANAGE_MEMBERS, Perm.PROJECT_MANAGE_WORKFLOW, Perm.TASK_VIEW, Perm.TASK_CREATE,
        Perm.TASK_UPDATE, Perm.TASK_ASSIGN, Perm.TASK_DELETE, Perm.TASK_COMMENT, Perm.TASK_BULK_UPDATE,
        Perm.TASK_APPROVE, Perm.TASK_ATTACHMENT, Perm.MILESTONE_VIEW, Perm.MILESTONE_MANAGE,
        Perm.PROJECT_EXPORT, Perm.PROJECT_OPS_VIEW,
        Perm.TAG_VIEW, Perm.TAG_CREATE, Perm.TAG_UPDATE, Perm.TAG_DELETE);
    Set<String> member = Set.of(Perm.PROJECT_VIEW, Perm.TASK_VIEW, Perm.TASK_CREATE, Perm.TASK_UPDATE,
        Perm.TASK_COMMENT, Perm.TASK_ATTACHMENT, Perm.MILESTONE_VIEW, Perm.PROJECT_OPS_VIEW,
        Perm.TAG_VIEW, Perm.TAG_CREATE);
    Set<String> viewer = Set.of(Perm.PROJECT_VIEW, Perm.TASK_VIEW, Perm.TAG_VIEW, Perm.MILESTONE_VIEW,
        Perm.PROJECT_OPS_VIEW);
    return switch (roleCode == null ? "viewer" : roleCode) {
      case "admin" -> admin.contains(permission);
      case "member" -> member.contains(permission);
      default -> viewer.contains(permission);
    };
  }

  public Map<String, Object> detail(CurrentUser user, UUID projectId) {
    Project project = requireProject(user, projectId, Perm.PROJECT_VIEW);
    List<StateView> stateViews = workflowStates(projectId);
    List<MemberView> memberViews = members(user, projectId);
    Map<String, Object> result = new java.util.LinkedHashMap<>();
    result.put("id", project.getId());
    result.put("organizationId", project.getOrganizationId());
    result.put("workspaceId", project.getWorkspaceId());
    result.put("name", project.getName());
    result.put("code", project.getCode());
    result.put("description", project.getDescription());
    result.put("color", project.getColor());
    result.put("status", project.getStatus());
    result.put("ownerUserId", project.getOwnerUserId());
    result.put("startDate", project.getStartDate());
    result.put("endDate", project.getEndDate());
    result.put("budget", project.getBudget());
    result.put("progress", project.getProgress());
    result.put("states", stateViews);
    result.put("members", memberViews);
    return result;
  }

  public List<StateView> workflowStates(UUID projectId) {
    return states.findByProjectIdOrderBySortOrderAsc(projectId).stream()
        .map(s -> new StateView(s.getCode(), s.getName(), s.getColor(), s.getCategory(), s.getSortOrder(),
            s.isInitial(), s.isFinalState()))
        .toList();
  }

  public List<MemberView> members(CurrentUser user, UUID projectId) {
    requireProject(user, projectId, Perm.PROJECT_VIEW);
    return jdbc.query("""
        select u.id as user_id, u.username, u.nickname, pm.role_code
        from project_members pm join users u on u.id = pm.user_id
        where pm.project_id = :projectId and pm.deleted_at is null order by pm.created_at
        """, Map.of("projectId", projectId), (rs, i) -> new MemberView(
        rs.getObject("user_id", UUID.class), rs.getString("username"), rs.getString("nickname"), rs.getString("role_code")));
  }

  @Transactional
  public MemberView addMember(CurrentUser user, UUID projectId, UUID userId, String roleCode) {
    Project project = requireProject(user, projectId, Perm.PROJECT_MANAGE_MEMBERS);
    OrganizationMember orgMember =
        orgMembers.findByOrganizationIdAndUserIdAndDeletedAtIsNull(project.getOrganizationId(), userId).orElse(null);
    if (orgMember == null) throw ApiException.conflict("该用户不是组织成员");
    if (!"active".equals(orgMember.getStatus())) throw ApiException.conflict("该用户的组织成员状态不可用");
    ProjectMember existing = projectMembers.findByProjectIdAndUserIdAndDeletedAtIsNull(projectId, userId).orElse(null);
    if (existing != null) throw ApiException.duplicate("该用户已是项目成员");
    ProjectMember member = new ProjectMember();
    member.setProjectId(projectId);
    member.setUserId(userId);
    member.setRoleCode(roleCode == null || roleCode.isBlank() ? "member" : roleCode);
    projectMembers.save(member);
    audit.log(project.getOrganizationId(), user, "project", "project.member.add", "project", projectId, "success");
    return new MemberView(userId, null, null, member.getRoleCode());
  }

  @Transactional
  public void removeMember(CurrentUser user, UUID projectId, UUID userId) {
    Project project = requireProject(user, projectId, Perm.PROJECT_MANAGE_MEMBERS);
    ProjectMember member = projectMembers.findByProjectIdAndUserIdAndDeletedAtIsNull(projectId, userId)
        .orElseThrow(() -> ApiException.notFound("项目成员不存在"));
    member.setDeletedAt(Instant.now());
    projectMembers.save(member);
    audit.log(project.getOrganizationId(), user, "project", "project.member.remove", "project", projectId, "success");
  }

  @Transactional
  public Project update(CurrentUser user, UUID projectId, Map<String, Object> patch) {
    Project project = requireProject(user, projectId, Perm.PROJECT_UPDATE);
    if (patch.containsKey("name")) project.setName(String.valueOf(patch.get("name")));
    if (patch.containsKey("description")) project.setDescription(String.valueOf(patch.get("description")));
    if (patch.containsKey("status")) project.setStatus(String.valueOf(patch.get("status")));
    if (patch.containsKey("color")) project.setColor(String.valueOf(patch.get("color")));
    if (patch.containsKey("progress")) project.setProgress(((Number) patch.get("progress")).intValue());
    if (patch.containsKey("startDate") && patch.get("startDate") != null) {
      project.setStartDate(LocalDate.parse(String.valueOf(patch.get("startDate"))));
    }
    if (patch.containsKey("endDate") && patch.get("endDate") != null) {
      project.setEndDate(LocalDate.parse(String.valueOf(patch.get("endDate"))));
    }
    projects.save(project);
    audit.log(project.getOrganizationId(), user, "project", "project.update", "project", projectId, "success");
    return project;
  }

  @Transactional
  public void archive(CurrentUser user, UUID projectId) {
    Project project = requireProject(user, projectId, Perm.PROJECT_ARCHIVE);
    project.setStatus("archived");
    projects.save(project);
    audit.log(project.getOrganizationId(), user, "project", "project.archive", "project", projectId, "success");
  }

  @Transactional
  public void delete(CurrentUser user, UUID projectId) {
    Project project = requireProject(user, projectId, Perm.PROJECT_DELETE);
    project.setDeletedAt(Instant.now());
    projects.save(project);
    audit.log(project.getOrganizationId(), user, "project", "project.delete", "project", projectId, "success");
  }

  public Map<String, Object> statistics(CurrentUser user, UUID projectId) {
    Project project = requireProject(user, projectId, Perm.PROJECT_VIEW);
    List<Map<String, Object>> byStatus = jdbc.queryForList("""
        select status, count(*) as total from tasks where project_id = :id and deleted_at is null group by status
        """, Map.of("id", projectId));
    List<Map<String, Object>> byPriority = jdbc.queryForList("""
        select priority, count(*) as total from tasks where project_id = :id and deleted_at is null group by priority
        """, Map.of("id", projectId));
    List<Map<String, Object>> byAssignee = jdbc.queryForList("""
        select coalesce(u.nickname, '未分配') as assignee, count(*) as total
        from tasks t left join users u on u.id = t.assignee_id
        where t.project_id = :id and t.deleted_at is null group by u.nickname order by total desc
        """, Map.of("id", projectId));
    Map<String, Object> totals = jdbc.queryForMap("""
        select count(*) as total,
               count(*) filter (where status = 'done') as done,
               count(*) filter (where due_at < now() and status not in ('done','cancelled')) as overdue,
               count(*) filter (where status = 'blocked') as blocked
        from tasks where project_id = :id and deleted_at is null
        """, Map.of("id", projectId));
    long total = ((Number) totals.get("total")).longValue();
    long done = ((Number) totals.get("done")).longValue();
    Map<String, Object> result = new java.util.LinkedHashMap<>();
    result.put("projectId", projectId);
    result.put("projectName", project.getName());
    result.put("total", total);
    result.put("done", done);
    result.put("overdue", totals.get("overdue"));
    result.put("blocked", totals.get("blocked"));
    result.put("completionRate", total == 0 ? 0 : Math.round(done * 1000.0 / total) / 10.0);
    result.put("byStatus", byStatus);
    result.put("byPriority", byPriority);
    result.put("byAssignee", byAssignee);
    return result;
  }
}
