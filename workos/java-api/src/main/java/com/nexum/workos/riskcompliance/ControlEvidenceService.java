package com.nexum.workos.riskcompliance;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.security.Perm;
import com.nexum.workos.service.AuditService;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 风险控制项与合规证据领域服务。
 *
 * <p>证据一旦锁定即不可变更：PATCH / DELETE 直接返回 409 CONFLICT，锁定动作自身写入审计。
 * 证据 sha256 必须是 64 位十六进制，并以 (control_id, sha256) 唯一约束阻止重复取证。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@Service
public class ControlEvidenceService {
  static final Set<String> FREQUENCIES = Set.of("continuous", "daily", "weekly", "monthly", "quarterly", "annual",
      "ad_hoc");
  static final Set<String> CONTROL_STATUSES = Set.of("planned", "active", "retired");

  private final NamedParameterJdbcTemplate jdbc;
  private final RiskService risks;
  private final AuditService audit;

  public ControlEvidenceService(NamedParameterJdbcTemplate jdbc, RiskService risks, AuditService audit) {
    this.jdbc = jdbc;
    this.risks = risks;
    this.audit = audit;
  }

  /**
   * 为风险新增控制项。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param riskId 风险 ID
   * @param code 控制项编码（组织内唯一）
   * @param title 控制项名称
   * @param objective 控制目标
   * @param frequency 执行频率
   * @param ownerId 执行人
   * @param reviewerId 复核人
   * @param evidenceType 证据类型
   * @param effectiveFrom 生效开始
   * @param effectiveTo 生效结束
   * @param status 初始状态
   * @return 控制项视图
   */
  @Transactional
  public Map<String, Object> createControl(CurrentUser user, UUID orgId, UUID riskId, String code, String title,
      String objective, String frequency, UUID ownerId, UUID reviewerId, String evidenceType, LocalDate effectiveFrom,
      LocalDate effectiveTo, String status) {
    user.require(orgId, Perm.RISK_MANAGE);
    risks.requireRisk(orgId, riskId);
    String normalizedCode = RiskSupport.requireText(code, "控制项编码", 64);
    String normalizedFrequency = frequency == null || frequency.isBlank() ? "quarterly" : frequency.trim();
    if (!FREQUENCIES.contains(normalizedFrequency)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知控制频率：" + normalizedFrequency);
    }
    String normalizedStatus = status == null || status.isBlank() ? "planned" : status.trim();
    if (!CONTROL_STATUSES.contains(normalizedStatus)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知控制项状态：" + normalizedStatus);
    }
    assertEffectiveRange(effectiveFrom, effectiveTo);
    RiskSupport.requireMember(jdbc, orgId, ownerId, "控制项执行人");
    RiskSupport.requireMember(jdbc, orgId, reviewerId, "控制项复核人");
    assertControlCodeAvailable(orgId, normalizedCode, null);

    UUID id = jdbc.queryForObject("""
        insert into risk_control (organization_id, risk_id, code, title, objective, frequency, owner_id, reviewer_id,
                                  evidence_type, effective_from, effective_to, status, created_by)
        values (:orgId, :riskId, :code, :title, :objective, :frequency, :ownerId, :reviewerId,
                :evidenceType, :effectiveFrom, :effectiveTo, :status, :userId)
        returning id
        """, RiskSupport.params("orgId", orgId, "riskId", riskId, "code", normalizedCode,
        "title", RiskSupport.trimToNull(title), "objective", RiskSupport.trimToNull(objective),
        "frequency", normalizedFrequency, "ownerId", ownerId, "reviewerId", reviewerId,
        "evidenceType", evidenceType == null || evidenceType.isBlank() ? "document" : evidenceType.trim(),
        "effectiveFrom", effectiveFrom, "effectiveTo", effectiveTo, "status", normalizedStatus,
        "userId", user.id()), UUID.class);
    audit.log(orgId, user, "risk", "control.create", "risk_control", id, "success");
    return control(orgId, id);
  }

