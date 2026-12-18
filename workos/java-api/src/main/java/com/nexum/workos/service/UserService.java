package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.domain.User;
import com.nexum.workos.repo.UserRepository;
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
public class UserService {
  private final UserRepository users;
  private final AuditService audit;
  private final NamedParameterJdbcTemplate jdbc;

  public UserService(UserRepository users, AuditService audit, NamedParameterJdbcTemplate jdbc) {
    this.users = users;
    this.audit = audit;
    this.jdbc = jdbc;
  }

  public record UserView(UUID id, String username, String email, String phone, String nickname, String avatarUrl,
      String timezone, String locale, String status, String taskView, Instant lastLoginAt, Instant createdAt) {}

  public record ProfileView(UUID id, String username, String email, String phone, String nickname, String avatarUrl,
      String bio, String timezone, String locale, String status, String taskView, UUID defaultOrganizationId,
      UUID defaultWorkspaceId, Instant lastLoginAt, Instant createdAt) {}

  public UserView toView(User user) {
    return new UserView(user.getId(), user.getUsername(), user.getEmail(), user.getPhone(), user.getNickname(),
        user.getAvatarUrl(), user.getTimezone(), user.getLocale(), user.getStatus(), user.getTaskView(),
        user.getLastLoginAt(), user.getCreatedAt());
  }

  public ProfileView profile(User user) {
    return new ProfileView(user.getId(), user.getUsername(), user.getEmail(), user.getPhone(), user.getNickname(),
        user.getAvatarUrl(), user.getBio(), user.getTimezone(), user.getLocale(), user.getStatus(), user.getTaskView(),
        user.getDefaultOrganizationId(), user.getDefaultWorkspaceId(), user.getLastLoginAt(), user.getCreatedAt());
  }

  public PageResult<UserView> list(CurrentUser actor, UUID organizationId, String keyword, int page, int size) {
    actor.require(organizationId, Perm.ORG_VIEW);
    Map<String, Object> params = new HashMap<>();
    params.put("orgId", organizationId);
    params.put("limit", size);
    params.put("offset", page * size);
    String filter = "";
    if (keyword != null && !keyword.isBlank()) {
      filter = " and (u.username ilike :keyword or u.nickname ilike :keyword or u.email ilike :keyword)";
      params.put("keyword", "%" + keyword.trim() + "%");
    }
    String base = """
        from users u join organization_members m on m.user_id = u.id
        where m.organization_id = :orgId and m.deleted_at is null and u.deleted_at is null
        """ + filter;
    List<UserView> items = jdbc.query("select u.* " + base + " order by u.created_at desc limit :limit offset :offset",
        params, (rs, i) -> new UserView(
            rs.getObject("id", UUID.class), rs.getString("username"), rs.getString("email"), rs.getString("phone"),
            rs.getString("nickname"), rs.getString("avatar_url"), rs.getString("timezone"), rs.getString("locale"),
            rs.getString("status"), rs.getString("task_view"),
            rs.getTimestamp("last_login_at") == null ? null : rs.getTimestamp("last_login_at").toInstant(),
            rs.getTimestamp("created_at").toInstant()));
    Long total = jdbc.queryForObject("select count(*) " + base, params, Long.class);
    return PageResult.of(items, total == null ? 0 : total, page, size);
  }

  @Transactional
  public ProfileView updateProfile(CurrentUser actor, UUID userId, Map<String, Object> patch) {
    User user = users.findByIdAndDeletedAtIsNull(userId).orElseThrow(() -> ApiException.notFound("用户不存在"));
    boolean self = actor.id().equals(userId);
    if (!self) {
      user.getDefaultOrganizationId();
      boolean admin = actor.platformAdmin() || actor.orgPermissions().values().stream()
          .anyMatch(perms -> perms.contains(Perm.ORG_MANAGE_MEMBERS));
      if (!admin) throw ApiException.forbidden("不能修改其他用户的资料");
    }
    if (patch.containsKey("nickname")) user.setNickname(String.valueOf(patch.get("nickname")));
    if (patch.containsKey("avatarUrl")) user.setAvatarUrl(patch.get("avatarUrl") == null ? null : String.valueOf(patch.get("avatarUrl")));
    if (patch.containsKey("bio")) user.setBio(patch.get("bio") == null ? null : String.valueOf(patch.get("bio")));
    if (patch.containsKey("timezone")) user.setTimezone(String.valueOf(patch.get("timezone")));
    if (patch.containsKey("locale")) user.setLocale(String.valueOf(patch.get("locale")));
    if (patch.containsKey("taskView")) user.setTaskView(String.valueOf(patch.get("taskView")));
    if (patch.containsKey("phone")) user.setPhone(patch.get("phone") == null ? null : String.valueOf(patch.get("phone")));
    if (patch.containsKey("defaultOrganizationId") && patch.get("defaultOrganizationId") != null) {
      user.setDefaultOrganizationId(UUID.fromString(String.valueOf(patch.get("defaultOrganizationId"))));
    }
    if (patch.containsKey("defaultWorkspaceId") && patch.get("defaultWorkspaceId") != null) {
      user.setDefaultWorkspaceId(UUID.fromString(String.valueOf(patch.get("defaultWorkspaceId"))));
    }
    users.save(user);
    audit.log(user.getDefaultOrganizationId(), actor, "user", "user.update", "user", userId, "success");
    return profile(user);
  }

  @Transactional
  public void setStatus(CurrentUser actor, UUID userId, String status) {
    User user = users.findByIdAndDeletedAtIsNull(userId).orElseThrow(() -> ApiException.notFound("用户不存在"));
    if (user.getId().equals(actor.id())) throw ApiException.conflict("不能禁用自己");
    if (!actor.platformAdmin()) {
      boolean manager = actor.orgPermissions().values().stream()
          .anyMatch(perms -> perms.contains(Perm.ORG_MANAGE_MEMBERS));
      if (!manager) throw ApiException.forbidden("缺少权限：" + Perm.ORG_MANAGE_MEMBERS);
    }
    user.setStatus(status);
    users.save(user);
    audit.log(user.getDefaultOrganizationId(), actor, "user", "user.status." + status, "user", userId, "success");
  }

  public List<Map<String, Object>> loginHistory(CurrentUser actor, UUID userId, int limit) {
    if (!actor.id().equals(userId) && !actor.platformAdmin()) {
      throw ApiException.forbidden("只能查看自己的登录记录");
    }
    return jdbc.queryForList("""
        select ip, device, user_agent, success, failure_reason, created_at from login_logs
        where user_id = :userId order by created_at desc limit :limit
        """, Map.of("userId", userId, "limit", limit));
  }
}
