package com.nexum.workos.riskcompliance;

import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.security.Perm;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * 合规统计：风险分布、逾期风险、控制项覆盖率、证据锁定情况与待决复核项。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@Service
public class ComplianceStatisticsService {
  private static final List<String> LEVELS = List.of("critical", "high", "medium", "low");
  private static final List<String> RISK_STATUSES = List.of("identified", "assessing", "treating", "accepted",
      "transferred", "mitigated", "expired", "closed");

  private final NamedParameterJdbcTemplate jdbc;

  public ComplianceStatisticsService(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /**
   * 汇总组织合规指标。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @return 统计结果
   */
  public Map<String, Object> statistics(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.RISK_VIEW);
    Map<String, Object> params = RiskSupport.params("orgId", orgId);

    long total = count("""
        select count(*) from risk where organization_id = :orgId and deleted_at is null
        """, params);
    Map<String, Object> byLevel = zeroFilled(LEVELS);
    jdbc.queryForList("""
        select inherent_level as "key", count(*) as "value" from risk
         where organization_id = :orgId and deleted_at is null group by inherent_level
        """, params).forEach(row -> byLevel.put(String.valueOf(row.get("key")),
        ((Number) row.get("value")).longValue()));
    Map<String, Object> byStatus = zeroFilled(RISK_STATUSES);
    jdbc.queryForList("""
        select status as "key", count(*) as "value" from risk
         where organization_id = :orgId and deleted_at is null group by status
        """, params).forEach(row -> byStatus.put(String.valueOf(row.get("key")),
        ((Number) row.get("value")).longValue()));

    long overdue = count("""
        select count(*) from risk
         where organization_id = :orgId and deleted_at is null and due_date is not null
           and due_date < current_date and status not in ('closed', 'expired')
        """, params);
    long controls = count("""
        select count(*) from risk_control where organization_id = :orgId and deleted_at is null
        """, params);
    long activeControls = count("""
        select count(*) from risk_control
         where organization_id = :orgId and deleted_at is null and status = 'active'
        """, params);
    long retiredControls = count("""
        select count(*) from risk_control
         where organization_id = :orgId and deleted_at is null and status = 'retired'
        """, params);
    long coveredRisks = count("""
        select count(distinct c.risk_id) from risk_control c
          join risk r on r.id = c.risk_id and r.deleted_at is null
         where c.organization_id = :orgId and c.deleted_at is null and c.status <> 'retired'
        """, params);
    long evidence = count("""
        select count(*) from compliance_evidence where organization_id = :orgId and deleted_at is null
        """, params);
    long lockedEvidence = count("""
        select count(*) from compliance_evidence
         where organization_id = :orgId and deleted_at is null and locked
        """, params);
    long reviews = count("""
        select count(*) from access_review where organization_id = :orgId and deleted_at is null
        """, params);
    long completedReviews = count("""
        select count(*) from access_review
         where organization_id = :orgId and deleted_at is null and status = 'completed'
        """, params);
    Map<String, Object> decisions = zeroFilled(List.of("pending", "keep", "revoke"));
    jdbc.queryForList("""
        select i.decision as "key", count(*) as "value" from access_review_item i
          join access_review r on r.id = i.review_id and r.deleted_at is null
         where i.organization_id = :orgId and i.deleted_at is null
         group by i.decision
        """, params).forEach(row -> decisions.put(String.valueOf(row.get("key")),
        ((Number) row.get("value")).longValue()));

    Map<String, Object> risks = new LinkedHashMap<>();
    risks.put("total", total);
    risks.put("overdue", overdue);
    risks.put("byLevel", byLevel);
    risks.put("byStatus", byStatus);

    Map<String, Object> controlStats = new LinkedHashMap<>();
    controlStats.put("total", controls);
    controlStats.put("active", activeControls);
    controlStats.put("retired", retiredControls);
    controlStats.put("coveredRisks", coveredRisks);
    controlStats.put("coverageRate", total == 0 ? 0d
        : Math.round((double) coveredRisks / (double) total * 10000d) / 10000d);

    Map<String, Object> evidenceStats = new LinkedHashMap<>();
    evidenceStats.put("total", evidence);
    evidenceStats.put("locked", lockedEvidence);
    evidenceStats.put("unlocked", Math.max(evidence - lockedEvidence, 0));

    Map<String, Object> reviewStats = new LinkedHashMap<>();
    reviewStats.put("total", reviews);
    reviewStats.put("completed", completedReviews);
    reviewStats.put("pendingItems", decisions.get("pending"));
    reviewStats.put("keepItems", decisions.get("keep"));
    reviewStats.put("revokeItems", decisions.get("revoke"));

    Map<String, Object> result = new LinkedHashMap<>();
    result.put("organizationId", orgId);
    result.put("risks", risks);
    result.put("controls", controlStats);
    result.put("evidence", evidenceStats);
    result.put("accessReviews", reviewStats);
    return result;
  }

  private long count(String sql, Map<String, Object> params) {
    Long value = jdbc.queryForObject(sql, params, Long.class);
    return value == null ? 0L : value;
  }

  private static Map<String, Object> zeroFilled(List<String> keys) {
    Map<String, Object> map = new LinkedHashMap<>();
    keys.forEach(key -> map.put(key, 0L));
    return map;
  }
}
