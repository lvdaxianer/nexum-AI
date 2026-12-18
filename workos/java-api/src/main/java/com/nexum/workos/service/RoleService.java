package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.security.DataScope;
import com.nexum.workos.security.Perm;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 组织级自定义角色服务。
 *
 * <p>角色能力由三部分组成：角色 → 权限（可带独立数据范围）、角色 → 父角色继承链（禁止环形继承）、
 * 角色 → 成员授权（可带过期时间）。批量授权、角色权限与继承关系均使用批量 SQL 写入，避免逐条往返。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Service
public class RoleService {
  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;

  /**
   * 构造角色服务。
   *
   * @param jdbc 参数化 JDBC 模板
   * @param audit 审计服务
   */
  public RoleService(NamedParameterJdbcTemplate jdbc, AuditService audit) {
    this.jdbc = jdbc;
    this.audit = audit;
  }

  /**
   * 角色视图。
   *
   * @param id 角色 ID
   * @param organizationId 所属组织 ID
   * @param code 角色编码
   * @param name 角色名称
   * @param description 角色描述
   * @param scope 角色作用域（organization）
   * @param system 是否内置角色
   * @param expiresAt 角色过期时间
   * @param permissions 权限与数据范围列表
   * @param inherits 父角色 ID 列表
   * @param memberCount 已授权成员数量
   */
  public record RoleView(UUID id, UUID organizationId, String code, String name, String description,
      String scope, boolean system, Instant expiresAt, List<PermissionGrant> permissions,
      List<UUID> inherits, long memberCount) {}

  /**
   * 权限授权项。
   *
   * @param code 权限编码
   * @param dataScope 该权限的数据范围
   */
  public record PermissionGrant(String code, String dataScope) {}

  /**
   * 创建角色请求。
   *
   * @param code 角色编码
   * @param name 角色名称
   * @param description 角色描述
   * @param permissions 初始权限
   * @param inherits 父角色 ID 列表
   * @param expiresAt 角色过期时间
   */
  public record CreateRoleRequest(String code, String name, String description, List<PermissionGrant> permissions,
      List<UUID> inherits, Instant expiresAt) {}

  /**
   * 查询组织内全部角色。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @return 角色视图列表
   */
  public List<RoleView> list(CurrentUser user, UUID organizationId) {
    user.require(organizationId, Perm.ROLE_VIEW);
    return jdbc.query("""
        select id, organization_id, code, name, description, scope, is_system, expires_at
          from roles where organization_id = :orgId and deleted_at is null order by created_at asc
        """, Map.of("orgId", organizationId), this::mapRoleRow);
  }

  /**
   * 查询角色详情。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param roleId 角色 ID
   * @return 角色视图
   */
  public RoleView detail(CurrentUser user, UUID organizationId, UUID roleId) {
    user.require(organizationId, Perm.ROLE_VIEW);
    return assemble(organizationId, roleId);
  }

  /**
   * 创建自定义角色。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param request 创建请求
   * @return 新角色视图
   */
  @Transactional
  public RoleView create(CurrentUser user, UUID organizationId, CreateRoleRequest request) {
    user.require(organizationId, Perm.ROLE_CREATE);
    String code = normalizeCode(request.code());
    assertName(request.name());
    assertCodeAvailable(organizationId, code);
    UUID roleId = insertRole(organizationId, code, request);
    replacePermissions(roleId, request.permissions());
    replaceInherits(organizationId, roleId, request.inherits());
    audit.log(organizationId, user, "role", "role.create", "role", roleId, "success");
    return assemble(organizationId, roleId);
  }

  /**
   * 更新自定义角色（名称、描述、过期时间、权限、继承关系）。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param roleId 角色 ID
   * @param patch 待更新字段
   * @return 更新后的角色视图
   */
  @Transactional
  public RoleView update(CurrentUser user, UUID organizationId, UUID roleId, Map<String, Object> patch) {
    user.require(organizationId, Perm.ROLE_UPDATE);
    requireEditableRole(organizationId, roleId);
    applyRolePatch(organizationId, roleId, patch);
    audit.log(organizationId, user, "role", "role.update", "role", roleId, "success");
    return assemble(organizationId, roleId);
  }

