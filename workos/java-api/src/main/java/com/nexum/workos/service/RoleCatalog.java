package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.ErrorCode;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * 可授予角色目录。
 *
 * <p>组织可授予的角色包含两类：内置组织角色（owner/admin/manager/member/guest，不在 roles 表中，
 * 由 {@link com.nexum.workos.security.PermissionService} 映射权限）与组织自定义角色（roles 表中
 * organization_id 指向该组织的记录）。统一在此校验，避免各业务重复拼装判断逻辑。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Service
public class RoleCatalog {
  /** 组织内置角色编码（不在 roles 表中） */
  private static final Set<String> BUILTIN_ORG_ROLES = Set.of("owner", "admin", "manager", "member", "guest");

  /** 组织所有者角色编码 */
  private static final String OWNER_ROLE = "owner";

  private final NamedParameterJdbcTemplate jdbc;

  /**
   * 构造角色目录。
   *
   * @param jdbc 参数化 JDBC 模板
   */
  public RoleCatalog(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /**
   * 校验角色可被授予给该组织成员。
   *
   * @param organizationId 组织 ID
   * @param roleCode 角色编码
   */
  public void requireAssignable(UUID organizationId, String roleCode) {
    // 空编码无法映射到任何权限集合
    if (roleCode == null || roleCode.isBlank()) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "roleCode 不能为空");
    }
    if (BUILTIN_ORG_ROLES.contains(roleCode)) return;
    Integer count = jdbc.queryForObject("""
        select count(*) from roles
         where code = :code and deleted_at is null and (is_system = true or organization_id = :orgId)
        """, Map.of("code", roleCode, "orgId", organizationId), Integer.class);
    if (count == null || count == 0) throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知角色：" + roleCode);
  }

  /**
   * 判断角色是否为组织所有者角色。
   *
   * @param roleCode 角色编码
   * @return 是否为 owner
   */
  public boolean isOwnerRole(String roleCode) {
    return OWNER_ROLE.equals(roleCode);
  }
}
