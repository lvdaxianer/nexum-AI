package com.nexum.workos.riskcompliance;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.security.Perm;
import com.nexum.workos.security.PermissionService;
import com.nexum.workos.service.AuditService;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 访问复核（access review）领域服务。
 *
 * <p>复核决定 revoke 时不允许只改自家表就宣称「已回收」，必须按
 * subject_user_id + permission_code 找到真实的授权来源：</p>
 * <ul>
 *   <li>自定义角色授权：若该角色只授予这一项权限，直接软删除 user_roles 行完成真实回收；</li>
 *   <li>组织内置角色（owner/admin/manager/member/guest）：内置角色不可局部裁剪，记录回收意图到审计并
 *       明确返回 {@code requiresManualRevoke = true}；</li>
 *   <li>多权限自定义角色：局部删除授权会连带回收无关权限，同样返回 {@code requiresManualRevoke = true}。</li>
 * </ul>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@Service
public class AccessReviewService {
  static final Set<String> REVIEW_STATUSES = Set.of("draft", "in_progress", "completed", "cancelled");
  static final Set<String> DECISIONS = Set.of("keep", "revoke", "pending");

  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;

  public AccessReviewService(NamedParameterJdbcTemplate jdbc, AuditService audit) {
    this.jdbc = jdbc;
    this.audit = audit;
  }

  /**
   * 创建访问复核批次。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param name 复核名称
   * @param scope 复核范围
   * @param dueDate 截止日期
   * @param reviewerId 复核人
   * @param status 初始状态
   * @return 复核视图
   */
  @Transactional
  public Map<String, Object> createReview(CurrentUser user, UUID orgId, String name, String scope, LocalDate dueDate,
      UUID reviewerId, String status) {
    user.require(orgId, Perm.RISK_MANAGE);
    String normalizedName = RiskSupport.requireText(name, "复核名称", 240);
    String normalizedStatus = status == null || status.isBlank() ? "in_progress" : status.trim();
    if (!REVIEW_STATUSES.contains(normalizedStatus)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知复核状态：" + normalizedStatus);
    }
    RiskSupport.requireMember(jdbc, orgId, reviewerId, "复核人");
    UUID id = jdbc.queryForObject("""
        insert into access_review (organization_id, name, scope, status, due_date, reviewer_id, created_by)
        values (:orgId, :name, :scope, :status, :dueDate, :reviewerId, :userId)
        returning id
        """, RiskSupport.params("orgId", orgId, "name", normalizedName,
        "scope", scope == null || scope.isBlank() ? "organization" : scope.trim(),
        "status", normalizedStatus, "dueDate", dueDate, "reviewerId", reviewerId, "userId", user.id()), UUID.class);
    audit.log(orgId, user, "risk", "access_review.create", "access_review", id, "success");
    return review(orgId, id);
  }

  /**
   * 查询访问复核批次。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param status 状态过滤
   * @return 复核列表
   */
  public List<Map<String, Object>> listReviews(CurrentUser user, UUID orgId, String status) {
    user.require(orgId, Perm.RISK_VIEW);
    return jdbc.queryForList("""
        select r.id, r.name, r.scope, r.status, to_char(r.due_date, 'YYYY-MM-DD') as "dueDate",
               r.reviewer_id as "reviewerId", u.nickname as "reviewerName", r.completed_at as "completedAt",
               r.created_at as "createdAt", r.version,
               (select count(*) from access_review_item i
                 where i.review_id = r.id and i.deleted_at is null) as "itemCount",
               (select count(*) from access_review_item i
                 where i.review_id = r.id and i.deleted_at is null and i.decision = 'pending') as "pendingCount",
               (select count(*) from access_review_item i
                 where i.review_id = r.id and i.deleted_at is null and i.decision = 'keep') as "keepCount",
               (select count(*) from access_review_item i
                 where i.review_id = r.id and i.deleted_at is null and i.decision = 'revoke') as "revokeCount"
          from access_review r left join users u on u.id = r.reviewer_id
         where r.organization_id = :orgId and r.deleted_at is null
           and (cast(:status as varchar) is null or r.status = cast(:status as varchar))
         order by r.created_at desc limit 200
        """, RiskSupport.params("orgId", orgId, "status", RiskSupport.trimToNull(status)));
  }