  /**
   * 软删除自定义角色，同时撤销其成员授权。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param roleId 角色 ID
   */
  @Transactional
  public void delete(CurrentUser user, UUID organizationId, UUID roleId) {
    user.require(organizationId, Perm.ROLE_DELETE);
    requireEditableRole(organizationId, roleId);
    jdbc.update("update roles set deleted_at = now() where id = :id", Map.of("id", roleId));
    jdbc.update("update user_roles set deleted_at = now() where role_id = :id and deleted_at is null",
        Map.of("id", roleId));
    deleteInheritsOf(roleId);
    audit.log(organizationId, user, "role", "role.delete", "role", roleId, "success");
  }

  /**
   * 批量授予角色。
   *
   * <p>先一次性查出有效组织成员与已授权用户，再在内存中求差集，最后批量插入授权记录。</p>
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param roleId 角色 ID
   * @param userIds 目标用户
   * @param expiresAt 授权过期时间，null 表示长期有效
   * @return 授权结果统计
   */
  @Transactional
  public Map<String, Object> assign(CurrentUser user, UUID organizationId, UUID roleId, List<UUID> userIds,
      Instant expiresAt) {
    user.require(organizationId, Perm.ROLE_MANAGE);
    requireRole(organizationId, roleId);
    assertUserIds(userIds);
    Set<UUID> targets = new java.util.LinkedHashSet<>(userIds);
    Set<UUID> validMembers = validMemberIds(organizationId, targets);
    Set<UUID> alreadyGranted = grantedUserIds(roleId, organizationId, targets);
    List<UUID> grantable = targets.stream().filter(id -> validMembers.contains(id) && !alreadyGranted.contains(id))
        .toList();
    int granted = batchInsertGrants(organizationId, roleId, grantable, user.id(), expiresAt);
    audit.log(organizationId, user, "role", "role.assign.batch", "role", roleId, "success");
    List<UUID> rejected = targets.stream().filter(id -> !validMembers.contains(id)).toList();
    return Map.of("granted", granted, "skipped", targets.size() - granted, "rejected", rejected);
  }

  /**
   * 撤销成员的角色授权。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param roleId 角色 ID
   * @param userId 目标用户
   */
  @Transactional
  public void revoke(CurrentUser user, UUID organizationId, UUID roleId, UUID userId) {
    user.require(organizationId, Perm.ROLE_MANAGE);
    int updated = jdbc.update("""
        update user_roles set deleted_at = now()
         where user_id = :userId and role_id = :roleId and organization_id = :orgId and deleted_at is null
        """, Map.of("userId", userId, "roleId", roleId, "orgId", organizationId));
    // 未命中说明该用户没有此角色的有效授权
    if (updated == 0) throw ApiException.notFound("授权记录不存在");
    audit.log(organizationId, user, "role", "role.revoke", "user", userId, "success");
  }

  /**
   * 查询角色已授权成员。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param roleId 角色 ID
   * @return 成员授权列表
   */
  public List<Map<String, Object>> members(CurrentUser user, UUID organizationId, UUID roleId) {
    user.require(organizationId, Perm.ROLE_MANAGE);
    requireRole(organizationId, roleId);
    return jdbc.queryForList("""
        select ur.id, ur.user_id, u.username, u.nickname, ur.expires_at, ur.granted_at
          from user_roles ur join users u on u.id = ur.user_id
         where ur.role_id = :roleId and ur.organization_id = :orgId and ur.deleted_at is null
         order by ur.granted_at desc
        """, Map.of("roleId", roleId, "orgId", organizationId));
  }

