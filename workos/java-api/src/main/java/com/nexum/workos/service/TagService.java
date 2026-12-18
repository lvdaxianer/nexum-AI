package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.domain.Tag;
import com.nexum.workos.domain.Task;
import com.nexum.workos.repo.TagRepository;
import com.nexum.workos.security.Perm;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TagService {
  private final TagRepository tags;
  private final TaskService tasks;
  private final AuditService audit;
  private final NamedParameterJdbcTemplate jdbc;

  public TagService(TagRepository tags, TaskService tasks, AuditService audit, NamedParameterJdbcTemplate jdbc) {
    this.tags = tags;
    this.tasks = tasks;
    this.audit = audit;
    this.jdbc = jdbc;
  }

  public record TagView(UUID id, UUID organizationId, UUID projectId, String name, String color, int usageCount) {}

  public List<TagView> list(CurrentUser user, UUID organizationId) {
    user.require(organizationId, Perm.TAG_VIEW);
    return tags.findActive(organizationId).stream()
        .map(t -> new TagView(t.getId(), t.getOrganizationId(), t.getProjectId(), t.getName(), t.getColor(), t.getUsageCount()))
        .toList();
  }

  @Transactional
  public TagView create(CurrentUser user, UUID organizationId, UUID projectId, String name, String color) {
    user.require(organizationId, Perm.TAG_CREATE);
    String trimmed = name == null ? "" : name.trim();
    if (trimmed.isEmpty()) throw new ApiException(com.nexum.workos.common.ErrorCode.VALIDATION_FAILED, "标签名不能为空");
    Map<String, Object> params = new java.util.HashMap<>();
    params.put("orgId", organizationId);
    params.put("name", trimmed);
    params.put("projectId", projectId);
    Integer exists = jdbc.queryForObject("""
        select count(*) from tags
        where organization_id = :orgId and deleted_at is null and lower(name) = lower(:name)
          and coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid)
            = coalesce(cast(:projectId as uuid), '00000000-0000-0000-0000-000000000000'::uuid)
        """, params, Integer.class);
    if (exists != null && exists > 0) throw ApiException.duplicate("标签已存在");
    Tag tag = new Tag();
    tag.setOrganizationId(organizationId);
    tag.setProjectId(projectId);
    tag.setName(trimmed);
    tag.setColor(color == null || color.isBlank() ? "#2563eb" : color);
    tag.setStatus("active");
    tags.save(tag);
    audit.log(organizationId, user, "tag", "tag.create", "tag", tag.getId(), "success");
    return new TagView(tag.getId(), organizationId, projectId, tag.getName(), tag.getColor(), 0);
  }

  @Transactional
  public void delete(CurrentUser user, UUID tagId) {
    Tag tag = tags.findByIdAndDeletedAtIsNull(tagId).orElseThrow(() -> ApiException.notFound("标签不存在"));
    user.require(tag.getOrganizationId(), Perm.TAG_DELETE);
    tag.setDeletedAt(Instant.now());
    tags.save(tag);
    audit.log(tag.getOrganizationId(), user, "tag", "tag.delete", "tag", tagId, "success");
  }

  @Transactional
  public void addToTask(CurrentUser user, UUID taskId, UUID tagId) {
    Task task = tasks.requireTask(user, taskId, Perm.TASK_UPDATE);
    Tag tag = tags.findByIdAndDeletedAtIsNull(tagId).orElseThrow(() -> ApiException.notFound("标签不存在"));
    if (!tag.getOrganizationId().equals(task.getOrganizationId())) throw ApiException.conflict("标签不属于同一组织");
    int inserted = jdbc.update("insert into task_tags (task_id, tag_id) values (:taskId, :tagId) on conflict do nothing",
        Map.of("taskId", taskId, "tagId", tagId));
    if (inserted > 0) {
      jdbc.update("update tags set usage_count = usage_count + 1 where id = :id", Map.of("id", tagId));
      audit.log(task.getOrganizationId(), user, "tag", "tag.attach", "task", taskId, "success");
    }
  }

  @Transactional
  public void removeFromTask(CurrentUser user, UUID taskId, UUID tagId) {
    Task task = tasks.requireTask(user, taskId, Perm.TASK_UPDATE);
    int removed = jdbc.update("delete from task_tags where task_id = :taskId and tag_id = :tagId",
        Map.of("taskId", taskId, "tagId", tagId));
    if (removed > 0) {
      jdbc.update("update tags set usage_count = greatest(usage_count - 1, 0) where id = :id", Map.of("id", tagId));
      audit.log(task.getOrganizationId(), user, "tag", "tag.detach", "task", taskId, "success");
    }
  }

  public List<TagView> ofTask(CurrentUser user, UUID taskId) {
    tasks.requireTask(user, taskId, Perm.TASK_VIEW);
    return jdbc.query("""
        select t.* from tags t join task_tags tt on tt.tag_id = t.id
        where tt.task_id = :taskId and t.deleted_at is null
        """, Map.of("taskId", taskId), (rs, i) -> new TagView(
        rs.getObject("id", UUID.class), rs.getObject("organization_id", UUID.class),
        rs.getObject("project_id", UUID.class), rs.getString("name"), rs.getString("color"),
        rs.getInt("usage_count")));
  }
}
