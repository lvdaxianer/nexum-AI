package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.domain.Organization;
import com.nexum.workos.repo.OrganizationMemberRepository;
import com.nexum.workos.repo.OrganizationRepository;
import com.nexum.workos.security.DataScope;
import com.nexum.workos.security.Perm;
import com.nexum.workos.security.PermissionService;
import com.nexum.workos.security.Tokens;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 组织邀请服务。
 *
 * <p>邀请生命周期：创建（pending）→ 接受（accepted）/ 拒绝（declined）/ 撤销（revoked）/ 过期（expired）。
 * 数据库只保存令牌摘要，明文令牌仅在创建响应中返回一次，避免泄露后被直接复用。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Service
public class InvitationService {
  /** 邀请默认有效期（小时） */
  private static final int DEFAULT_EXPIRES_HOURS = 72;

  /** 邀请有效期上限（小时），最多 30 天 */
  private static final int MAX_EXPIRES_HOURS = 720;

  /** 单次批量邀请的标识数量上限 */
  private static final int MAX_BATCH_SIZE = 200;

  private static final String VIEW_COLUMNS = """
      select i.id, i.organization_id, o.name as org_name, i.identifier, i.role_code, i.data_scope, i.status,
             i.expires_at, i.created_at
        from organization_invitations i
        join organizations o on o.id = i.organization_id
      """;

  private final NamedParameterJdbcTemplate jdbc;
  private final OrganizationRepository organizations;
  private final OrganizationMemberRepository members;
  private final MembershipSyncService membershipSync;
  private final RoleCatalog roleCatalog;
  private final AuditService audit;

  /**
   * 构造邀请服务。
   *
   * @param jdbc 参数化 JDBC 模板
   * @param organizations 组织仓储
   * @param members 组织成员仓储
   * @param membershipSync 成员身份同步服务
   * @param roleCatalog 可授予角色目录
   * @param audit 审计服务
   */
  public InvitationService(NamedParameterJdbcTemplate jdbc, OrganizationRepository organizations,
      OrganizationMemberRepository members, MembershipSyncService membershipSync, RoleCatalog roleCatalog,
      AuditService audit) {
    this.jdbc = jdbc;
    this.organizations = organizations;
    this.members = members;
    this.membershipSync = membershipSync;
    this.roleCatalog = roleCatalog;
    this.audit = audit;
  }

  /**
   * 邀请视图。
   *
   * @param id 邀请 ID
   * @param organizationId 组织 ID
   * @param organizationName 组织名称
   * @param identifier 被邀请人标识（用户名或邮箱，已规范化为小写）
   * @param roleCode 授予角色
   * @param dataScope 数据范围
   * @param status 邀请状态
   * @param expiresAt 过期时间
   * @param createdAt 创建时间
   */
  public record InvitationView(UUID id, UUID organizationId, String organizationName, String identifier,
      String roleCode, String dataScope, String status, Instant expiresAt, Instant createdAt) {}

  /**
   * 创建结果：邀请视图 + 明文令牌（仅返回一次）。
   *
   * @param invitation 邀请视图
   * @param token 明文令牌
   */
  public record CreatedInvitation(InvitationView invitation, String token) {}

  /**
   * 创建单条邀请。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param identifier 被邀请人用户名或邮箱
   * @param roleCode 授予角色，缺省 member
   * @param dataScope 数据范围，缺省按角色默认范围
   * @param expiresInHours 有效小时数，缺省 72
   * @return 邀请视图与明文令牌
   */
  @Transactional
  public CreatedInvitation invite(CurrentUser user, UUID organizationId, String identifier, String roleCode,
      String dataScope, Integer expiresInHours) {
    user.require(organizationId, Perm.ORG_MANAGE_MEMBERS);
    Organization organization = requireActiveOrganization(organizationId);
    String normalized = normalizeIdentifier(identifier);
    roleCatalog.requireAssignable(organizationId, blankTo(roleCode, "member"));
    assertInvitable(organizationId, normalized);

    Map<String, Object> params = inviteParams(organizationId, normalized, roleCode, dataScope, expiresInHours,
        user.id());
    UUID invitationId = insertInvitation(params);
    audit.log(organizationId, user, "organization", "organization.invitation.create", "invitation",
        invitationId, "success");
    return new CreatedInvitation(findView(invitationId), (String) params.get("token"));
  }