  /**
   * 查询某风险下的控制项。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param riskId 风险 ID
   * @return 控制项列表
   */
  public List<Map<String, Object>> listControls(CurrentUser user, UUID orgId, UUID riskId) {
    user.require(orgId, Perm.RISK_VIEW);
    risks.requireRisk(orgId, riskId);
    return jdbc.queryForList("""
        select c.id, c.risk_id as "riskId", c.code, c.title, c.objective, c.frequency,
               c.owner_id as "ownerId", uo.nickname as "ownerName", c.reviewer_id as "reviewerId",
               ur.nickname as "reviewerName", c.evidence_type as "evidenceType",
               to_char(c.effective_from, 'YYYY-MM-DD') as "effectiveFrom",
               to_char(c.effective_to, 'YYYY-MM-DD') as "effectiveTo", c.status, c.version,
               c.created_at as "createdAt",
               (select count(*) from compliance_evidence e
                 where e.control_id = c.id and e.deleted_at is null) as "evidenceCount",
               (select count(*) from compliance_evidence e
                 where e.control_id = c.id and e.deleted_at is null and e.locked) as "lockedEvidenceCount"
          from risk_control c
          left join users uo on uo.id = c.owner_id
          left join users ur on ur.id = c.reviewer_id
         where c.risk_id = :riskId and c.organization_id = :orgId and c.deleted_at is null
         order by c.created_at asc
        """, RiskSupport.params("riskId", riskId, "orgId", orgId));
  }

  /**
   * 更新控制项。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param controlId 控制项 ID
   * @param patch 待更新字段
   * @return 更新后的控制项
   */
  @Transactional
  public Map<String, Object> updateControl(CurrentUser user, UUID orgId, UUID controlId, Map<String, Object> patch) {
    user.require(orgId, Perm.RISK_MANAGE);
    Map<String, Object> current = controlRow(orgId, controlId);

    Map<String, Object> updates = new LinkedHashMap<>();
    if (patch.containsKey("code")) {
      String code = RiskSupport.requireText(patch.get("code"), "控制项编码", 64);
      assertControlCodeAvailable(orgId, code, controlId);
      updates.put("code", code);
    }
    if (patch.containsKey("title")) updates.put("title", RiskSupport.trimToNull(patch.get("title")));
    if (patch.containsKey("objective")) updates.put("objective", RiskSupport.trimToNull(patch.get("objective")));
    if (patch.containsKey("frequency")) {
      String frequency = RiskSupport.trimToNull(patch.get("frequency"));
      if (frequency == null || !FREQUENCIES.contains(frequency)) {
        throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知控制频率：" + patch.get("frequency"));
      }
      updates.put("frequency", frequency);
    }
    if (patch.containsKey("ownerId")) {
      UUID ownerId = RiskSupport.toUuid(patch.get("ownerId"));
      RiskSupport.requireMember(jdbc, orgId, ownerId, "控制项执行人");
      updates.put("owner_id", ownerId);
    }
    if (patch.containsKey("reviewerId")) {
      UUID reviewerId = RiskSupport.toUuid(patch.get("reviewerId"));
      RiskSupport.requireMember(jdbc, orgId, reviewerId, "控制项复核人");
      updates.put("reviewer_id", reviewerId);
    }
    if (patch.containsKey("evidenceType")) {
      updates.put("evidence_type", RiskSupport.trimToNull(patch.get("evidenceType")));
    }
    LocalDate effectiveFrom = patch.containsKey("effectiveFrom")
        ? RiskSupport.toDate(patch.get("effectiveFrom")) : RiskSupport.toDate(current.get("effective_from"));
    LocalDate effectiveTo = patch.containsKey("effectiveTo")
        ? RiskSupport.toDate(patch.get("effectiveTo")) : RiskSupport.toDate(current.get("effective_to"));
    assertEffectiveRange(effectiveFrom, effectiveTo);
    updates.put("effective_from", effectiveFrom);
    updates.put("effective_to", effectiveTo);
    if (patch.containsKey("status")) {
      String status = RiskSupport.trimToNull(patch.get("status"));
      if (status == null || !CONTROL_STATUSES.contains(status)) {
        throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知控制项状态：" + patch.get("status"));
      }
      updates.put("status", status);
    }

    List<String> sets = new ArrayList<>();
    updates.forEach((column, value) -> sets.add(column + " = :" + column));
    sets.add("updated_at = now()");
    sets.add("version = version + 1");
    Map<String, Object> params = new HashMap<>(updates);
    params.put("id", controlId);
    params.put("orgId", orgId);
    params.put("version", patch.get("version") == null
        ? ((Number) current.get("version")).longValue()
        : RiskSupport.toLong(patch.get("version")));
    int changed = jdbc.update("update risk_control set " + String.join(", ", sets)
        + " where id = :id and organization_id = :orgId and deleted_at is null and version = :version", params);
    if (changed == 0) throw new ApiException(ErrorCode.CONFLICT, "控制项已被其他操作修改，请刷新后重试");
    audit.log(orgId, user, "risk", "control.update", "risk_control", controlId, "success");
    return control(orgId, controlId);
  }

