package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.domain.Milestone;
import com.nexum.workos.domain.Project;
import com.nexum.workos.repo.MilestoneRepository;
import com.nexum.workos.security.Perm;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 里程碑服务：项目交付节点，聚合任务完成度。
 *
 * <p>列表使用一条聚合查询带出每个里程碑的任务总数与完成数，避免按里程碑逐条统计导致 N+1。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Service
public class MilestoneService {
  private final MilestoneRepository milestones;
  private final ProjectService projects;
  private final AuditService audit;
  private final NamedParameterJdbcTemplate jdbc;

  public MilestoneService(MilestoneRepository milestones, ProjectService projects, AuditService audit,
      NamedParameterJdbcTemplate jdbc) {
    this.milestones = milestones;
    this.projects = projects;
    this.audit = audit;
    this.jdbc = jdbc;
  }

  /** 里程碑视图（含任务聚合） */
  public record MilestoneView(UUID id, UUID projectId, String name, String description, Instant dueAt,
      String status, int sortOrder, long taskTotal, long taskDone, long taskOverdue, int progress) {}

  /**
   * 列出项目里程碑及任务聚合。
   *
   * @param user 当前用户
   * @param projectId 项目 ID
   * @return 里程碑列表
   */
  public List<MilestoneView> list(CurrentUser user, UUID projectId) {
    projects.requireProject(user, projectId, Perm.MILESTONE_VIEW);
    return jdbc.query("""
        select m.id, m.project_id, m.name, m.description, m.due_at, m.status, m.sort_order,
               count(t.id) as task_total,
               count(t.id) filter (where t.status = 'done') as task_done,
               count(t.id) filter (where t.due_at < now() and t.status not in ('done','cancelled')) as task_overdue
          from milestones m
          left join tasks t on t.milestone_id = m.id and t.deleted_at is null
         where m.project_id = :projectId and m.deleted_at is null
         group by m.id
         order by m.sort_order asc, m.due_at asc nulls last
        """, Map.of("projectId", projectId), (rs, i) -> {
          long total = rs.getLong("task_total");
          long done = rs.getLong("task_done");
          int progress = total == 0 ? 0 : (int) Math.round(done * 100.0 / total);
          return new MilestoneView(rs.getObject("id", UUID.class), rs.getObject("project_id", UUID.class),
              rs.getString("name"), rs.getString("description"),
              rs.getTimestamp("due_at") == null ? null : rs.getTimestamp("due_at").toInstant(),
              rs.getString("status"), rs.getInt("sort_order"), total, done, rs.getLong("task_overdue"), progress);
        });
  }

  /**
   * 创建里程碑。
   *
   * @param user 当前用户
   * @param projectId 项目 ID
   * @param name 名称（项目内唯一）
   * @param description 描述
   * @param dueAt 截止时间
   * @param sortOrder 排序
   * @return 新建里程碑
   */
  @Transactional
  public MilestoneView create(CurrentUser user, UUID projectId, String name, String description, Instant dueAt,
      Integer sortOrder) {
    Project project = projects.requireProject(user, projectId, Perm.MILESTONE_MANAGE);
    if (name == null || name.isBlank()) throw new ApiException(com.nexum.workos.common.ErrorCode.VALIDATION_FAILED, "里程碑名称不能为空");
    if (milestones.existsByProjectIdAndNameAndDeletedAtIsNull(projectId, name.trim())) {
      throw ApiException.duplicate("里程碑名称已存在");
    }
    Milestone milestone = new Milestone();
    milestone.setOrganizationId(project.getOrganizationId());
    milestone.setProjectId(projectId);
    milestone.setName(name.trim());
    milestone.setDescription(description);
    milestone.setDueAt(dueAt);
    milestone.setStatus("planned");
    milestone.setSortOrder(sortOrder == null ? 0 : sortOrder);
    milestone.setCreatedBy(user.id());
    milestones.saveAndFlush(milestone);
    audit.log(project.getOrganizationId(), user, "project", "milestone.create", "milestone", milestone.getId(), "success");
    return new MilestoneView(milestone.getId(), projectId, milestone.getName(), milestone.getDescription(),
        milestone.getDueAt(), milestone.getStatus(), milestone.getSortOrder(), 0, 0, 0, 0);
  }

  /**
   * 更新里程碑（部分字段）。
   *
   * @param user 当前用户
   * @param milestoneId 里程碑 ID
   * @param patch 变更字段：name/description/dueAt/status/sortOrder
   * @return 更新后的里程碑
   */
  @Transactional
  public MilestoneView update(CurrentUser user, UUID milestoneId, Map<String, Object> patch) {
    Milestone milestone = milestones.findByIdAndDeletedAtIsNull(milestoneId)
        .orElseThrow(() -> ApiException.notFound("里程碑不存在"));
    Project project = projects.requireProject(user, milestone.getProjectId(), Perm.MILESTONE_MANAGE);
    if (patch.containsKey("name") && patch.get("name") != null) {
      String name = String.valueOf(patch.get("name")).trim();
      if (name.isEmpty()) throw new ApiException(com.nexum.workos.common.ErrorCode.VALIDATION_FAILED, "里程碑名称不能为空");
      milestone.setName(name);
    }
    if (patch.containsKey("description")) milestone.setDescription(patch.get("description") == null ? null : String.valueOf(patch.get("description")));
    if (patch.containsKey("dueAt")) {
      Object due = patch.get("dueAt");
      milestone.setDueAt(due == null || String.valueOf(due).isBlank() ? null : Instant.parse(String.valueOf(due)));
    }
    if (patch.containsKey("status") && patch.get("status") != null) milestone.setStatus(String.valueOf(patch.get("status")));
    if (patch.containsKey("sortOrder") && patch.get("sortOrder") != null) {
      milestone.setSortOrder(((Number) patch.get("sortOrder")).intValue());
    }
    milestones.saveAndFlush(milestone);
    audit.log(project.getOrganizationId(), user, "project", "milestone.update", "milestone", milestoneId, "success");
    return list(user, milestone.getProjectId()).stream()
        .filter(v -> v.id().equals(milestoneId)).findFirst()
        .orElseThrow(() -> ApiException.notFound("里程碑不存在"));
  }

  /**
   * 软删除里程碑，并解除任务关联。
   *
   * @param user 当前用户
   * @param milestoneId 里程碑 ID
   */
  @Transactional
  public void delete(CurrentUser user, UUID milestoneId) {
    Milestone milestone = milestones.findByIdAndDeletedAtIsNull(milestoneId)
        .orElseThrow(() -> ApiException.notFound("里程碑不存在"));
    Project project = projects.requireProject(user, milestone.getProjectId(), Perm.MILESTONE_MANAGE);
    jdbc.update("update tasks set milestone_id = null where milestone_id = :id", Map.of("id", milestoneId));
    milestone.setDeletedAt(Instant.now());
    milestones.saveAndFlush(milestone);
    audit.log(project.getOrganizationId(), user, "project", "milestone.delete", "milestone", milestoneId, "success");
  }
}
