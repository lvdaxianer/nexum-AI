package com.nexum.workos.security;

import com.nexum.workos.common.CurrentUser;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class PermissionService {
  private final NamedParameterJdbcTemplate jdbc;

  public PermissionService(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public boolean isPlatformAdmin(UUID userId) {
    Integer count = jdbc.queryForObject("""
        select count(*) from user_roles ur
        join roles r on r.id = ur.role_id
        where ur.user_id = :userId and ur.deleted_at is null and r.scope = 'platform'
          and r.code in ('platform_admin') and r.deleted_at is null
          and (ur.expires_at is null or ur.expires_at > now())
          and (r.expires_at is null or r.expires_at > now())
        """, Map.of("userId", userId), Integer.class);
    return count != null && count > 0;
  }

  /** 组织内置角色 → 权限集合；自定义角色走 role_permissions */
  public static Set<String> builtinPermissions(String roleCode) {
    return switch (roleCode == null ? "member" : roleCode) {
      case "owner", "admin" -> Perm.ORG_ADMIN;
      case "manager" -> Perm.ORG_MANAGER;
      case "guest" -> Perm.ORG_GUEST;
      default -> Perm.ORG_MEMBER;
    };
  }

  /** 组织内置角色 → 默认数据范围 */
  public static DataScope defaultScope(String roleCode) {
    return switch (roleCode == null ? "member" : roleCode) {
      case "owner", "admin" -> DataScope.ORGANIZATION;
      case "manager" -> DataScope.DEPARTMENT;
      case "guest" -> DataScope.SELF;
      default -> DataScope.PROJECT;
    };
  }

  public CurrentUser resolve(UUID userId, String username, String nickname) {
    boolean platformAdmin = isPlatformAdmin(userId);
    Map<UUID, Set<String>> orgPermissions = new HashMap<>();
    Map<UUID, DataScope> orgScopes = new HashMap<>();

    jdbc.query("""
        select organization_id, role_code, data_scope, status, expires_at
        from organization_members
        where user_id = :userId and deleted_at is null
        """, Map.of("userId", userId), rs -> {
      UUID orgId = rs.getObject("organization_id", UUID.class);
      String roleCode = rs.getString("role_code");
      String status = rs.getString("status");
      java.sql.Timestamp expiresAt = rs.getTimestamp("expires_at");
      boolean active = "active".equals(status);
      if (!active) return;
      if (expiresAt != null && expiresAt.toInstant().isBefore(java.time.Instant.now())) return;
      orgPermissions.put(orgId, new HashSet<>(builtinPermissions(roleCode)));
      String scope = rs.getString("data_scope");
      orgScopes.put(orgId, DataScope.widest(DataScope.of(scope), DataScope.SELF));
    });

    // 组织级自定义角色（含继承链），支持过期授权
    jdbc.query("""
        with recursive granted as (
          select ur.id, ur.organization_id, ur.role_id
            from user_roles ur
           where ur.user_id = :userId and ur.deleted_at is null
             and ur.organization_id is not null
             and (ur.expires_at is null or ur.expires_at > now())
        ), closure(role_id) as (
          select role_id from granted
          union
          select ri.inherits_role_id from role_inherits ri join closure c on c.role_id = ri.role_id
        )
        select g.organization_id, rp.permission_code, rp.data_scope
          from granted g
          join closure c on true
          join roles r on r.id = c.role_id and r.deleted_at is null and r.organization_id = g.organization_id
          join role_permissions rp on rp.role_id = r.id
         where (r.expires_at is null or r.expires_at > now())
        """, Map.of("userId", userId), rs -> {
      UUID orgId = rs.getObject("organization_id", UUID.class);
      String code = rs.getString("permission_code");
      DataScope scope = DataScope.of(rs.getString("data_scope"));
      orgPermissions.computeIfAbsent(orgId, key -> new HashSet<>(Perm.ORG_MEMBER)).add(code);
      orgScopes.merge(orgId, scope, DataScope::widest);
    });

    return new CurrentUser(userId, username, nickname, platformAdmin,
        Map.copyOf(orgPermissions), Map.copyOf(orgScopes));
  }

  public List<String> permissionCatalog() {
    return jdbc.queryForList("select code from permissions order by category, code", Map.of(), String.class);
  }
}