  /**
   * 批量邀请。
   *
   * <p>先一次性预取用户、既有成员、待处理邀请与成员配额，再在内存中判定逐条结果，
   * 最后批量写入，避免按标识循环访问数据库。</p>
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param identifiers 被邀请人标识列表
   * @param roleCode 授予角色
   * @param dataScope 数据范围
   * @return 成功项、失败项与统计数量
   */
  @Transactional
  public Map<String, Object> batchInvite(CurrentUser user, UUID organizationId, List<String> identifiers,
      String roleCode, String dataScope) {
    user.require(organizationId, Perm.ORG_MANAGE_MEMBERS);
    Organization organization = requireOrganization(organizationId);
    assertBatchSize(identifiers);
    String role = blankTo(roleCode, "member");
    roleCatalog.requireAssignable(organizationId, role);
    String scope = DataScope.of(blankTo(dataScope, PermissionService.defaultScope(role).code())).code();

    InviteBatch batch = new InviteBatch(identifiers, organizationId, role, scope, user.id());
    List<String> candidates = collectCandidates(batch);
    InviteBatchContext context = loadBatchContext(organizationId, organization, candidates);
    // 先在内存中完成逐条校验与参数组装，避免循环内访问数据库
    for (String candidate : candidates) {
      acceptCandidate(batch, context, candidate);
    }
    int inserted = batchInsertInvitations(batch.rows());
    audit.log(organizationId, user, "organization", "organization.invitation.batch.create", "organization",
        organizationId, "success");
    return Map.of("created", batch.created(), "failed", batch.failed(), "inserted", inserted,
        "createdCount", batch.created().size(), "failedCount", batch.failed().size());
  }

  /**
   * 查询组织内邀请列表。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param status 状态过滤，可选
   * @return 邀请视图列表
   */
  public List<InvitationView> list(CurrentUser user, UUID organizationId, String status) {
    user.require(organizationId, Perm.ORG_MANAGE_MEMBERS);
    Map<String, Object> params = new HashMap<>();
    params.put("orgId", organizationId);
    String filter = "";
    // 传入状态时按状态过滤，未传则返回全部
    if (status != null && !status.isBlank()) {
      params.put("status", status);
      filter = " and i.status = :status";
    }
    return jdbc.query(VIEW_COLUMNS + " where i.organization_id = :orgId" + filter
        + " order by i.created_at desc limit 200", params, this::mapView);
  }

  /**
   * 查询当前用户可处理的邀请（收件箱）。
   *
   * @param user 当前用户
   * @return 待处理邀请列表
   */
  public List<InvitationView> inbox(CurrentUser user) {
    return jdbc.query(VIEW_COLUMNS + """
         where i.status = 'pending' and i.expires_at > now()
           and (i.invitee_user_id = :userId
                or lower(i.identifier) = lower(:username)
                or lower(i.identifier) = lower(coalesce(:email, '')))
         order by i.created_at desc
        """, Map.of("userId", user.id(), "username", user.username(), "email", emailOf(user.id())),
        this::mapView);
  }

  /**
   * 接受邀请：加入组织、同步工作空间成员关系并标记邀请状态。
   *
   * @param user 当前用户
   * @param invitationId 邀请 ID
   * @return 更新后的邀请视图
   */
  @Transactional
  public InvitationView accept(CurrentUser user, UUID invitationId) {
    Map<String, Object> pending = requirePending(user, invitationId);
    UUID organizationId = (UUID) pending.get("orgId");
    // 已是成员则直接标记接受，保持幂等
    if (members.findByOrganizationIdAndUserIdAndDeletedAtIsNull(organizationId, user.id()).isEmpty()) {
      joinOrganization(organizationId, user.id(), pending);
    }
    markHandled(invitationId, "accepted", user.id());
    audit.log(organizationId, user, "organization", "organization.invitation.accept", "invitation",
        invitationId, "success");
    return findView(invitationId);
  }