  /**
   * 新增角色继承关系（禁止自引用与环形继承）。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param roleId 子角色 ID
   * @param parentRoleId 父角色 ID
   */
  @Transactional
  public void addInheritance(CurrentUser user, UUID organizationId, UUID roleId, UUID parentRoleId) {
    user.require(organizationId, Perm.ROLE_MANAGE);
    requireRole(organizationId, roleId);
    requireRole(organizationId, parentRoleId);
    assertNoCycle(roleId, List.of(parentRoleId));
    batchInsertInherits(roleId, List.of(parentRoleId));
    audit.log(organizationId, user, "role", "role.inherit.add", "role", roleId, "success");
  }

  /**
   * 删除角色继承关系。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param roleId 子角色 ID
   * @param parentRoleId 父角色 ID
   */
  @Transactional
  public void removeInheritance(CurrentUser user, UUID organizationId, UUID roleId, UUID parentRoleId) {
    user.require(organizationId, Perm.ROLE_MANAGE);
    jdbc.update("delete from role_inherits where role_id = :roleId and inherits_role_id = :parentId",
        Map.of("roleId", roleId, "parentId", parentRoleId));
    audit.log(organizationId, user, "role", "role.inherit.remove", "role", roleId, "success");
  }

  /**
   * 应用角色字段增量更新。
   *
   * @param organizationId 组织 ID
   * @param roleId 角色 ID
   * @param patch 待更新字段
   */
  private void applyRolePatch(UUID organizationId, UUID roleId, Map<String, Object> patch) {
    // 名称变更需要写入
    if (patch.containsKey("name") && patch.get("name") != null) updateName(roleId, String.valueOf(patch.get("name")));
    // 描述允许被清空
    if (patch.containsKey("description")) updateDescription(roleId, patch.get("description"));
    if (patch.containsKey("expiresAt")) updateExpiresAt(roleId, patch.get("expiresAt"));
    // 权限整体覆盖写入
    if (patch.containsKey("permissions")) replacePermissions(roleId, parsePermissions(patch.get("permissions")));
    // 继承关系整体覆盖写入
    if (patch.containsKey("inherits")) replaceInherits(organizationId, roleId, parseUuids(patch.get("inherits")));
  }

  /**
   * 更新角色名称。
   *
   * @param roleId 角色 ID
   * @param name 新名称
   */
  private void updateName(UUID roleId, String name) {
    assertName(name);
    jdbc.update("update roles set name = :name, updated_at = now() where id = :id",
        Map.of("name", name, "id", roleId));
  }

  /**
   * 更新角色描述。
   *
   * @param roleId 角色 ID
   * @param description 新描述，可为 null
   */
  private void updateDescription(UUID roleId, Object description) {
    jdbc.update("update roles set description = :d, updated_at = now() where id = :id",
        Map.of("d", description == null ? "" : String.valueOf(description), "id", roleId));
  }

  /**
   * 更新角色过期时间。
   *
   * @param roleId 角色 ID
   * @param value ISO-8601 时间字符串或 null
   */
  private void updateExpiresAt(UUID roleId, Object value) {
    Map<String, Object> params = new HashMap<>();
    params.put("id", roleId);
    params.put("e", value == null ? null : Timestamp.from(Instant.parse(String.valueOf(value))));
    jdbc.update("update roles set expires_at = :e, updated_at = now() where id = :id", params);
  }

  /**
   * 写入角色记录。
   *
   * @param organizationId 组织 ID
   * @param code 角色编码
   * @param request 创建请求
   * @return 角色 ID
   */
  private UUID insertRole(UUID organizationId, String code, CreateRoleRequest request) {
    Map<String, Object> params = new HashMap<>();
    params.put("orgId", organizationId);
    params.put("code", code);
    params.put("name", request.name());
    params.put("desc", request.description());
    params.put("expiresAt", request.expiresAt() == null ? null : Timestamp.from(request.expiresAt()));
    return jdbc.queryForObject("""
        insert into roles (organization_id, code, name, description, scope, is_system, expires_at)
        values (:orgId, :code, :name, :desc, 'organization', false, :expiresAt) returning id
        """, params, UUID.class);
  }