  /**
   * 登记合规证据，sha256 必须是 64 位十六进制。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param controlId 控制项 ID
   * @param title 证据标题
   * @param source 证据来源
   * @param fileRef 文件引用
   * @param sha256 文件摘要
   * @param collectedAt 采集时间，缺省当前时间
   * @param collectedBy 采集人，缺省当前用户
   * @param retentionUntil 保留至
   * @return 证据视图
   */
  @Transactional
  public Map<String, Object> addEvidence(CurrentUser user, UUID orgId, UUID controlId, String title, String source,
      String fileRef, String sha256, Instant collectedAt, UUID collectedBy, LocalDate retentionUntil) {
    user.require(orgId, Perm.RISK_MANAGE);
    controlRow(orgId, controlId);
    String normalizedTitle = RiskSupport.requireText(title, "证据标题", 240);
    String normalizedSha = RiskSupport.normalizeSha256(sha256);
    RiskSupport.requireMember(jdbc, orgId, collectedBy, "证据采集人");
    Long duplicated = jdbc.queryForObject("""
        select count(*) from compliance_evidence
         where control_id = :controlId and sha256 = :sha256 and deleted_at is null
        """, RiskSupport.params("controlId", controlId, "sha256", normalizedSha), Long.class);
    if (duplicated != null && duplicated > 0) {
      throw ApiException.duplicate("该控制项已存在相同 sha256 的证据：" + normalizedSha);
    }

    UUID id = jdbc.queryForObject("""
        insert into compliance_evidence (organization_id, control_id, title, source, file_ref, sha256,
                                         collected_at, collected_by, retention_until, created_by)
        values (:orgId, :controlId, :title, :source, :fileRef, :sha256,
                coalesce(cast(:collectedAt as timestamptz), now()), :collectedBy, :retentionUntil, :userId)
        returning id
        """, RiskSupport.params("orgId", orgId, "controlId", controlId, "title", normalizedTitle,
        "source", RiskSupport.trimToNull(source), "fileRef", RiskSupport.trimToNull(fileRef),
        "sha256", normalizedSha, "collectedAt", timestamp(collectedAt),
        "collectedBy", collectedBy == null ? user.id() : collectedBy,
        "retentionUntil", retentionUntil, "userId", user.id()), UUID.class);
    audit.log(orgId, user, "risk", "evidence.create", "compliance_evidence", id, "success");
    return evidence(orgId, id);
  }

  /**
   * 查询某控制项的证据。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param controlId 控制项 ID
   * @return 证据列表
   */
  public List<Map<String, Object>> listEvidence(CurrentUser user, UUID orgId, UUID controlId) {
    user.require(orgId, Perm.RISK_VIEW);
    controlRow(orgId, controlId);
    return jdbc.queryForList("""
        select e.id, e.control_id as "controlId", e.title, e.source, e.file_ref as "fileRef", e.sha256,
               e.collected_at as "collectedAt", e.collected_by as "collectedBy", uc.nickname as "collectedByName",
               to_char(e.retention_until, 'YYYY-MM-DD') as "retentionUntil", e.locked, e.locked_at as "lockedAt",
               e.locked_by as "lockedBy", ul.nickname as "lockedByName", e.version, e.created_at as "createdAt"
          from compliance_evidence e
          left join users uc on uc.id = e.collected_by
          left join users ul on ul.id = e.locked_by
         where e.control_id = :controlId and e.organization_id = :orgId and e.deleted_at is null
         order by e.collected_at desc, e.created_at desc
        """, RiskSupport.params("controlId", controlId, "orgId", orgId));
  }