  /**
   * 拒绝邀请。
   *
   * @param user 当前用户
   * @param invitationId 邀请 ID
   * @return 更新后的邀请视图
   */
  @Transactional
  public InvitationView decline(CurrentUser user, UUID invitationId) {
    Map<String, Object> pending = requirePending(user, invitationId);
    markHandled(invitationId, "declined", user.id());
    audit.log((UUID) pending.get("orgId"), user, "organization", "organization.invitation.decline", "invitation",
        invitationId, "success");
    return findView(invitationId);
  }

  /**
   * 撤销邀请（组织管理员操作）。
   *
   * @param user 当前用户
   * @param organizationId 组织 ID
   * @param invitationId 邀请 ID
   */
  @Transactional
  public void revoke(CurrentUser user, UUID organizationId, UUID invitationId) {
    user.require(organizationId, Perm.ORG_MANAGE_MEMBERS);
    int updated = jdbc.update("""
        update organization_invitations set status = 'revoked', updated_at = now()
         where id = :id and organization_id = :orgId and status = 'pending'
        """, Map.of("id", invitationId, "orgId", organizationId));
    // 未命中说明邀请不存在或已被处理
    if (updated == 0) throw ApiException.notFound("邀请不存在或已处理");
    audit.log(organizationId, user, "organization", "organization.invitation.revoke", "invitation", invitationId,
        "success");
  }

  /**
   * 通过明文令牌接受邀请（邀请链接落地）。
   *
   * @param user 当前用户
   * @param token 明文令牌
   * @return 更新后的邀请视图
   */
  @Transactional
  public InvitationView acceptByToken(CurrentUser user, String token) {
    UUID invitationId = invitationIdByToken(token);
    return accept(user, invitationId);
  }