  /**
   * 整体覆盖角色权限。
   *
   * @param roleId 角色 ID
   * @param grants 权限授权项
   */
  private void replacePermissions(UUID roleId, List<PermissionGrant> grants) {
    jdbc.update("delete from role_permissions where role_id = :id", Map.of("id", roleId));
    // 未提交权限时仅完成清空
    if (grants == null || grants.isEmpty()) return;
    List<PermissionGrant> normalized = normalizeGrants(grants);
    batchInsertPermissions(roleId, normalized);
  }

  /**
   * 校验并规范化权限授权项（去重、校验权限存在、补默认范围）。
   *
   * @param grants 原始授权项
   * @return 规范化后的授权项
   */
  private List<PermissionGrant> normalizeGrants(List<PermissionGrant> grants) {
    Set<String> known = new HashSet<>(jdbc.queryForList("select code from permissions", Map.of(), String.class));
    List<PermissionGrant> normalized = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (PermissionGrant grant : grants) {
      String code = grant == null ? null : grant.code();
      assertKnownPermission(code, known);
      // 重复权限只保留首次出现的声明
      if (seen.add(code)) {
        normalized.add(new PermissionGrant(code, DataScope.of(grant.dataScope()).code()));
      }
    }
    return normalized;
  }

  /**
   * 校验权限编码是否存在于权限目录。
   *
   * @param code 权限编码
   * @param known 权限目录
   */
  private void assertKnownPermission(String code, Set<String> known) {
    // 空编码或目录中不存在的编码一律拒绝
    if (code == null || !known.contains(code)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知权限：" + code);
    }
  }

  /**
   * 批量写入角色权限。
   *
   * @param roleId 角色 ID
   * @param grants 规范化后的授权项
   */
  private void batchInsertPermissions(UUID roleId, List<PermissionGrant> grants) {
    MapSqlParameterSource[] rows = grants.stream()
        .map(grant -> new MapSqlParameterSource().addValue("roleId", roleId)
            .addValue("code", grant.code()).addValue("scope", grant.dataScope()))
        .toArray(MapSqlParameterSource[]::new);
    jdbc.batchUpdate("""
        insert into role_permissions (role_id, permission_code, data_scope)
        values (:roleId, :code, :scope)
        on conflict (role_id, permission_code) do update set data_scope = excluded.data_scope
        """, rows);
  }

  /**
   * 整体覆盖角色继承关系。
   *
   * @param organizationId 组织 ID
   * @param roleId 角色 ID
   * @param parents 父角色 ID 列表
   */
  private void replaceInherits(UUID organizationId, UUID roleId, List<UUID> parents) {
    jdbc.update("delete from role_inherits where role_id = :id", Map.of("id", roleId));
    // 未提交继承关系时仅完成清空
    if (parents == null || parents.isEmpty()) return;
    List<UUID> unique = new ArrayList<>(new java.util.LinkedHashSet<>(parents));
    // 自引用直接拒绝
    if (unique.contains(roleId)) throw ApiException.conflict("角色不能继承自身");
    assertParentRolesExist(organizationId, unique);
    assertNoCycle(roleId, unique);
    batchInsertInherits(roleId, unique);
  }

  /**
   * 校验父角色全部属于该组织。
   *
   * @param organizationId 组织 ID
   * @param parents 父角色 ID 列表
   */
  private void assertParentRolesExist(UUID organizationId, List<UUID> parents) {
    List<UUID> existing = jdbc.queryForList("""
        select id from roles where organization_id = :orgId and deleted_at is null and id in (:ids)
        """, Map.of("orgId", organizationId, "ids", parents), UUID.class);
    // 任一父角色不属于该组织时直接拒绝，避免跨组织引用
    if (existing.size() != parents.size()) throw ApiException.notFound("父角色不存在");
  }