  /**
   * 复核详情，含全部复核项。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param reviewId 复核 ID
   * @return 复核详情
   */
  public Map<String, Object> reviewDetail(CurrentUser user, UUID orgId, UUID reviewId) {
    user.require(orgId, Perm.RISK_VIEW);
    Map<String, Object> review = review(orgId, reviewId);
    review.put("items", jdbc.queryForList("""
        select i.id, i.review_id as "reviewId", i.subject_user_id as "subjectUserId", us.nickname as "subjectName",
               i.permission_code as "permissionCode", p.name as "permissionName", i.decision,
               i.decided_by as "decidedBy", ud.nickname as "decidedByName", i.decided_at as "decidedAt",
               i.reason, i.grant_source as "grantSource", i.revoke_status as "revokeStatus",
               i.revoke_detail as "revokeDetail", i.version
          from access_review_item i
          left join users us on us.id = i.subject_user_id
          left join users ud on ud.id = i.decided_by
          left join permissions p on p.code = i.permission_code
         where i.review_id = :reviewId and i.organization_id = :orgId and i.deleted_at is null
         order by i.created_at asc
        """, RiskSupport.params("reviewId", reviewId, "orgId", orgId)));
    return review;
  }

  /**
   * 新增复核项，并记录当时的授权来源。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param reviewId 复核 ID
   * @param subjectUserId 被复核用户
   * @param permissionCode 被复核权限
   * @return 复核项视图
   */
  @Transactional
  public Map<String, Object> addItem(CurrentUser user, UUID orgId, UUID reviewId, UUID subjectUserId,
      String permissionCode) {
    user.require(orgId, Perm.RISK_MANAGE);
    Map<String, Object> review = reviewRow(orgId, reviewId);
    assertReviewOpen(review);
    if (subjectUserId == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, "subjectUserId 不能为空");
    RiskSupport.requireMember(jdbc, orgId, subjectUserId, "复核对象");
    String permission = RiskSupport.requireText(permissionCode, "权限编码", 64);
    Long known = jdbc.queryForObject("select count(*) from permissions where code = :code",
        RiskSupport.params("code", permission), Long.class);
    if (known == null || known == 0) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知权限编码：" + permission);
    }
    Long duplicated = jdbc.queryForObject("""
        select count(*) from access_review_item
         where review_id = :reviewId and subject_user_id = :subjectUserId and permission_code = :permission
           and deleted_at is null
        """, RiskSupport.params("reviewId", reviewId, "subjectUserId", subjectUserId, "permission", permission),
        Long.class);
    if (duplicated != null && duplicated > 0) {
      throw ApiException.duplicate("该复核已包含相同的用户与权限组合：" + permission);
    }
    String grantSource = effectiveGrantSource(orgId, subjectUserId, permission);
    UUID id = jdbc.queryForObject("""
        insert into access_review_item (organization_id, review_id, subject_user_id, permission_code, decision,
                                        grant_source, created_by)
        values (:orgId, :reviewId, :subjectUserId, :permission, 'pending', :grantSource, :userId)
        returning id
        """, RiskSupport.params("orgId", orgId, "reviewId", reviewId, "subjectUserId", subjectUserId,
        "permission", permission, "grantSource", grantSource, "userId", user.id()), UUID.class);
    if ("draft".equals(String.valueOf(review.get("status")))) {
      jdbc.update("""
          update access_review set status = 'in_progress', updated_at = now(), version = version + 1
           where id = :id and organization_id = :orgId
          """, RiskSupport.params("id", reviewId, "orgId", orgId));
    }
    audit.log(orgId, user, "risk", "access_review.item.create", "access_review_item", id, "success");
    return item(orgId, id);
  }

  /**
   * 对复核项做出决定。revoke 会真实回收授权，或显式返回 requiresManualRevoke。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param itemId 复核项 ID
   * @param decision keep | revoke | pending
   * @param reason 决定说明
   * @return 复核项视图，附回收结果语义
   */
  @Transactional
  public Map<String, Object> decide(CurrentUser user, UUID orgId, UUID itemId, String decision, String reason) {
    user.require(orgId, Perm.RISK_MANAGE);
    Map<String, Object> itemRow = itemRow(orgId, itemId);
    Map<String, Object> review = reviewRow(orgId, (UUID) itemRow.get("review_id"));
    assertReviewOpen(review);
    String target = RiskSupport.trimToNull(decision);
    if (target == null || !DECISIONS.contains(target)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知复核决定：" + decision);
    }
    String normalizedReason = RiskSupport.trimToNull(reason);

    Map<String, Object> revokeResult = Map.of();
    if ("revoke".equals(target)) {
      revokeResult = performRevoke(orgId, user, itemRow, itemId);
      jdbc.update("""
          update access_review_item
             set decision = 'revoke', decided_by = :userId, decided_at = now(), reason = :reason,
                 revoke_status = :revokeStatus, revoke_detail = :revokeDetail,
                 updated_at = now(), version = version + 1
           where id = :id and organization_id = :orgId and deleted_at is null
          """, RiskSupport.params("userId", user.id(), "reason", normalizedReason,
          "revokeStatus", revokeResult.get("revokeStatus"), "revokeDetail", revokeResult.get("revokeDetail"),
          "id", itemId, "orgId", orgId));
    } else if ("keep".equals(target)) {
      jdbc.update("""
          update access_review_item
             set decision = 'keep', decided_by = :userId, decided_at = now(), reason = :reason,
                 revoke_status = null, revoke_detail = null, updated_at = now(), version = version + 1
           where id = :id and organization_id = :orgId and deleted_at is null
          """, RiskSupport.params("userId", user.id(), "reason", normalizedReason, "id", itemId, "orgId", orgId));
    } else {
      jdbc.update("""
          update access_review_item
             set decision = 'pending', decided_by = null, decided_at = null, reason = :reason,
                 revoke_status = null, revoke_detail = null, updated_at = now(), version = version + 1
           where id = :id and organization_id = :orgId and deleted_at is null
          """, RiskSupport.params("reason", normalizedReason, "id", itemId, "orgId", orgId));
    }

    boolean completed = completeReviewIfDone(orgId, (UUID) itemRow.get("review_id"));
    audit.log(orgId, user, "risk", "access_review.item.decide", "access_review_item", itemId, "success");

    Map<String, Object> result = new LinkedHashMap<>(item(orgId, itemId));
    result.put("reviewCompleted", completed);
    if ("revoke".equals(target)) {
      result.put("revoked", revokeResult.get("revoked"));
      result.put("requiresManualRevoke", revokeResult.get("requiresManualRevoke"));
      // 契约字段名：requires_manual_revoke（与内部驼峰同时返回，便于前端按契约取值）
      result.put("requires_manual_revoke", revokeResult.get("requiresManualRevoke"));
      result.put("revokedRoleCodes", revokeResult.get("revokedRoleCodes"));
      result.put("manualRevokeReasons", revokeResult.get("manualRevokeReasons"));
    } else {
      result.put("revoked", false);
      result.put("requiresManualRevoke", false);
      result.put("requires_manual_revoke", false);
    }
    return result;
  }

  /**
   * 真实执行回收：能改的自定义角色授权立刻撤销，不能改的内置角色只记录回收意图。
   */
  private Map<String, Object> performRevoke(UUID orgId, CurrentUser user, Map<String, Object> itemRow, UUID itemId) {
    UUID subjectUserId = (UUID) itemRow.get("subject_user_id");
    String permission = String.valueOf(itemRow.get("permission_code"));

    String roleCode = jdbc.query("""
        select role_code from organization_members
         where organization_id = :orgId and user_id = :userId and deleted_at is null and status = 'active'
        """, RiskSupport.params("orgId", orgId, "userId", subjectUserId),
        rs -> rs.next() ? rs.getString("role_code") : null);
    boolean builtinGrants = roleCode != null && PermissionService.builtinPermissions(roleCode).contains(permission);

    List<Map<String, Object>> customGrants = jdbc.queryForList("""
        select ur.id as "grantId", r.id as "roleId", r.code as "roleCode", r.name as "roleName",
               (select count(*) from role_permissions rp2 where rp2.role_id = r.id) as "permissionCount"
          from user_roles ur
          join roles r on r.id = ur.role_id
          join role_permissions rp on rp.role_id = r.id
         where ur.user_id = :subjectUserId and ur.organization_id = :orgId and ur.deleted_at is null
           and (ur.expires_at is null or ur.expires_at > now())
           and r.deleted_at is null and rp.permission_code = :permission
        """, RiskSupport.params("subjectUserId", subjectUserId, "orgId", orgId, "permission", permission));

    List<UUID> revocableGrants = new ArrayList<>();
    List<Map<String, Object>> manualReasons = new ArrayList<>();
    List<String> revokedRoleCodes = new ArrayList<>();
    for (Map<String, Object> grant : customGrants) {
      int permissionCount = ((Number) grant.get("permissionCount")).intValue();
      if (permissionCount == 1) {
        revocableGrants.add((UUID) grant.get("grantId"));
        revokedRoleCodes.add(String.valueOf(grant.get("roleCode")));
      } else {
        manualReasons.add(Map.of("source", "custom_role", "roleCode", String.valueOf(grant.get("roleCode")),
            "message", "自定义角色 " + grant.get("roleCode") + " 同时授予 " + permissionCount
                + " 项权限，直接回收会连带移除无关权限，需管理员拆分角色后处理"));
      }
    }
    if (builtinGrants) {
      manualReasons.add(Map.of("source", "builtin_role", "roleCode", String.valueOf(roleCode),
          "message", "权限 " + permission + " 来自组织内置角色 " + roleCode + "，内置角色不支持局部裁剪，需管理员调整成员角色"));
    }

    int revokedGrants = 0;
    if (!revocableGrants.isEmpty()) {
      revokedGrants = jdbc.update("""
          update user_roles set deleted_at = now()
           where id in (:ids) and deleted_at is null
          """, RiskSupport.params("ids", revocableGrants));
    }
    boolean requiresManualRevoke = !manualReasons.isEmpty();

    String revokeStatus;
    if (requiresManualRevoke) {
      revokeStatus = "manual_required";
    } else if (revokedGrants > 0) {
      revokeStatus = "revoked";
    } else {
      revokeStatus = "no_grant";
    }

    StringBuilder detail = new StringBuilder();
    if (revokedGrants > 0) {
      detail.append("已回收自定义角色授权：").append(String.join(",", revokedRoleCodes));
    }
    if (requiresManualRevoke) {
      if (detail.length() > 0) detail.append("；");
      detail.append("需人工回收：");
      for (Map<String, Object> reason : manualReasons) detail.append(reason.get("message")).append("；");
    }
    if (detail.length() == 0) detail.append("未发现该用户在组织内的有效授权来源");

    if (revokedGrants > 0) {
      audit.log(orgId, user, "risk", "access_review.revoke", "access_review_item", itemId, "success");
    }
    if (requiresManualRevoke) {
      // 回收意图必须留痕，避免出现「已回收」的假象
      audit.log(orgId, user, "risk", "access_review.revoke_intent", "access_review_item", itemId, "manual_required");
    }

    Map<String, Object> result = new LinkedHashMap<>();
    result.put("revokeStatus", revokeStatus);
    result.put("revokeDetail", detail.toString());
    result.put("revoked", revokedGrants > 0);
    result.put("requiresManualRevoke", requiresManualRevoke);
    result.put("revokedRoleCodes", revokedRoleCodes);
    result.put("manualRevokeReasons", manualReasons);
    return result;
  }

  /** 全部复核项已决定时收口批次。 */
  private boolean completeReviewIfDone(UUID orgId, UUID reviewId) {
    Long total = jdbc.queryForObject("""
        select count(*) from access_review_item where review_id = :id and deleted_at is null
        """, RiskSupport.params("id", reviewId), Long.class);
    Long pending = jdbc.queryForObject("""
        select count(*) from access_review_item
         where review_id = :id and deleted_at is null and decision = 'pending'
        """, RiskSupport.params("id", reviewId), Long.class);
    if (total == null || total == 0 || pending == null || pending > 0) return false;
    int changed = jdbc.update("""
        update access_review
           set status = 'completed', completed_at = coalesce(completed_at, now()), updated_at = now(),
               version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
           and status in ('draft', 'in_progress')
        """, RiskSupport.params("id", reviewId, "orgId", orgId));
    return changed > 0;
  }

  private String effectiveGrantSource(UUID orgId, UUID subjectUserId, String permission) {
    String roleCode = jdbc.query("""
        select role_code from organization_members
         where organization_id = :orgId and user_id = :userId and deleted_at is null and status = 'active'
        """, RiskSupport.params("orgId", orgId, "userId", subjectUserId),
        rs -> rs.next() ? rs.getString("role_code") : null);
    if (roleCode != null && PermissionService.builtinPermissions(roleCode).contains(permission)) {
      return "builtin_role";
    }
    Long custom = jdbc.queryForObject("""
        select count(*) from user_roles ur
          join roles r on r.id = ur.role_id
          join role_permissions rp on rp.role_id = r.id
         where ur.user_id = :subjectUserId and ur.organization_id = :orgId and ur.deleted_at is null
           and (ur.expires_at is null or ur.expires_at > now())
           and r.deleted_at is null and rp.permission_code = :permission
        """, RiskSupport.params("subjectUserId", subjectUserId, "orgId", orgId, "permission", permission), Long.class);
    return custom != null && custom > 0 ? "custom_role" : "none";
  }

  private void assertReviewOpen(Map<String, Object> review) {
    String status = String.valueOf(review.get("status"));
    if ("completed".equals(status) || "cancelled".equals(status)) {
      throw new ApiException(ErrorCode.CONFLICT, "复核已" + ("completed".equals(status) ? "完成" : "取消") + "，不能再变更");
    }
  }

  private Map<String, Object> reviewRow(UUID orgId, UUID reviewId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select r.id, r.name, r.scope, r.status, r.reviewer_id, r.completed_at, r.version
          from access_review r
         where r.id = :id and r.organization_id = :orgId and r.deleted_at is null
        """, RiskSupport.params("id", reviewId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("访问复核不存在");
    return rows.get(0);
  }

  /**
   * 复核视图。
   *
   * @param orgId 组织
   * @param reviewId 复核 ID
   * @return 复核视图
   */
  public Map<String, Object> review(UUID orgId, UUID reviewId) {
    reviewRow(orgId, reviewId);
    return new LinkedHashMap<>(jdbc.queryForMap("""
        select r.id, r.name, r.scope, r.status, to_char(r.due_date, 'YYYY-MM-DD') as "dueDate",
               r.reviewer_id as "reviewerId", u.nickname as "reviewerName", r.completed_at as "completedAt",
               r.created_at as "createdAt", r.updated_at as "updatedAt", r.version
          from access_review r left join users u on u.id = r.reviewer_id
         where r.id = :id and r.organization_id = :orgId
        """, RiskSupport.params("id", reviewId, "orgId", orgId)));
  }

  private Map<String, Object> itemRow(UUID orgId, UUID itemId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select i.id, i.review_id, i.subject_user_id, i.permission_code, i.decision, i.grant_source, i.version
          from access_review_item i
         where i.id = :id and i.organization_id = :orgId and i.deleted_at is null
        """, RiskSupport.params("id", itemId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("复核项不存在");
    return rows.get(0);
  }

  /**
   * 复核项视图。
   *
   * @param orgId 组织
   * @param itemId 复核项 ID
   * @return 复核项视图
   */
  public Map<String, Object> item(UUID orgId, UUID itemId) {
    itemRow(orgId, itemId);
    return new LinkedHashMap<>(jdbc.queryForMap("""
        select i.id, i.review_id as "reviewId", r.name as "reviewName", r.status as "reviewStatus",
               i.subject_user_id as "subjectUserId", us.nickname as "subjectName",
               i.permission_code as "permissionCode", p.name as "permissionName", i.decision,
               i.decided_by as "decidedBy", ud.nickname as "decidedByName", i.decided_at as "decidedAt",
               i.reason, i.grant_source as "grantSource", i.revoke_status as "revokeStatus",
               i.revoke_detail as "revokeDetail", i.version, i.created_at as "createdAt"
          from access_review_item i
          join access_review r on r.id = i.review_id
          left join users us on us.id = i.subject_user_id
          left join users ud on ud.id = i.decided_by
          left join permissions p on p.code = i.permission_code
         where i.id = :id and i.organization_id = :orgId
        """, RiskSupport.params("id", itemId, "orgId", orgId)));
  }
}