  /**
   * 校验批量邀请的入参规模。
   *
   * @param identifiers 被邀请人标识列表
   */
  private void assertBatchSize(List<String> identifiers) {
    // 空列表直接拒绝，避免无意义的事务
    if (identifiers == null || identifiers.isEmpty()) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "identifiers 不能为空");
    }
    if (identifiers.size() > MAX_BATCH_SIZE) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "单次最多邀请 " + MAX_BATCH_SIZE + " 人");
    }
  }

  /**
   * 批量邀请上下文：标识去重、成员/待处理集合与剩余席位。
   *
   * @param memberIdentifiers 已是组织成员的标识
   * @param pendingIdentifiers 存在待处理邀请的标识
   * @param capacity 剩余可邀请席位
   */
  private record InviteBatchContext(Set<String> memberIdentifiers, Set<String> pendingIdentifiers, int capacity) {}

  /**
   * 批量邀请过程中的可变状态：待插入行、成功项与失败项。
   *
   * @param identifiers 原始标识列表
   * @param organizationId 组织 ID
   * @param roleCode 角色编码
   * @param dataScope 数据范围
   * @param invitedBy 邀请人
   * @param rows 待批量插入的参数
   * @param created 成功项
   * @param failed 失败项
   * @param seen 已出现标识
   */
  private record InviteBatch(List<String> identifiers, UUID organizationId, String roleCode, String dataScope,
      UUID invitedBy, List<MapSqlParameterSource> rows, List<Map<String, Object>> created,
      List<Map<String, Object>> failed, Set<String> seen) {

    /**
     * 创建空的批量邀请状态。
     *
     * @param identifiers 原始标识列表
     * @param organizationId 组织 ID
     * @param roleCode 角色编码
     * @param dataScope 数据范围
     * @param invitedBy 邀请人
     */
    InviteBatch(List<String> identifiers, UUID organizationId, String roleCode, String dataScope, UUID invitedBy) {
      this(identifiers, organizationId, roleCode, dataScope, invitedBy, new ArrayList<>(), new ArrayList<>(),
          new ArrayList<>(), new LinkedHashSet<>());
    }
  }

  /**
   * 一次性预取批量邀请所需的成员集合、待处理集合与剩余席位。
   *
   * @param organizationId 组织 ID
   * @param organization 组织实体
   * @param candidates 去重后的候选标识
   * @return 批量邀请上下文
   */
  private InviteBatchContext loadBatchContext(UUID organizationId, Organization organization,
      List<String> candidates) {
    long memberCount = members.countByOrganizationIdAndDeletedAtIsNull(organizationId);
    Set<String> memberIdentifiers = existingMemberIdentifiers(organizationId, candidates);
    Set<String> pendingIdentifiers = pendingIdentifiers(organizationId, candidates);
    return new InviteBatchContext(memberIdentifiers, pendingIdentifiers,
        (int) (organization.getMaxUsers() - memberCount));
  }

  /**
   * 规范化并去重批量标识，空值或重复项直接记入失败列表。
   *
   * @param batch 批量邀请状态
   * @return 去重后的有效标识
   */
  private List<String> collectCandidates(InviteBatch batch) {
    List<String> candidates = new ArrayList<>();
    for (String raw : batch.identifiers()) {
      String identifier = raw == null ? "" : raw.trim().toLowerCase();
      // 空标识与重复标识不进入后续查询
      if (!identifier.isBlank() && batch.seen().add(identifier)) {
        candidates.add(identifier);
      } else {
        batch.failed().add(Map.of("identifier", String.valueOf(raw), "reason", "重复或空的邀请标识"));
      }
    }
    return candidates;
  }

  /**
   * 校验单个标识并在通过时登记待插入行与成功项。
   *
   * @param batch 批量邀请状态
   * @param context 批量邀请上下文
   * @param identifier 规范化标识
   */
  private void acceptCandidate(InviteBatch batch, InviteBatchContext context, String identifier) {
    String rejection = rejectionReason(identifier, context, batch.rows().size());
    // 校验不通过只记录原因，不中断其它标识的处理
    if (rejection != null) {
      batch.failed().add(Map.of("identifier", identifier, "reason", rejection));
      return;
    }
    UUID invitationId = UUID.randomUUID();
    String token = Tokens.random();
    batch.rows().add(batchRow(invitationId, batch, identifier, token));
    batch.created().add(Map.of("id", invitationId, "identifier", identifier, "token", token));
  }

  /**
   * 计算单个标识的拒绝原因。
   *
   * @param identifier 规范化标识
   * @param context 批量邀请上下文
   * @param accepted 已通过校验的数量
   * @return 拒绝原因，通过校验时返回 null
   */
  private String rejectionReason(String identifier, InviteBatchContext context, int accepted) {
    // 优先排除已是成员的用户
    if (context.memberIdentifiers().contains(identifier)) return "该用户已是组织成员";
    // 再排除已有待处理邀请的标识
    if (context.pendingIdentifiers().contains(identifier)) return "已有待处理的邀请";
    // 最后校验剩余席位
    if (accepted >= context.capacity()) return "组织成员数已达上限";
    return null;
  }

  /**
   * 批量写入邀请记录。
   *
   * @param rows 批量参数
   * @return 实际写入行数
   */
  private int batchInsertInvitations(List<MapSqlParameterSource> rows) {
    // 无有效行时直接返回，避免空批量调用
    if (rows.isEmpty()) return 0;
    int[] affected = jdbc.batchUpdate("""
        insert into organization_invitations
          (id, organization_id, invitee_user_id, identifier, role_code, data_scope, token_hash, invited_by, expires_at)
        values (:id, :orgId, :inviteeId, :identifier, :roleCode, :dataScope, :tokenHash, :invitedBy, :expiresAt)
        """, rows.toArray(MapSqlParameterSource[]::new));
    return affected.length;
  }

  /**
   * 组装批量邀请的插入参数。
   *
   * @param invitationId 预生成邀请 ID
   * @param batch 批量邀请状态
   * @param identifier 规范化标识
   * @param token 明文令牌
   * @return 单行插入参数
   */
  private MapSqlParameterSource batchRow(UUID invitationId, InviteBatch batch, String identifier, String token) {
    return new MapSqlParameterSource()
        .addValue("id", invitationId)
        .addValue("orgId", batch.organizationId())
        .addValue("inviteeId", findUserId(identifier))
        .addValue("identifier", identifier)
        .addValue("roleCode", batch.roleCode())
        .addValue("dataScope", batch.dataScope())
        .addValue("tokenHash", Tokens.sha256(token))
        .addValue("invitedBy", batch.invitedBy())
        .addValue("expiresAt", Timestamp.from(Instant.now().plus(DEFAULT_EXPIRES_HOURS, ChronoUnit.HOURS)));
  }

  /**
   * 单条邀请的参数组装。
   *
   * @param organizationId 组织 ID
   * @param identifier 规范化标识
   * @param roleCode 角色编码
   * @param dataScope 数据范围
   * @param expiresInHours 有效小时数
   * @param invitedBy 邀请人
   * @return 插入参数（含明文令牌）
   */
  private Map<String, Object> inviteParams(UUID organizationId, String identifier, String roleCode, String dataScope,
      Integer expiresInHours, UUID invitedBy) {
    String role = blankTo(roleCode, "member");
    roleCatalog.requireAssignable(organizationId, role);
    String scope = DataScope.of(blankTo(dataScope, PermissionService.defaultScope(role).code())).code();
    String token = Tokens.random();
    Map<String, Object> params = new HashMap<>();
    params.put("orgId", organizationId);
    params.put("inviteeId", findUserId(identifier));
    params.put("identifier", identifier);
    params.put("roleCode", role);
    params.put("dataScope", scope);
    params.put("tokenHash", Tokens.sha256(token));
    params.put("invitedBy", invitedBy);
    params.put("expiresAt", Timestamp.from(Instant.now().plus(normalizeHours(expiresInHours), ChronoUnit.HOURS)));
    params.put("token", token);
    return params;
  }

  /**
   * 写入单条邀请。
   *
   * @param params 插入参数
   * @return 邀请 ID
   */
  private UUID insertInvitation(Map<String, Object> params) {
    return jdbc.queryForObject("""
        insert into organization_invitations
          (organization_id, invitee_user_id, identifier, role_code, data_scope, token_hash, invited_by, expires_at)
        values (:orgId, :inviteeId, :identifier, :roleCode, :dataScope, :tokenHash, :invitedBy, :expiresAt)
        returning id
        """, params, UUID.class);
  }

  /**
   * 校验邀请是否可创建：用户不能已是成员，且不能存在待处理邀请。
   *
   * @param organizationId 组织 ID
   * @param identifier 规范化标识
   */
  private void assertInvitable(UUID organizationId, String identifier) {
    UUID inviteeId = findUserId(identifier);
    // 已注册用户需检查成员关系
    if (inviteeId != null
        && members.findByOrganizationIdAndUserIdAndDeletedAtIsNull(organizationId, inviteeId).isPresent()) {
      throw ApiException.duplicate("该用户已是组织成员");
    }
    if (pendingIdentifiers(organizationId, List.of(identifier)).contains(identifier)) {
      throw ApiException.duplicate("已有待处理的邀请");
    }
  }

  /**
   * 读取仍有效且属于当前用户的待处理邀请。
   *
   * @param user 当前用户
   * @param invitationId 邀请 ID
   * @return 邀请关键字段
   */
  private Map<String, Object> requirePending(CurrentUser user, UUID invitationId) {
    Map<String, Object> row = loadInvitation(invitationId);
    // 邀请不存在时返回 404，避免与前缀匹配错误混淆
    if (row == null) throw ApiException.notFound("邀请不存在");
    assertPendingStatus(invitationId, row);
    assertInvitationOwnership(user, row);
    return row;
  }

  /**
   * 校验邀请状态为待处理且未过期，过期时落库为 expired。
   *
   * @param invitationId 邀请 ID
   * @param row 邀请记录
   */
  private void assertPendingStatus(UUID invitationId, Map<String, Object> row) {
    // 已处理（接受/拒绝/撤销）的邀请不允许重复操作
    if (!"pending".equals(row.get("status"))) throw ApiException.conflict("邀请已被处理");
    if (((Instant) row.get("expiresAt")).isBefore(Instant.now())) {
      jdbc.update("update organization_invitations set status = 'expired' where id = :id",
          Map.of("id", invitationId));
      throw ApiException.conflict("邀请已过期");
    }
  }

  /**
   * 校验邀请归属于当前用户（用户 ID、用户名或邮箱任一命中）。
   *
   * @param user 当前用户
   * @param row 邀请记录
   */
  private void assertInvitationOwnership(CurrentUser user, Map<String, Object> row) {
    String identifier = (String) row.get("identifier");
    String email = emailOf(user.id());
    boolean mine = user.id().equals(row.get("inviteeId"))
        || identifier.equalsIgnoreCase(user.username())
        || identifier.equalsIgnoreCase(email == null ? "" : email);
    // 非本人邀请一律拒绝，避免越权接受他人邀请
    if (!mine) throw ApiException.forbidden("该邀请不属于当前用户");
  }

  /**
   * 将用户加入组织并补齐工作空间成员关系。
   *
   * @param organizationId 组织 ID
   * @param userId 用户 ID
   * @param pending 邀请记录
   */
  private void joinOrganization(UUID organizationId, UUID userId, Map<String, Object> pending) {
    Organization organization = requireOrganization(organizationId);
    // 席位用满时终止加入
    if (members.countByOrganizationIdAndDeletedAtIsNull(organizationId) >= organization.getMaxUsers()) {
      throw new ApiException(ErrorCode.QUOTA_EXCEEDED, "组织成员数已达上限");
    }
    jdbc.update("""
        insert into organization_members (organization_id, user_id, role_code, data_scope, status, joined_at)
        values (:orgId, :userId, :roleCode, :dataScope, 'active', now())
        """, Map.of("orgId", organizationId, "userId", userId, "roleCode", pending.get("roleCode"),
        "dataScope", pending.get("dataScope")));
    membershipSync.syncDefaultWorkspaces(organizationId, userId);
  }

  /**
   * 标记邀请已处理。
   *
   * @param invitationId 邀请 ID
   * @param status 目标状态
   * @param userId 处理人
   */
  private void markHandled(UUID invitationId, String status, UUID userId) {
    jdbc.update("""
        update organization_invitations
           set status = :status, accepted_at = case when :status = 'accepted' then now() else accepted_at end,
               invitee_user_id = coalesce(invitee_user_id, :userId), updated_at = now()
         where id = :id
        """, Map.of("status", status, "userId", userId, "id", invitationId));
  }

  /**
   * 加载邀请关键字段。
   *
   * @param invitationId 邀请 ID
   * @return 邀请关键字段，不存在时返回 null
   */
  private Map<String, Object> loadInvitation(UUID invitationId) {
    return jdbc.query("""
        select organization_id, role_code, data_scope, invitee_user_id, identifier, status, expires_at
          from organization_invitations where id = :id
        """, Map.of("id", invitationId), rs -> {
      // 无结果时返回 null，由调用方决定异常语义
      if (!rs.next()) return null;
      Map<String, Object> row = new HashMap<>();
      row.put("orgId", rs.getObject("organization_id", UUID.class));
      row.put("roleCode", rs.getString("role_code"));
      row.put("dataScope", rs.getString("data_scope"));
      row.put("inviteeId", rs.getObject("invitee_user_id", UUID.class));
      row.put("identifier", rs.getString("identifier"));
      row.put("status", rs.getString("status"));
      row.put("expiresAt", rs.getTimestamp("expires_at").toInstant());
      return row;
    });
  }

  /**
   * 按视图字段查询单条邀请。
   *
   * @param invitationId 邀请 ID
   * @return 邀请视图
   */
  private InvitationView findView(UUID invitationId) {
    return jdbc.query(VIEW_COLUMNS + " where i.id = :id", Map.of("id", invitationId), this::mapView).stream()
        .findFirst()
        .orElseThrow(() -> ApiException.notFound("邀请不存在"));
  }

  /**
   * 结果集映射为邀请视图。
   *
   * @param rs 结果集
   * @param rowNum 行号
   * @return 邀请视图
   * @throws java.sql.SQLException 读取失败
   */
  private InvitationView mapView(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
    return new InvitationView(rs.getObject("id", UUID.class), rs.getObject("organization_id", UUID.class),
        rs.getString("org_name"), rs.getString("identifier"), rs.getString("role_code"), rs.getString("data_scope"),
        rs.getString("status"), rs.getTimestamp("expires_at").toInstant(),
        rs.getTimestamp("created_at").toInstant());
  }

  /**
   * 按令牌摘要定位邀请。
   *
   * @param token 明文令牌
   * @return 邀请 ID
   */
  private UUID invitationIdByToken(String token) {
    UUID id = jdbc.query("""
        select id from organization_invitations
         where token_hash = :hash and status = 'pending' and expires_at > now()
        """, Map.of("hash", Tokens.sha256(token)), rs -> rs.next() ? rs.getObject("id", UUID.class) : null);
    // 令牌无效、已使用或已过期统一返回 404，避免探测
    if (id == null) throw ApiException.notFound("邀请链接无效或已过期");
    return id;
  }

  /**
   * 查询组织内已存在待处理邀请的标识集合。
   *
   * @param organizationId 组织 ID
   * @param identifiers 待校验标识
   * @return 待处理标识集合
   */
  private Set<String> pendingIdentifiers(UUID organizationId, List<String> identifiers) {
    // 空集合直接返回，避免空 IN 语句
    if (identifiers.isEmpty()) return Set.of();
    return new HashSet<>(jdbc.queryForList("""
        select lower(identifier) from organization_invitations
         where organization_id = :orgId and status = 'pending' and expires_at > now()
           and lower(identifier) in (:identifiers)
        """, Map.of("orgId", organizationId, "identifiers", identifiers), String.class));
  }

  /**
   * 查询候选标识中已是组织成员的用户名/邮箱集合。
   *
   * @param organizationId 组织 ID
   * @param identifiers 待校验标识
   * @return 已加入组织的标识集合
   */
  private Set<String> existingMemberIdentifiers(UUID organizationId, List<String> identifiers) {
    // 空集合直接返回，避免空 IN 语句
    if (identifiers.isEmpty()) return Set.of();
    return new HashSet<>(jdbc.queryForList("""
        select lower(u.username) from organization_members m join users u on u.id = m.user_id
         where m.organization_id = :orgId and m.deleted_at is null and lower(u.username) in (:identifiers)
        union
        select lower(u.email) from organization_members m join users u on u.id = m.user_id
         where m.organization_id = :orgId and m.deleted_at is null and lower(u.email) in (:identifiers)
        """, Map.of("orgId", organizationId, "identifiers", identifiers), String.class));
  }

  /**
   * 按标识查询用户 ID（用户名或邮箱命中）。
   *
   * @param identifier 规范化标识
   * @return 用户 ID，未注册时返回 null
   */
  private UUID findUserId(String identifier) {
    return jdbc.query("""
        select id from users where deleted_at is null and (lower(username) = :id or lower(email) = :id)
        """, Map.of("id", identifier), rs -> rs.next() ? rs.getObject("id", UUID.class) : null);
  }

  /**
   * 查询用户邮箱。
   *
   * @param userId 用户 ID
   * @return 邮箱，不存在时返回 null
   */
  private String emailOf(UUID userId) {
    return jdbc.query("select email from users where id = :id", Map.of("id", userId),
        rs -> rs.next() ? rs.getString("email") : null);
  }

  /**
   * 校验组织存在。
   *
   * @param organizationId 组织 ID
   * @return 组织实体
   */
  private Organization requireOrganization(UUID organizationId) {
    return organizations.findByIdAndDeletedAtIsNull(organizationId)
        .orElseThrow(() -> ApiException.notFound("组织不存在"));
  }

  /**
   * 校验组织存在且处于可用状态。
   *
   * @param organizationId 组织 ID
   * @return 组织实体
   */
  private Organization requireActiveOrganization(UUID organizationId) {
    Organization organization = requireOrganization(organizationId);
    // 停用组织不允许继续拉新
    if (!"active".equals(organization.getStatus())) throw ApiException.conflict("组织已停用，无法邀请成员");
    return organization;
  }

  /**
   * 规范化邀请标识。
   *
   * @param identifier 原始标识
   * @return 小写去空格标识
   */
  private String normalizeIdentifier(String identifier) {
    String normalized = identifier == null ? "" : identifier.trim().toLowerCase();
    // 空标识无法定位被邀请人
    if (normalized.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "邀请标识不能为空");
    return normalized;
  }

  /**
   * 规范化有效期。
   *
   * @param hours 请求中的小时数
   * @return 落在 [1, 720] 区间的小时数
   */
  private int normalizeHours(Integer hours) {
    // 非法或超范围时回落到默认 72 小时
    if (hours == null || hours <= 0 || hours > MAX_EXPIRES_HOURS) return DEFAULT_EXPIRES_HOURS;
    return hours;
  }

  /**
   * 空字符串回落到默认值。
   *
   * @param value 原值
   * @param fallback 默认值
   * @return 非空原值或默认值
   */
  private String blankTo(String value, String fallback) {
    // 空值统一走默认值，保证角色与范围始终有效
    return value == null || value.isBlank() ? fallback : value;
  }
}
