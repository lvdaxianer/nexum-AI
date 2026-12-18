package com.nexum.workos.common;

import com.nexum.workos.security.DataScope;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

public record CurrentUser(UUID id, String username, String nickname, boolean platformAdmin,
    Map<UUID, Set<String>> orgPermissions, Map<UUID, DataScope> orgScopes) {

  public CurrentUser(UUID id, String username, String nickname, boolean platformAdmin,
      Map<UUID, Set<String>> orgPermissions) {
    this(id, username, nickname, platformAdmin, orgPermissions, Map.of());
  }

  public boolean has(String permission) {
    return platformAdmin || orgPermissions.values().stream().anyMatch(perms -> perms.contains(permission));
  }

  public boolean can(UUID organizationId, String permission) {
    if (platformAdmin) return true;
    Set<String> perms = orgPermissions.get(organizationId);
    return perms != null && perms.contains(permission);
  }

  /** 用户在指定组织的数据范围；平台管理员为 platform，未加入的组织为 self（不可见） */
  public DataScope scopeOf(UUID organizationId) {
    if (platformAdmin) return DataScope.PLATFORM;
    return orgScopes.getOrDefault(organizationId, DataScope.SELF);
  }

  public boolean seesWholeOrganization(UUID organizationId) {
    return scopeOf(organizationId).covers(DataScope.ORGANIZATION);
  }

  public void require(String permission) {
    if (!has(permission)) throw ApiException.forbidden("缺少权限：" + permission);
  }

  public void require(UUID organizationId, String permission) {
    requireOrg(organizationId);
    if (!can(organizationId, permission)) throw ApiException.forbidden("缺少权限：" + permission);
  }

  public void requireOrg(UUID organizationId) {
    if (!platformAdmin && !orgPermissions.containsKey(organizationId)) {
      throw ApiException.forbidden("不属于该组织");
    }
  }

  public void requireScope(UUID organizationId, DataScope minimum) {
    if (!scopeOf(organizationId).covers(minimum)) {
      throw ApiException.forbidden("数据范围不足：需要 " + minimum.code() + " 及以上");
    }
  }
}