  /**
   * 校验新增继承关系不会形成环。
   *
   * @param roleId 子角色 ID
   * @param parents 待新增父角色 ID 列表
   */
  private void assertNoCycle(UUID roleId, List<UUID> parents) {
    Integer hits = jdbc.queryForObject("""
        with recursive up(role_id) as (
          select unnest(:parents::uuid[])
          union
          select ri.inherits_role_id from role_inherits ri join up on ri.role_id = up.role_id
        )
        select count(*) from up where role_id = :roleId
        """, Map.of("parents", parents.toArray(new UUID[0]), "roleId", roleId), Integer.class);
    // 命中说明父角色链上已包含当前角色，新增将成环
    if (hits != null && hits > 0) throw ApiException.conflict("存在循环继承");
  }

  /**
   * 批量写入继承关系。
   *
   * @param roleId 子角色 ID
   * @param parents 父角色 ID 列表
   */
  private void batchInsertInherits(UUID roleId, List<UUID> parents) {
    MapSqlParameterSource[] rows = parents.stream()
        .map(parent -> new MapSqlParameterSource().addValue("roleId", roleId).addValue("parentId", parent))
        .toArray(MapSqlParameterSource[]::new);
    jdbc.batchUpdate("""
        insert into role_inherits (role_id, inherits_role_id) values (:roleId, :parentId)
        on conflict do nothing
        """, rows);
  }

  /**
   * 删除角色相关的继承关系（双向）。
   *
   * @param roleId 角色 ID
   */
  private void deleteInheritsOf(UUID roleId) {
    jdbc.update("""
        delete from role_inherits where role_id = :id or inherits_role_id = :id
        """, Map.of("id", roleId));
  }

  /**
   * 批量插入成员授权记录。
   *
   * @param organizationId 组织 ID
   * @param roleId 角色 ID
   * @param userIds 待授权用户
   * @param grantedBy 授权人
   * @param expiresAt 过期时间，可为 null
   * @return 实际写入行数
   */
  private int batchInsertGrants(UUID organizationId, UUID roleId, List<UUID> userIds, UUID grantedBy,
      Instant expiresAt) {
    // 无新增授权时跳过批量语句
    if (userIds.isEmpty()) return 0;
    Timestamp expireAt = expiresAt == null ? null : Timestamp.from(expiresAt);
    MapSqlParameterSource[] rows = userIds.stream()
        .map(userId -> new MapSqlParameterSource().addValue("userId", userId).addValue("roleId", roleId)
            .addValue("orgId", organizationId).addValue("by", grantedBy).addValue("expiresAt", expireAt))
        .toArray(MapSqlParameterSource[]::new);
    int[] affected = jdbc.batchUpdate("""
        insert into user_roles (user_id, role_id, organization_id, granted_by, expires_at)
        values (:userId, :roleId, :orgId, :by, :expiresAt)
        """, rows);
    return affected.length;
  }

  /**
   * 查询目标用户中属于该组织的有效成员。
   *
   * @param organizationId 组织 ID
   * @param userIds 目标用户
   * @return 有效成员 ID 集合
   */
  private Set<UUID> validMemberIds(UUID organizationId, Collection<UUID> userIds) {
    return new HashSet<>(jdbc.queryForList("""
        select user_id from organization_members
         where organization_id = :orgId and deleted_at is null and status = 'active' and user_id in (:ids)
        """, Map.of("orgId", organizationId, "ids", userIds), UUID.class));
  }

