package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.domain.Organization;
import com.nexum.workos.domain.OrganizationMember;
import com.nexum.workos.domain.Workspace;
import com.nexum.workos.domain.WorkspaceMember;
import com.nexum.workos.repo.OrganizationMemberRepository;
import com.nexum.workos.repo.OrganizationRepository;
import com.nexum.workos.repo.WorkspaceMemberRepository;
import com.nexum.workos.repo.WorkspaceRepository;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.security.DataScope;
import com.nexum.workos.security.Perm;
import com.nexum.workos.security.PermissionService;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OrgService {
  private final OrganizationRepository organizations;
  private final OrganizationMemberRepository members;
  private final WorkspaceRepository workspaces;
  private final WorkspaceMemberRepository workspaceMembers;
  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;
  private final InvitationService invitations;
  private final MembershipSyncService membershipSync;
  private final RoleCatalog roleCatalog;

  public OrgService(OrganizationRepository organizations, OrganizationMemberRepository members,
      WorkspaceRepository workspaces, WorkspaceMemberRepository workspaceMembers,
      NamedParameterJdbcTemplate jdbc, AuditService audit, InvitationService invitations,
      MembershipSyncService membershipSync, RoleCatalog roleCatalog) {
    this.organizations = organizations;
    this.members = members;
    this.workspaces = workspaces;
    this.workspaceMembers = workspaceMembers;
    this.jdbc = jdbc;
    this.audit = audit;
    this.invitations = invitations;
    this.membershipSync = membershipSync;
    this.roleCatalog = roleCatalog;
  }

  public record OrganizationView(UUID id, String name, String code, String industry, String plan, String status,
      int maxUsers, long memberCount, Instant createdAt) {}

  public record MemberView(UUID userId, String username, String nickname, String email, String roleCode, String status,
      String dataScope, Instant joinedAt) {}

  public record WorkspaceView(UUID id, String name, String code, String description, String status, boolean isDefault) {}

  public List<OrganizationView> myOrganizations(CurrentUser user) {
    return jdbc.query("""
        select o.id, o.name, o.code, o.industry, o.plan, o.status, o.max_users, o.created_at,
               (select count(*) from organization_members m where m.organization_id = o.id and m.deleted_at is null) as member_count
        from organizations o
        join organization_members m on m.organization_id = o.id and m.user_id = :userId and m.deleted_at is null
        where o.deleted_at is null
        order by o.created_at asc
        """, Map.of("userId", user.id()), (rs, i) -> new OrganizationView(
        rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("code"), rs.getString("industry"),
        rs.getString("plan"), rs.getString("status"), rs.getInt("max_users"), rs.getLong("member_count"),
        rs.getTimestamp("created_at").toInstant()));
  }

  @Transactional
  public OrganizationView createOrganization(CurrentUser user, String name, String code, String industry) {
    if (organizations.existsByCodeAndDeletedAtIsNull(code)) throw ApiException.duplicate("组织编码已存在");
    Organization org = new Organization();
    org.setName(name);
    org.setCode(code);
    org.setIndustry(industry);
    org.setTimezone("Asia/Shanghai");
    org.setLocale("zh-CN");
    org.setPlan("free");
    org.setMaxUsers(50);
    org.setMaxProjects(20);
    org.setMaxStorageBytes(5L * 1024 * 1024 * 1024);
    org.setStatus("active");
    org.setOwnerUserId(user.id());
    org.setCreatedBy(user.id());
    organizations.save(org);

    OrganizationMember member = new OrganizationMember();
    member.setOrganizationId(org.getId());
    member.setUserId(user.id());
    member.setRoleCode("owner");
    member.setStatus("active");
    member.setJoinedAt(Instant.now());
    members.save(member);

    Workspace workspace = new Workspace();
    workspace.setOrganizationId(org.getId());
    workspace.setName("默认工作空间");
    workspace.setCode("default");
    workspace.setDescription("组织创建时自动生成");
    workspace.setStatus("active");
    workspace.setDefaultFlag(true);
    workspaces.save(workspace);

    WorkspaceMember workspaceMember = new WorkspaceMember();
    workspaceMember.setWorkspaceId(workspace.getId());
    workspaceMember.setUserId(user.id());
    workspaceMember.setRoleCode("admin");
    workspaceMembers.save(workspaceMember);

    audit.log(org.getId(), user, "organization", "organization.create", "organization", org.getId(), "success");
    return new OrganizationView(org.getId(), org.getName(), org.getCode(), org.getIndustry(), org.getPlan(),
        org.getStatus(), org.getMaxUsers(), 1, org.getCreatedAt());
  }

  public Organization requireOrganization(CurrentUser user, UUID organizationId) {
    user.requireOrg(organizationId);
    return organizations.findByIdAndDeletedAtIsNull(organizationId)
        .orElseThrow(() -> ApiException.notFound("组织不存在"));
  }

  @Transactional
  public Organization updateOrganization(CurrentUser user, UUID organizationId, String name, String industry,
      String contactName, String contactEmail, String timezone) {
    user.require(organizationId, Perm.ORG_UPDATE);
    Organization org = requireOrganization(user, organizationId);
    if (name != null && !name.isBlank()) org.setName(name);
    if (industry != null) org.setIndustry(industry);
    if (contactName != null) org.setContactName(contactName);
    if (contactEmail != null) org.setContactEmail(contactEmail);
    if (timezone != null) org.setTimezone(timezone);
    organizations.save(org);
    audit.log(organizationId, user, "organization", "organization.update", "organization", org.getId(), "success");
    return org;
  }

  public List<MemberView> listMembers(CurrentUser user, UUID organizationId) {
    user.require(organizationId, Perm.ORG_VIEW);
    return jdbc.query("""
        select u.id as user_id, u.username, u.nickname, u.email, m.role_code, m.status, m.data_scope, m.joined_at
        from organization_members m
        join users u on u.id = m.user_id
        where m.organization_id = :orgId and m.deleted_at is null and u.deleted_at is null
        order by m.joined_at asc
        """, Map.of("orgId", organizationId), (rs, i) -> new MemberView(
        rs.getObject("user_id", UUID.class), rs.getString("username"), rs.getString("nickname"),
        rs.getString("email"), rs.getString("role_code"), rs.getString("status"), rs.getString("data_scope"),
        rs.getTimestamp("joined_at").toInstant()));
  }

  /**
   * 直接邀请已注册用户加入组织（无需邀请链接，管理员立即生效）。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param identifier 被邀请人用户名或邮箱
   * @param roleCode 授予角色，缺省 member
   * @return 新成员视图
   */
  @Transactional
  public MemberView inviteMember(CurrentUser user, UUID organizationId, String identifier, String roleCode) {
    user.require(organizationId, Perm.ORG_MANAGE_MEMBERS);
    Organization organization = requireOrganization(user, organizationId);
    Map<String, Object> found = requireInvitableUser(organizationId, organization, identifier);
    UUID userId = (UUID) found.get("id");
    String role = roleCode == null || roleCode.isBlank() ? "member" : roleCode;
    insertMember(organizationId, userId, role);
    membershipSync.syncDefaultWorkspaces(organizationId, userId);
    audit.log(organizationId, user, "organization", "organization.member.invite", "user", userId, "success");
    return new MemberView(userId, (String) found.get("username"), (String) found.get("nickname"),
        (String) found.get("email"), role, "active", PermissionService.defaultScope(role).code(),
        Instant.now());
  }

  /**
   * 校验目标用户可被邀请：必须已注册、尚未加入组织，且组织仍有剩余席位。
   *
   * @param organizationId 组织 ID
   * @param organization 组织实体
   * @param identifier 用户名或邮箱
   * @return 用户基础信息
   */
  private Map<String, Object> requireInvitableUser(UUID organizationId, Organization organization,
      String identifier) {
    Map<String, Object> found = loadUserByIdentifier(identifier);
    // 未注册用户不能直接加入，需要走邀请链接流程
    if (found == null) throw ApiException.notFound("用户不存在，无法邀请");
    UUID userId = (UUID) found.get("id");
    // 已是成员时提示冲突，避免重复写入
    if (members.findByOrganizationIdAndUserIdAndDeletedAtIsNull(organizationId, userId).isPresent()) {
      throw ApiException.duplicate("该用户已是组织成员");
    }
    // 席位已满时拒绝新增成员
    if (members.countByOrganizationIdAndDeletedAtIsNull(organizationId) >= organization.getMaxUsers()) {
      throw new ApiException(ErrorCode.QUOTA_EXCEEDED, "组织成员数已达上限");
    }
    return found;
  }

  /**
   * 按用户名或邮箱查询用户基础信息。
   *
   * @param identifier 用户名或邮箱
   * @return 用户基础信息，不存在时返回 null
   */
  private Map<String, Object> loadUserByIdentifier(String identifier) {
    return jdbc.query("""
        select id, username, nickname, email from users
        where deleted_at is null and (lower(username) = lower(:id) or lower(email) = lower(:id))
        """, Map.of("id", identifier), rs -> rs.next()
        ? Map.of("id", rs.getObject("id", UUID.class), "username", rs.getString("username"),
            "nickname", rs.getString("nickname"), "email", rs.getString("email"))
        : null);
  }

  /**
   * 写入组织成员记录，数据范围按角色默认值初始化。
   *
   * @param organizationId 组织 ID
   * @param userId 用户 ID
   * @param roleCode 角色编码
   */
  private void insertMember(UUID organizationId, UUID userId, String roleCode) {
    jdbc.update("""
        insert into organization_members (organization_id, user_id, role_code, data_scope, status, joined_at)
        values (:orgId, :userId, :roleCode, :dataScope, 'active', now())
        """, Map.of("orgId", organizationId, "userId", userId, "roleCode", roleCode,
        "dataScope", PermissionService.defaultScope(roleCode).code()));
  }

  @Transactional
  public void removeMember(CurrentUser user, UUID organizationId, UUID userId) {
    user.require(organizationId, Perm.ORG_MANAGE_MEMBERS);
    Organization org = requireOrganization(user, organizationId);
    if (org.getOwnerUserId().equals(userId)) throw ApiException.conflict("不能移除组织所有者");
    OrganizationMember member = members.findByOrganizationIdAndUserIdAndDeletedAtIsNull(organizationId, userId)
        .orElseThrow(() -> ApiException.notFound("成员不存在"));
    member.setDeletedAt(Instant.now());
    member.setStatus("removed");
    members.save(member);
    membershipSync.removeFromOrganizationWorkspaces(organizationId, userId);
    audit.log(organizationId, user, "organization", "organization.member.remove", "user", userId, "success");
  }

  /**
   * 修改成员角色。
   *
   * <p>保护规则：组织所有者的角色不可在此变更（需先转移所有权）；不允许出现没有 owner 角色成员的
   * 悬空组织（最后一名 owner 保护）；角色必须为内置组织角色或该组织的自定义角色。</p>
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param userId 目标成员用户 ID
   * @param roleCode 目标角色编码
   * @return 更新后的成员视图
   */
  @Transactional
  public MemberView changeMemberRole(CurrentUser user, UUID organizationId, UUID userId, String roleCode) {
    user.require(organizationId, Perm.ORG_MANAGE_MEMBERS);
    Organization organization = requireOrganization(user, organizationId);
    roleCatalog.requireAssignable(organizationId, roleCode);
    OrganizationMember member = requireMember(organizationId, userId);
    assertRoleChangeAllowed(organization, member, roleCode);
    updateRoleCode(organizationId, userId, roleCode);
    audit.log(organizationId, user, "organization", "organization.member.role.change", "user", userId, "success");
    return memberView(organizationId, userId);
  }

  /**
   * 修改成员数据范围。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param userId 目标成员用户 ID
   * @param dataScope 目标数据范围（self/project/team/department/organization）
   * @return 更新后的成员视图
   */
  @Transactional
  public MemberView changeMemberDataScope(CurrentUser user, UUID organizationId, UUID userId, String dataScope) {
    user.require(organizationId, Perm.ORG_MANAGE_MEMBERS);
    requireOrganization(user, organizationId);
    requireMember(organizationId, userId);
    DataScope scope = DataScope.of(dataScope);
    // 成员存在性已校验，直接按组织与用户维度更新范围
    jdbc.update("""
        update organization_members set data_scope = :scope
         where organization_id = :orgId and user_id = :userId and deleted_at is null
        """, Map.of("scope", scope.code(), "orgId", organizationId, "userId", userId));
    audit.log(organizationId, user, "organization", "organization.member.scope.change", "user", userId, "success");
    return memberView(organizationId, userId);
  }

  /**
   * 批量邀请成员（逐条校验、批量写入）。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param identifiers 被邀请人标识列表
   * @param roleCode 授予角色
   * @param dataScope 数据范围
   * @return 成功项、失败项与统计
   */
  @Transactional
  public Map<String, Object> batchInvite(CurrentUser user, UUID organizationId, List<String> identifiers,
      String roleCode, String dataScope) {
    return invitations.batchInvite(user, organizationId, identifiers, roleCode, dataScope);
  }

  /**
   * 批量修改成员角色。
   *
   * <p>先一次性查出目标成员与所有者数量，在内存中判定每名成员的处理结果，再批量更新，
   * 避免逐条读写数据库。</p>
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param userIds 目标成员用户 ID 列表
   * @param roleCode 目标角色编码
   * @return 成功项、失败项与统计
   */
  @Transactional
  public Map<String, Object> batchAssignRole(CurrentUser user, UUID organizationId, List<UUID> userIds,
      String roleCode) {
    user.require(organizationId, Perm.ORG_MANAGE_MEMBERS);
    Organization organization = requireOrganization(user, organizationId);
    assertUserIds(userIds);
    roleCatalog.requireAssignable(organizationId, roleCode);
    Map<UUID, String> currentRoles = loadRoleCodes(organizationId, userIds);
    // owner 预算 = 现有 owner 数量 - 1，保证降级后仍保留至少一名所有者
    RoleBatch batch = new RoleBatch(organization, roleCode, Math.max(countOwners(organizationId) - 1, 0));
    for (UUID userId : userIds) {
      evaluateRoleChange(batch, userId, currentRoles.get(userId));
    }
    int updated = batchUpdateRoles(organizationId, roleCode, batch.updated);
    audit.log(organizationId, user, "organization", "organization.member.batch.role", "organization", organizationId,
        "success");
    return Map.of("updated", batch.updated, "failed", batch.failed, "updatedCount", updated,
        "failedCount", batch.failed.size());
  }

  /** 批量改角色过程中的可变状态：目标角色、owner 降级预算以及成功/失败明细 */
  private static final class RoleBatch {
    private final Organization organization;
    private final String roleCode;
    private int ownerBudget;
    private final List<UUID> updated = new java.util.ArrayList<>();
    private final List<Map<String, Object>> failed = new java.util.ArrayList<>();

    /**
     * 构造批量状态。
     *
     * @param organization 组织实体
     * @param roleCode 目标角色编码
     * @param ownerBudget 允许降级的 owner 数量
     */
    RoleBatch(Organization organization, String roleCode, int ownerBudget) {
      this.organization = organization;
      this.roleCode = roleCode;
      this.ownerBudget = ownerBudget;
    }

    /**
     * 尝试消耗一次 owner 降级预算。
     *
     * @return 预算充足时返回 true 并扣减
     */
    boolean consumeOwnerBudget() {
      // 无剩余预算表示再降级将导致组织没有所有者
      if (ownerBudget <= 0) return false;
      ownerBudget--;
      return true;
    }
  }

  /**
   * 判定单个成员能否改角色，通过时登记待更新项。
   *
   * @param batch 批量状态
   * @param userId 目标成员用户 ID
   * @param currentRole 当前角色，null 表示不是有效成员
   */
  private void evaluateRoleChange(RoleBatch batch, UUID userId, String currentRole) {
    String rejection = roleChangeRejection(batch, userId, currentRole);
    // 校验不通过只登记原因，不影响同批其它成员
    if (rejection != null) {
      batch.failed.add(Map.of("userId", String.valueOf(userId), "reason", rejection));
      return;
    }
    batch.updated.add(userId);
  }

  /**
   * 计算单个成员改角色的拒绝原因。
   *
   * @param batch 批量状态
   * @param userId 目标成员用户 ID
   * @param currentRole 当前角色
   * @return 拒绝原因，可改角色时返回 null
   */
  private String roleChangeRejection(RoleBatch batch, UUID userId, String currentRole) {
    // 非组织成员无法授予角色
    if (currentRole == null) return "成员不存在";
    // 组织所有者需先转移所有权
    if (batch.organization.getOwnerUserId().equals(userId)) return "不能变更组织所有者的角色";
    // 已是目标角色时无需重复变更
    if (batch.roleCode.equals(currentRole)) return "成员已是该角色";
    // 降级 owner 需要消耗预算，预算不足则拒绝
    if (isOwnerRole(currentRole) && !isOwnerRole(batch.roleCode) && !batch.consumeOwnerBudget()) {
      return "至少需要保留一名组织所有者";
    }
    return null;
  }

  /**
   * 批量更新成员角色。
   *
   * @param organizationId 组织 ID
   * @param roleCode 目标角色编码
   * @param userIds 需要更新的成员
   * @return 实际更新行数
   */
  private int batchUpdateRoles(UUID organizationId, String roleCode, List<UUID> userIds) {
    // 无待更新成员时跳过批量语句
    if (userIds.isEmpty()) return 0;
    MapSqlParameterSource[] rows = userIds.stream()
        .map(userId -> new MapSqlParameterSource()
            .addValue("role", roleCode).addValue("orgId", organizationId).addValue("userId", userId))
        .toArray(MapSqlParameterSource[]::new);
    int[] affected = jdbc.batchUpdate("""
        update organization_members set role_code = :role
         where organization_id = :orgId and user_id = :userId and deleted_at is null
        """, rows);
    return affected.length;
  }

  /**
   * 批量查询成员当前角色。
   *
   * @param organizationId 组织 ID
   * @param userIds 目标成员
   * @return 用户 ID → 角色编码
   */
  private Map<UUID, String> loadRoleCodes(UUID organizationId, List<UUID> userIds) {
    Map<UUID, String> roles = new java.util.HashMap<>();
    jdbc.query("""
        select user_id, role_code from organization_members
         where organization_id = :orgId and deleted_at is null and user_id in (:userIds)
        """, Map.of("orgId", organizationId, "userIds", userIds),
        rs -> {
          roles.put(rs.getObject("user_id", UUID.class), rs.getString("role_code"));
        });
    return roles;
  }

  /**
   * 校验批量用户列表非空。
   *
   * @param userIds 用户 ID 列表
   */
  private void assertUserIds(List<UUID> userIds) {
    // 空列表无任何可执行变更
    if (userIds == null || userIds.isEmpty()) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "userIds 不能为空");
    }
  }

  /**
   * 校验角色变更是否被保护规则允许。
   *
   * @param organization 组织实体
   * @param member 目标成员
   * @param roleCode 目标角色
   */
  private void assertRoleChangeAllowed(Organization organization, OrganizationMember member, String roleCode) {
    // 所有者角色只能通过所有权转移变更
    if (organization.getOwnerUserId().equals(member.getUserId())) {
      throw ApiException.conflict("不能变更组织所有者的角色，请先转移所有权");
    }
    // 已是目标角色时视为无效变更
    if (roleCode.equals(member.getRoleCode())) throw ApiException.conflict("成员已是该角色");
    // 降级 owner 时需保证至少保留一名所有者
    if (isOwnerRole(member.getRoleCode()) && countOwners(organization.getId()) <= 1) {
      throw ApiException.conflict("至少需要保留一名组织所有者");
    }
  }

  /**
   * 查询有效成员。
   *
   * @param organizationId 组织 ID
   * @param userId 用户 ID
   * @return 组织成员实体
   */
  private OrganizationMember requireMember(UUID organizationId, UUID userId) {
    return members.findByOrganizationIdAndUserIdAndDeletedAtIsNull(organizationId, userId)
        .orElseThrow(() -> ApiException.notFound("成员不存在"));
  }

  /**
   * 更新成员角色。
   *
   * @param organizationId 组织 ID
   * @param userId 用户 ID
   * @param roleCode 角色编码
   */
  private void updateRoleCode(UUID organizationId, UUID userId, String roleCode) {
    jdbc.update("""
        update organization_members set role_code = :role
         where organization_id = :orgId and user_id = :userId and deleted_at is null
        """, Map.of("role", roleCode, "orgId", organizationId, "userId", userId));
  }

  /**
   * 判断角色是否为组织所有者角色。
   *
   * @param roleCode 角色编码
   * @return 是否为 owner
   */
  private boolean isOwnerRole(String roleCode) {
    return roleCatalog.isOwnerRole(roleCode);
  }

  /**
   * 统计组织内有效 owner 角色成员数量。
   *
   * @param organizationId 组织 ID
   * @return owner 数量
   */
  private int countOwners(UUID organizationId) {
    Integer count = jdbc.queryForObject("""
        select count(*) from organization_members
         where organization_id = :orgId and role_code = 'owner' and deleted_at is null and status = 'active'
        """, Map.of("orgId", organizationId), Integer.class);
    // 查询异常返回 null 时按 0 处理，避免空指针
    return count == null ? 0 : count;
  }

  /**
   * 查询单个成员视图。
   *
   * @param organizationId 组织 ID
   * @param userId 用户 ID
   * @return 成员视图
   */
  private MemberView memberView(UUID organizationId, UUID userId) {
    List<MemberView> rows = jdbc.query("""
        select u.id as user_id, u.username, u.nickname, u.email, m.role_code, m.status, m.data_scope, m.joined_at
          from organization_members m join users u on u.id = m.user_id
         where m.organization_id = :orgId and m.user_id = :userId and m.deleted_at is null
        """, Map.of("orgId", organizationId, "userId", userId), (rs, i) -> new MemberView(
        rs.getObject("user_id", UUID.class), rs.getString("username"), rs.getString("nickname"),
        rs.getString("email"), rs.getString("role_code"), rs.getString("status"), rs.getString("data_scope"),
        rs.getTimestamp("joined_at").toInstant()));
    // 成员在查询间隙被移除时返回 404
    if (rows.isEmpty()) throw ApiException.notFound("成员不存在");
    return rows.get(0);
  }

  public List<Map<String, Object>> listDepartments(CurrentUser user, UUID organizationId) {
    user.require(organizationId, Perm.ORG_VIEW);
    return jdbc.queryForList("""
        select d.id, d.name, d.code, d.parent_id, d.leader_user_id, d.status, d.created_at,
               (select count(*) from department_members dm where dm.department_id = d.id) as member_count
        from departments d where d.organization_id = :orgId and d.deleted_at is null order by d.name
        """, Map.of("orgId", organizationId));
  }

  @Transactional
  public Map<String, Object> createDepartment(CurrentUser user, UUID organizationId, String name, String code, UUID parentId) {
    user.require(organizationId, Perm.DEPT_MANAGE);
    requireOrganization(user, organizationId);
    if (parentId != null) {
      Integer exists = jdbc.queryForObject("select count(*) from departments where id = :id and organization_id = :orgId and deleted_at is null",
          Map.of("id", parentId, "orgId", organizationId), Integer.class);
      if (exists == null || exists == 0) throw ApiException.notFound("上级部门不存在");
    }
    Map<String, Object> params = new java.util.HashMap<>();
    params.put("orgId", organizationId);
    params.put("parentId", parentId);
    params.put("name", name);
    params.put("code", code == null ? "" : code);
    UUID id = jdbc.queryForObject("""
        insert into departments (organization_id, parent_id, name, code) values (:orgId, :parentId, :name, :code) returning id
        """, params, UUID.class);
    audit.log(organizationId, user, "department", "department.create", "department", id, "success");
    return Map.of("id", id, "name", name);
  }

  public List<Map<String, Object>> listTeams(CurrentUser user, UUID organizationId) {
    user.require(organizationId, Perm.ORG_VIEW);
    return jdbc.queryForList("""
        select t.id, t.name, t.description, t.department_id, t.leader_user_id, t.created_at,
               (select count(*) from team_members tm where tm.team_id = t.id) as member_count
        from teams t where t.organization_id = :orgId and t.deleted_at is null order by t.name
        """, Map.of("orgId", organizationId));
  }

  @Transactional
  public Map<String, Object> createTeam(CurrentUser user, UUID organizationId, String name, String description, UUID departmentId) {
    user.require(organizationId, Perm.TEAM_MANAGE);
    requireOrganization(user, organizationId);
    Map<String, Object> params = new java.util.HashMap<>();
    params.put("orgId", organizationId);
    params.put("deptId", departmentId);
    params.put("name", name);
    params.put("desc", description == null ? "" : description);
    UUID id = jdbc.queryForObject("""
        insert into teams (organization_id, department_id, name, description) values (:orgId, :deptId, :name, :desc) returning id
        """, params, UUID.class);
    audit.log(organizationId, user, "team", "team.create", "team", id, "success");
    return Map.of("id", id, "name", name);
  }

  public List<WorkspaceView> listWorkspaces(CurrentUser user, UUID organizationId) {
    user.require(organizationId, Perm.ORG_VIEW);
    return workspaces.findByOrganizationIdAndDeletedAtIsNullOrderByCreatedAtAsc(organizationId).stream()
        .map(this::toView)
        .toList();
  }

  @Transactional
  public WorkspaceView createWorkspace(CurrentUser user, UUID organizationId, String name, String code, String description) {
    user.require(organizationId, Perm.WORKSPACE_CREATE);
    requireOrganization(user, organizationId);
    if (workspaces.existsByOrganizationIdAndCodeAndDeletedAtIsNull(organizationId, code)) {
      throw ApiException.duplicate("工作空间编码已存在");
    }
    Workspace workspace = new Workspace();
    workspace.setOrganizationId(organizationId);
    workspace.setName(name);
    workspace.setCode(code);
    workspace.setDescription(description);
    workspace.setStatus("active");
    workspaces.save(workspace);
    WorkspaceMember member = new WorkspaceMember();
    member.setWorkspaceId(workspace.getId());
    member.setUserId(user.id());
    member.setRoleCode("admin");
    workspaceMembers.save(member);
    audit.log(organizationId, user, "workspace", "workspace.create", "workspace", workspace.getId(), "success");
    return toView(workspace);
  }

  private WorkspaceView toView(Workspace workspace) {
    return new WorkspaceView(workspace.getId(), workspace.getName(), workspace.getCode(), workspace.getDescription(),
        workspace.getStatus(), workspace.isDefaultFlag());
  }
}
