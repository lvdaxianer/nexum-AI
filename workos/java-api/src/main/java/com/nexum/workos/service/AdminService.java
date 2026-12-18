package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.domain.Announcement;
import com.nexum.workos.domain.FeatureFlag;
import com.nexum.workos.domain.SystemConfig;
import com.nexum.workos.repo.AnnouncementRepository;
import com.nexum.workos.repo.FeatureFlagRepository;
import com.nexum.workos.repo.JobExecutionRepository;
import com.nexum.workos.repo.SystemConfigRepository;
import com.nexum.workos.security.Perm;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AdminService {
  private final AnnouncementRepository announcements;
  private final FeatureFlagRepository flags;
  private final SystemConfigRepository configs;
  private final JobExecutionRepository jobs;
  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;

  public AdminService(AnnouncementRepository announcements, FeatureFlagRepository flags,
      SystemConfigRepository configs, JobExecutionRepository jobs, NamedParameterJdbcTemplate jdbc,
      AuditService audit) {
    this.announcements = announcements;
    this.flags = flags;
    this.configs = configs;
    this.jobs = jobs;
    this.jdbc = jdbc;
    this.audit = audit;
  }

  public PageResult<Map<String, Object>> auditLogs(CurrentUser user, Map<String, String> filters, int page, int size) {
    if (!user.platformAdmin()) {
      boolean allowed = user.orgPermissions().values().stream().anyMatch(perms -> perms.contains(Perm.AUDIT_VIEW));
      if (!allowed) throw ApiException.forbidden("缺少权限：" + Perm.AUDIT_VIEW);
    }
    StringBuilder where = new StringBuilder(" where 1 = 1");
    Map<String, Object> params = new HashMap<>();
    if (filters.containsKey("organizationId")) {
      where.append(" and organization_id = :orgId");
      params.put("orgId", UUID.fromString(filters.get("organizationId")));
    } else if (!user.platformAdmin()) {
      where.append(" and organization_id in (:orgIds)");
      params.put("orgIds", user.orgPermissions().keySet().isEmpty() ? List.of(UUID.randomUUID()) : user.orgPermissions().keySet());
    }
    if (filters.containsKey("module")) {
      where.append(" and module = :module");
      params.put("module", filters.get("module"));
    }
    if (filters.containsKey("action")) {
      where.append(" and action like :action");
      params.put("action", filters.get("action") + "%");
    }
    if (filters.containsKey("actorId")) {
      where.append(" and actor_id = :actorId");
      params.put("actorId", UUID.fromString(filters.get("actorId")));
    }
    if (filters.containsKey("result")) {
      where.append(" and result = :result");
      params.put("result", filters.get("result"));
    }
    if (filters.containsKey("from")) {
      where.append(" and created_at >= :from");
      params.put("from", java.time.OffsetDateTime.parse(filters.get("from")));
    }
    if (filters.containsKey("to")) {
      where.append(" and created_at <= :to");
      params.put("to", java.time.OffsetDateTime.parse(filters.get("to")));
    }
    params.put("limit", size);
    params.put("offset", page * size);
    List<Map<String, Object>> items = jdbc.queryForList(
        "select * from audit_logs" + where + " order by created_at desc limit :limit offset :offset", params);
    Long total = jdbc.queryForObject("select count(*) from audit_logs" + where, params, Long.class);
    return PageResult.of(items, total == null ? 0 : total, page, size);
  }

  public PageResult<Map<String, Object>> loginLogs(CurrentUser user, Map<String, String> filters, int page, int size) {
    if (!user.platformAdmin()) {
      boolean allowed = user.orgPermissions().values().stream()
          .anyMatch(perms -> perms.contains(Perm.AUDIT_VIEW) || perms.contains("security_log.view"));
      if (!allowed) throw ApiException.forbidden("缺少权限：security_log.view");
    }
    StringBuilder where = new StringBuilder(" where 1 = 1");
    Map<String, Object> params = new HashMap<>();
    if (filters.containsKey("username")) {
      where.append(" and username ilike :username");
      params.put("username", "%" + filters.get("username") + "%");
    }
    if (filters.containsKey("success")) {
      where.append(" and success = :success");
      params.put("success", Boolean.parseBoolean(filters.get("success")));
    }
    params.put("limit", size);
    params.put("offset", page * size);
    List<Map<String, Object>> items = jdbc.queryForList(
        "select * from login_logs" + where + " order by created_at desc limit :limit offset :offset", params);
    Long total = jdbc.queryForObject("select count(*) from login_logs" + where, params, Long.class);
    return PageResult.of(items, total == null ? 0 : total, page, size);
  }

  public List<Map<String, Object>> jobExecutions(CurrentUser user) {
    requireOperationPermission(user, Perm.OPERATION_VIEW);
    return jdbc.queryForList("""
        select id, job_name, job_key, status, attempts, max_attempts, last_error, scheduled_at, started_at, finished_at
        from job_executions order by created_at desc limit 100
        """, Map.of());
  }

  public List<Map<String, Object>> listAnnouncements(CurrentUser user, boolean publishedOnly) {
    if (publishedOnly) {
      return jdbc.queryForList("""
          select id, title, content, level, pinned, publish_at, expire_at from announcements
          where status = 'published'
            and (publish_at is null or publish_at <= now())
            and (expire_at is null or expire_at > now())
          order by pinned desc, publish_at desc
          """, Map.of());
    }
    requireOperationPermission(user, Perm.OPERATION_MANAGE_ANNOUNCEMENT);
    return jdbc.queryForList("select * from announcements order by created_at desc", Map.of());
  }

  @Transactional
  public Announcement createAnnouncement(CurrentUser user, String title, String content, String level, Instant publishAt,
      Instant expireAt, boolean pinned) {
    requireOperationPermission(user, Perm.OPERATION_MANAGE_ANNOUNCEMENT);
    Announcement announcement = new Announcement();
    announcement.setTitle(title);
    announcement.setContent(content);
    announcement.setLevel(level == null ? "info" : level);
    announcement.setAudience("all");
    announcement.setStatus(publishAt == null ? "published" : "scheduled");
    announcement.setPinned(pinned);
    announcement.setPublishAt(publishAt == null ? Instant.now() : publishAt);
    announcement.setExpireAt(expireAt);
    announcement.setCreatedBy(user.id());
    announcements.save(announcement);
    audit.log(null, user, "operation", "announcement.create", "announcement", announcement.getId(), "success");
    return announcement;
  }

  @Transactional
  public void publishAnnouncement(CurrentUser user, UUID id) {
    requireOperationPermission(user, Perm.OPERATION_MANAGE_ANNOUNCEMENT);
    Announcement announcement = announcements.findById(id).orElseThrow(() -> ApiException.notFound("公告不存在"));
    announcement.setStatus("published");
    announcement.setPublishAt(Instant.now());
    announcements.save(announcement);
    audit.log(null, user, "operation", "announcement.publish", "announcement", id, "success");
  }

  @Transactional
  public void withdrawAnnouncement(CurrentUser user, UUID id) {
    requireOperationPermission(user, Perm.OPERATION_MANAGE_ANNOUNCEMENT);
    Announcement announcement = announcements.findById(id).orElseThrow(() -> ApiException.notFound("公告不存在"));
    announcement.setStatus("withdrawn");
    announcements.save(announcement);
    audit.log(null, user, "operation", "announcement.withdraw", "announcement", id, "success");
  }

  public List<FeatureFlag> listFlags(CurrentUser user) {
    requireOperationPermission(user, Perm.OPERATION_MANAGE_FLAG);
    return flags.findAll();
  }

  @Transactional
  public FeatureFlag updateFlag(CurrentUser user, String key, boolean enabled) {
    requireOperationPermission(user, Perm.OPERATION_MANAGE_FLAG);
    FeatureFlag flag = flags.findById(key).orElseThrow(() -> ApiException.notFound("功能开关不存在"));
    flag.setEnabled(enabled);
    flags.save(flag);
    audit.log(null, user, "operation", "feature_flag.update", "feature_flag", key, "success");
    return flag;
  }

  public List<SystemConfig> listConfigs(CurrentUser user) {
    requireOperationPermission(user, Perm.OPERATION_MANAGE_CONFIG);
    return configs.findAll();
  }

  @Transactional
  public SystemConfig updateConfig(CurrentUser user, String key, String value) {
    requireOperationPermission(user, Perm.OPERATION_MANAGE_CONFIG);
    SystemConfig config = configs.findById(key).orElseThrow(() -> ApiException.notFound("配置项不存在"));
    config.setValue(value);
    configs.save(config);
    audit.log(null, user, "operation", "system_config.update", "system_config", key, "success");
    return config;
  }

  private void requireOperationPermission(CurrentUser user, String permission) {
    if (user.platformAdmin() || user.has(permission)) return;
    throw ApiException.forbidden("缺少权限：" + permission);
  }
}