  /**
   * 查询目标用户中已获得该角色授权的集合。
   *
   * @param roleId 角色 ID
   * @param organizationId 组织 ID
   * @param userIds 目标用户
   * @return 已授权用户 ID 集合
   */
  private Set<UUID> grantedUserIds(UUID roleId, UUID organizationId, Collection<UUID> userIds) {
    return new HashSet<>(jdbc.queryForList("""
        select user_id from user_roles
         where role_id = :roleId and organization_id = :orgId and deleted_at is null and user_id in (:ids)
        """, Map.of("roleId", roleId, "orgId", organizationId, "ids", userIds), UUID.class));
  }

  /**
   * 校验用户列表非空。
   *
   * @param userIds 用户 ID 列表
   */
  private void assertUserIds(List<UUID> userIds) {
    // 空列表无任何可执行授权
    if (userIds == null || userIds.isEmpty()) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "userIds 不能为空");
    }
  }

  /**
   * 校验角色编码非空并规范化为小写。
   *
   * @param code 原始编码
   * @return 规范化编码
   */
  private String normalizeCode(String code) {
    String normalized = code == null ? "" : code.trim().toLowerCase(Locale.ROOT);
    // 空编码无法作为角色标识
    if (normalized.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "角色编码不能为空");
    return normalized;
  }

  /**
   * 校验角色名称非空。
   *
   * @param name 角色名称
   */
  private void assertName(String name) {
    // 名称是角色的可读标识，不能为空
    if (name == null || name.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "角色名称不能为空");
  }

  /**
   * 校验组织内角色编码唯一。
   *
   * @param organizationId 组织 ID
   * @param code 角色编码
   */
  private void assertCodeAvailable(UUID organizationId, String code) {
    Integer exists = jdbc.queryForObject("""
        select count(*) from roles where organization_id = :orgId and code = :code and deleted_at is null
        """, Map.of("orgId", organizationId, "code", code), Integer.class);
    // 已存在同编码角色时提示冲突
    if (exists != null && exists > 0) throw ApiException.duplicate("角色编码已存在");
  }

  /**
   * 校验角色存在且允许修改（内置角色只读）。
   *
   * @param organizationId 组织 ID
   * @param roleId 角色 ID
   */
  private void requireEditableRole(UUID organizationId, UUID roleId) {
    Map<String, Object> role = requireRole(organizationId, roleId);
    // 内置角色由平台维护，禁止组织侧改写
    if (Boolean.TRUE.equals(role.get("is_system"))) throw ApiException.conflict("内置角色不可修改");
  }

  /**
   * 校验角色存在。
   *
   * @param organizationId 组织 ID
   * @param roleId 角色 ID
   * @return 角色关键字段
   */
  private Map<String, Object> requireRole(UUID organizationId, UUID roleId) {
    Map<String, Object> role = loadRole(organizationId, roleId);
    // 角色不存在或已删除时返回 404
    if (role == null) throw ApiException.notFound("角色不存在");
    return role;
  }

  /**
   * 加载角色关键字段。
   *
   * @param organizationId 组织 ID
   * @param roleId 角色 ID
   * @return 角色关键字段，不存在时返回 null
   */
  private Map<String, Object> loadRole(UUID organizationId, UUID roleId) {
    return jdbc.query("""
        select id, organization_id, code, name, description, scope, is_system, expires_at
          from roles where id = :id and organization_id = :orgId and deleted_at is null
        """, Map.of("id", roleId, "orgId", organizationId), rs -> {
      // 无匹配记录时交由调用方决定异常语义
      if (!rs.next()) return null;
      Map<String, Object> role = new HashMap<>();
      role.put("id", rs.getObject("id", UUID.class));
      role.put("organization_id", rs.getObject("organization_id", UUID.class));
      role.put("code", rs.getString("code"));
      role.put("name", rs.getString("name"));
      role.put("description", rs.getString("description"));
      role.put("scope", rs.getString("scope"));
      role.put("is_system", rs.getBoolean("is_system"));
      role.put("expires_at", rs.getTimestamp("expires_at"));
      return role;
    });
  }

  /**
   * 组装角色视图。
   *
   * @param organizationId 组织 ID
   * @param roleId 角色 ID
   * @return 角色视图
   */
  private RoleView assemble(UUID organizationId, UUID roleId) {
    Map<String, Object> role = requireRole(organizationId, roleId);
    return new RoleView(roleId, (UUID) role.get("organization_id"), (String) role.get("code"),
        (String) role.get("name"), (String) role.get("description"), (String) role.get("scope"),
        Boolean.TRUE.equals(role.get("is_system")),
        role.get("expires_at") == null ? null : ((Timestamp) role.get("expires_at")).toInstant(),
        permissions(roleId), inherits(roleId), memberCount(roleId));
  }

  /**
   * 结果集映射为角色视图（列表场景）。
   *
   * @param rs 结果集
   * @param rowNum 行号
   * @return 角色视图
   * @throws java.sql.SQLException 读取失败
   */
  private RoleView mapRoleRow(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
    UUID roleId = rs.getObject("id", UUID.class);
    return new RoleView(roleId, rs.getObject("organization_id", UUID.class), rs.getString("code"),
        rs.getString("name"), rs.getString("description"), rs.getString("scope"), rs.getBoolean("is_system"),
        rs.getTimestamp("expires_at") == null ? null : rs.getTimestamp("expires_at").toInstant(),
        permissions(roleId), inherits(roleId), memberCount(roleId));
  }

  /**
   * 查询角色权限。
   *
   * @param roleId 角色 ID
   * @return 权限授权项列表
   */
  private List<PermissionGrant> permissions(UUID roleId) {
    return jdbc.query("""
        select permission_code, data_scope from role_permissions where role_id = :id order by permission_code
        """, Map.of("id", roleId),
        (rs, i) -> new PermissionGrant(rs.getString("permission_code"), rs.getString("data_scope")));
  }

  /**
   * 查询角色父角色。
   *
   * @param roleId 角色 ID
   * @return 父角色 ID 列表
   */
  private List<UUID> inherits(UUID roleId) {
    return jdbc.queryForList("select inherits_role_id from role_inherits where role_id = :id",
        Map.of("id", roleId), UUID.class);
  }

  /**
   * 统计角色已授权成员数量。
   *
   * @param roleId 角色 ID
   * @return 成员数量
   */
  private long memberCount(UUID roleId) {
    Long count = jdbc.queryForObject("select count(*) from user_roles where role_id = :id and deleted_at is null",
        Map.of("id", roleId), Long.class);
    // 查询异常返回 null 时按 0 处理
    return count == null ? 0 : count;
  }

  /**
   * 解析增量更新中的权限字段。
   *
   * @param raw 原始权限数据
   * @return 权限授权项列表
   */
  private List<PermissionGrant> parsePermissions(Object raw) {
    // 非数组结构视为空集合，交由后续清空逻辑处理
    if (!(raw instanceof List<?> list)) return List.of();
    List<PermissionGrant> grants = new ArrayList<>();
    for (Object item : list) {
      // 支持 {code, dataScope} 对象与纯字符串两种写法
      if (item instanceof Map<?, ?> map) {
        grants.add(new PermissionGrant(map.get("code") == null ? null : String.valueOf(map.get("code")),
            map.get("dataScope") == null ? null : String.valueOf(map.get("dataScope"))));
      } else if (item instanceof String code) {
        grants.add(new PermissionGrant(code, null));
      }
    }
    return grants;
  }

  /**
   * 解析增量更新中的继承字段。
   *
   * @param raw 原始继承数据
   * @return 父角色 ID 列表
   */
  private List<UUID> parseUuids(Object raw) {
    // 非数组结构视为空集合，交由后续清空逻辑处理
    if (!(raw instanceof List<?> list)) return List.of();
    List<UUID> ids = new ArrayList<>();
    for (Object item : list) ids.add(UUID.fromString(String.valueOf(item)));
    return ids;
  }
}