  /**
   * 锁定证据，写入 locked_at / locked_by 并记录审计；锁定后 PATCH、DELETE 返回 409。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param evidenceId 证据 ID
   * @return 锁定后的证据
   */
  @Transactional
  public Map<String, Object> lockEvidence(CurrentUser user, UUID orgId, UUID evidenceId) {
    user.require(orgId, Perm.RISK_MANAGE);
    Map<String, Object> current = evidenceRow(orgId, evidenceId);
    if (Boolean.TRUE.equals(current.get("locked"))) {
      throw new ApiException(ErrorCode.CONFLICT, "证据已锁定，无需重复锁定");
    }
    jdbc.update("""
        update compliance_evidence
           set locked = true, locked_at = now(), locked_by = :userId, updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null and locked = false
        """, RiskSupport.params("userId", user.id(), "id", evidenceId, "orgId", orgId));
    audit.log(orgId, user, "risk", "evidence.lock", "compliance_evidence", evidenceId, "success");
    return evidence(orgId, evidenceId);
  }

  /**
   * 修改未锁定的证据；已锁定证据返回 409。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param evidenceId 证据 ID
   * @param patch 待更新字段
   * @return 更新后的证据
   */
  @Transactional
  public Map<String, Object> updateEvidence(CurrentUser user, UUID orgId, UUID evidenceId, Map<String, Object> patch) {
    user.require(orgId, Perm.RISK_MANAGE);
    Map<String, Object> current = evidenceRow(orgId, evidenceId);
    assertUnlocked(current);

    Map<String, Object> updates = new LinkedHashMap<>();
    if (patch.containsKey("title")) {
      updates.put("title", RiskSupport.requireText(patch.get("title"), "证据标题", 240));
    }
    if (patch.containsKey("source")) updates.put("source", RiskSupport.trimToNull(patch.get("source")));
    if (patch.containsKey("fileRef")) updates.put("file_ref", RiskSupport.trimToNull(patch.get("fileRef")));
    if (patch.containsKey("sha256")) {
      String sha = RiskSupport.normalizeSha256(String.valueOf(patch.get("sha256")));
      Long duplicated = jdbc.queryForObject("""
          select count(*) from compliance_evidence
           where control_id = :controlId and sha256 = :sha256 and deleted_at is null and id <> :id
          """, RiskSupport.params("controlId", current.get("control_id"), "sha256", sha, "id", evidenceId),
          Long.class);
      if (duplicated != null && duplicated > 0) {
        throw ApiException.duplicate("该控制项已存在相同 sha256 的证据：" + sha);
      }
      updates.put("sha256", sha);
    }
    if (patch.containsKey("retentionUntil")) {
      updates.put("retention_until", RiskSupport.toDate(patch.get("retentionUntil")));
    }
    if (updates.isEmpty()) return evidence(orgId, evidenceId);

    List<String> sets = new ArrayList<>();
    updates.forEach((column, value) -> sets.add(column + " = :" + column));
    sets.add("updated_at = now()");
    sets.add("version = version + 1");
    Map<String, Object> params = new HashMap<>(updates);
    params.put("id", evidenceId);
    params.put("orgId", orgId);
    params.put("version", patch.get("version") == null
        ? ((Number) current.get("version")).longValue()
        : RiskSupport.toLong(patch.get("version")));
    int changed = jdbc.update("update compliance_evidence set " + String.join(", ", sets)
        + " where id = :id and organization_id = :orgId and deleted_at is null and locked = false"
        + " and version = :version", params);
    if (changed == 0) throw new ApiException(ErrorCode.CONFLICT, "证据已锁定或已被其他操作修改");
    audit.log(orgId, user, "risk", "evidence.update", "compliance_evidence", evidenceId, "success");
    return evidence(orgId, evidenceId);
  }

  /**
   * 删除未锁定的证据；已锁定证据返回 409。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param evidenceId 证据 ID
   */
  @Transactional
  public void deleteEvidence(CurrentUser user, UUID orgId, UUID evidenceId) {
    user.require(orgId, Perm.RISK_MANAGE);
    Map<String, Object> current = evidenceRow(orgId, evidenceId);
    assertUnlocked(current);
    jdbc.update("""
        update compliance_evidence set deleted_at = now(), updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null and locked = false
        """, RiskSupport.params("id", evidenceId, "orgId", orgId));
    audit.log(orgId, user, "risk", "evidence.delete", "compliance_evidence", evidenceId, "success");
  }

  private void assertUnlocked(Map<String, Object> evidence) {
    if (Boolean.TRUE.equals(evidence.get("locked"))) {
      throw new ApiException(ErrorCode.CONFLICT, "证据已锁定，不允许修改或删除");
    }
  }

  private Map<String, Object> controlRow(UUID orgId, UUID controlId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select c.id, c.risk_id, c.code, c.title, c.objective, c.frequency, c.owner_id, c.reviewer_id,
               c.evidence_type, to_char(c.effective_from, 'YYYY-MM-DD') as effective_from,
               to_char(c.effective_to, 'YYYY-MM-DD') as effective_to, c.status, c.version
          from risk_control c
         where c.id = :id and c.organization_id = :orgId and c.deleted_at is null
        """, RiskSupport.params("id", controlId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("控制项不存在");
    return rows.get(0);
  }

  private Map<String, Object> evidenceRow(UUID orgId, UUID evidenceId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select e.id, e.control_id, e.title, e.sha256, e.locked, e.version
          from compliance_evidence e
         where e.id = :id and e.organization_id = :orgId and e.deleted_at is null
        """, RiskSupport.params("id", evidenceId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("证据不存在");
    return rows.get(0);
  }

  /**
   * 控制项视图。
   *
   * @param orgId 组织
   * @param controlId 控制项 ID
   * @return 控制项视图
   */
  public Map<String, Object> control(UUID orgId, UUID controlId) {
    controlRow(orgId, controlId);
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select c.id, c.risk_id as "riskId", c.code, c.title, c.objective, c.frequency,
               c.owner_id as "ownerId", uo.nickname as "ownerName", c.reviewer_id as "reviewerId",
               ur.nickname as "reviewerName", c.evidence_type as "evidenceType",
               to_char(c.effective_from, 'YYYY-MM-DD') as "effectiveFrom",
               to_char(c.effective_to, 'YYYY-MM-DD') as "effectiveTo", c.status, c.version,
               c.created_at as "createdAt", c.updated_at as "updatedAt",
               (select count(*) from compliance_evidence e
                 where e.control_id = c.id and e.deleted_at is null) as "evidenceCount",
               (select count(*) from compliance_evidence e
                 where e.control_id = c.id and e.deleted_at is null and e.locked) as "lockedEvidenceCount"
          from risk_control c
          left join users uo on uo.id = c.owner_id
          left join users ur on ur.id = c.reviewer_id
         where c.id = :id and c.organization_id = :orgId
        """, RiskSupport.params("id", controlId, "orgId", orgId));
    return rows.get(0);
  }

  /**
   * 证据视图。
   *
   * @param orgId 组织
   * @param evidenceId 证据 ID
   * @return 证据视图
   */
  public Map<String, Object> evidence(UUID orgId, UUID evidenceId) {
    evidenceRow(orgId, evidenceId);
    Map<String, Object> view = new LinkedHashMap<>(jdbc.queryForMap("""
        select e.id, e.control_id as "controlId", e.title, e.source, e.file_ref as "fileRef", e.sha256,
               e.collected_at as "collectedAt", e.collected_by as "collectedBy", uc.nickname as "collectedByName",
               to_char(e.retention_until, 'YYYY-MM-DD') as "retentionUntil", e.locked, e.locked_at as "lockedAt",
               e.locked_by as "lockedBy", ul.nickname as "lockedByName", e.version, e.created_at as "createdAt"
          from compliance_evidence e
          left join users uc on uc.id = e.collected_by
          left join users ul on ul.id = e.locked_by
         where e.id = :id and e.organization_id = :orgId
        """, RiskSupport.params("id", evidenceId, "orgId", orgId)));
    view.put("mutable", !Boolean.TRUE.equals(view.get("locked")));
    return view;
  }

  private static void assertEffectiveRange(LocalDate from, LocalDate to) {
    if (from != null && to != null && to.isBefore(from)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "控制项生效结束日期不能早于开始日期");
    }
  }

  private void assertControlCodeAvailable(UUID orgId, String code, UUID excludeId) {
    Long count = jdbc.queryForObject("""
        select count(*) from risk_control
         where organization_id = :orgId and lower(code) = lower(:code) and deleted_at is null
           and (cast(:excludeId as uuid) is null or id <> cast(:excludeId as uuid))
        """, RiskSupport.params("orgId", orgId, "code", code, "excludeId", excludeId), Long.class);
    if (count != null && count > 0) throw ApiException.duplicate("控制项编码已存在：" + code);
  }

  static Timestamp timestamp(Instant instant) {
    return instant == null ? null : Timestamp.from(instant);
  }
}
