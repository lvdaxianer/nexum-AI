package com.nexum.workos.assetregistry;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.Perm;
import com.nexum.workos.service.AuditService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 资产配置域领域服务：资产台账、配置项与资产关系、软件许可证与证书。
 *
 * <p>关键约束（参见 V22__asset_registry.sql）：
 * 1) 所有读写都带 organization_id 边界，跨组织按 ID 访问等价于不存在（404）；
 * 2) 资产状态由领域状态机校验，非法流转返回 INVALID_STATE_TRANSITION；
 * 3) 资产关系不允许自环与成环，统一返回 CIRCULAR_REFERENCE；
 * 4) 生产环境配置项依赖的资产不允许删除其绑定配置项（回滚为 CONFLICT）；
 * 5) 许可证席位用带条件的原子 update 扣减，超配返回 QUOTA_EXCEEDED。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@Service
public class AssetRegistryService {
  /** 资产类型白名单，与 ck_asset_type 保持一致 */
  private static final Set<String> ASSET_TYPES = Set.of("hardware", "software", "cloud", "domain", "certificate",
      "database", "service_account", "third_party", "contract", "knowledge");
  /** 资产状态白名单，与 ck_asset_status 保持一致 */
  private static final Set<String> ASSET_STATUSES = Set.of("procurement", "registered", "pending_assignment", "in_use",
      "maintenance", "frozen", "transferred", "lost", "retired", "archived");
  private static final Set<String> CONFIDENTIALITIES = Set.of("public", "internal", "confidential", "secret");
  private static final Set<String> CI_TYPES = Set.of("service", "application", "database", "host", "container",
      "network", "certificate");
  private static final Set<String> CI_ENVIRONMENTS = Set.of("production", "staging", "testing", "development");
  private static final Set<String> CI_CRITICALITIES = Set.of("low", "medium", "high", "critical");
  private static final Set<String> RELATION_TYPES = Set.of("depends_on", "deployed_on", "connects_to", "provided_by",
      "belongs_to", "replaces");
  /** 这些关系类型表示“运行期依赖”，删除被依赖方必须被阻塞 */
  private static final List<String> BLOCKING_RELATIONS = List.of("depends_on", "deployed_on");

  /**
   * 资产状态机：procurement → registered → pending_assignment → in_use → maintenance/frozen/transferred/lost/retired，
   * 任意非终态都可归档。archived 为终态，不可再流转。
   */
  private static final Map<String, Set<String>> TRANSITIONS = Map.of(
      "procurement", Set.of("registered", "archived"),
      "registered", Set.of("pending_assignment", "in_use", "archived"),
      "pending_assignment", Set.of("in_use", "registered", "archived"),
      "in_use", Set.of("maintenance", "frozen", "transferred", "lost", "retired", "archived"),
      "maintenance", Set.of("in_use", "frozen", "retired", "archived"),
      "frozen", Set.of("in_use", "maintenance", "retired", "archived"),
      "transferred", Set.of("archived"),
      "lost", Set.of("retired", "archived"),
      "retired", Set.of("archived"),
      "archived", Set.of());

  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;

  public AssetRegistryService(NamedParameterJdbcTemplate jdbc, AuditService audit) {
    this.jdbc = jdbc;
    this.audit = audit;
  }

  public record AssetInput(String code, String name, String type, UUID ownerId, UUID userId, String location,
      String vendor, LocalDate purchasedAt, BigDecimal cost, LocalDate warrantyUntil, Integer depreciationMonths,
      String confidentiality, List<String> tags) {}

  public record CiInput(String ciKey, String name, String ciType, String environment, String criticality, UUID ownerId,
      UUID assetId) {}

  /** 关系目标可用资产 ID 直接指定，也可用配置项 ID（等价于其绑定资产） */
  public record RelationInput(UUID toAssetId, UUID toConfigurationItemId, String relationType, String note) {}

  public record LicenseInput(String name, String vendor, Integer totalSeats, LocalDate renewAt) {}

  public record CertificateInput(String domain, String issuer, String serialNo, LocalDate issuedAt, LocalDate expiresAt,
      Boolean autoRenew) {}

  /* ===== 资产 ===== */

  @Transactional
  public Map<String, Object> createAsset(CurrentUser user, UUID orgId, AssetInput request) {
    user.require(orgId, Perm.ASSET_MANAGE);
    if (request == null || blank(request.code()) || blank(request.name()) || blank(request.type())) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "资产编号、名称与类型为必填项");
    }
    String type = request.type().trim();
    if (!ASSET_TYPES.contains(type)) throw new ApiException(ErrorCode.VALIDATION_FAILED, "不支持的资产类型：" + type);
    String confidentiality = blank(request.confidentiality()) ? "internal" : request.confidentiality().trim();
    if (!CONFIDENTIALITIES.contains(confidentiality)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "不支持的密级：" + confidentiality);
    }
    if (request.cost() != null && request.cost().signum() < 0) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "资产成本不能为负数");
    }
    if (request.depreciationMonths() != null && request.depreciationMonths() < 0) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "折旧月数不能为负数");
    }
    Integer exists = jdbc.queryForObject("""
        select count(*) from asset where organization_id = :orgId and lower(code) = lower(:code) and deleted_at is null
        """, Map.of("orgId", orgId, "code", request.code().trim()), Integer.class);
    if (exists != null && exists > 0) throw ApiException.duplicate("资产编号已存在：" + request.code().trim());
    if (request.ownerId() != null) requireUser(orgId, request.ownerId());
    if (request.userId() != null) requireUser(orgId, request.userId());
    UUID id;
    try {
      id = jdbc.queryForObject("""
          insert into asset (organization_id, code, name, type, owner_id, user_id, location, vendor, purchased_at, cost,
                             warranty_until, depreciation_months, confidentiality, status, tags, created_by)
          values (:orgId, :code, :name, :type, cast(:ownerId as uuid), cast(:userId as uuid), :location, :vendor,
                  cast(:purchasedAt as date), cast(:cost as numeric), cast(:warrantyUntil as date),
                  cast(:depreciationMonths as int), :confidentiality, 'procurement',
                  string_to_array(cast(:tags as text), ','), :createdBy)
          returning id
          """, params("orgId", orgId, "code", request.code().trim(), "name", request.name().trim(), "type", type,
          "ownerId", request.ownerId(), "userId", request.userId(), "location", request.location(),
          "vendor", request.vendor(), "purchasedAt", request.purchasedAt(), "cost", request.cost(),
          "warrantyUntil", request.warrantyUntil(), "depreciationMonths", request.depreciationMonths(),
          "confidentiality", confidentiality, "tags", joinTags(request.tags()), "createdBy", user.id()), UUID.class);
    } catch (DuplicateKeyException e) {
      throw ApiException.duplicate("资产编号已存在：" + request.code().trim());
    }
    audit.log(orgId, user, "asset", "asset.create", "asset", id, "success");
    return asset(orgId, id);
  }

  public PageResult<Map<String, Object>> listAssets(CurrentUser user, UUID orgId, String type, String status,
      UUID ownerId, int page, int size) {
    user.require(orgId, Perm.ASSET_VIEW);
    if (!blank(type) && !ASSET_TYPES.contains(type)) throw new ApiException(ErrorCode.VALIDATION_FAILED, "不支持的资产类型：" + type);
    if (!blank(status) && !ASSET_STATUSES.contains(status)) throw new ApiException(ErrorCode.VALIDATION_FAILED, "不支持的资产状态：" + status);
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), 100);
    Map<String, Object> where = params("orgId", orgId, "type", trimToNull(type), "status", trimToNull(status),
        "ownerId", ownerId, "limit", safeSize, "offset", safePage * safeSize);
    String filter = """
         where organization_id = :orgId and deleted_at is null
           and (cast(:type as text) is null or type = cast(:type as text))
           and (cast(:status as text) is null or status = cast(:status as text))
           and (cast(:ownerId as uuid) is null or owner_id = cast(:ownerId as uuid))
        """;
    Long total = jdbc.queryForObject("select count(*) from asset" + filter, where, Long.class);
    List<Map<String, Object>> items = jdbc.queryForList(ASSET_COLUMNS + filter + """
         order by created_at desc, code limit :limit offset :offset
        """, where);
    return PageResult.of(items, total == null ? 0 : total, safePage, safeSize);
  }

  public Map<String, Object> assetDetail(CurrentUser user, UUID orgId, UUID id) {
    user.require(orgId, Perm.ASSET_VIEW);
    return asset(orgId, id);
  }

  @Transactional
  public Map<String, Object> updateAsset(CurrentUser user, UUID orgId, UUID id, Map<String, Object> patch) {
    user.require(orgId, Perm.ASSET_MANAGE);
    asset(orgId, id);
    Map<String, Object> fields = new HashMap<>();
    copyString(patch, fields, "name", "name");
    copyString(patch, fields, "location", "location");
    copyString(patch, fields, "vendor", "vendor");
    copyString(patch, fields, "confidentiality", "confidentiality");
    copyDate(patch, fields, "purchasedAt", "purchased_at");
    copyDate(patch, fields, "warrantyUntil", "warranty_until");
    copyInt(patch, fields, "depreciationMonths", "depreciation_months");
    if (patch.containsKey("ownerId")) fields.put("owner_id", uuidOrNull(patch.get("ownerId")));
    if (patch.containsKey("userId")) fields.put("user_id", uuidOrNull(patch.get("userId")));
    if (patch.containsKey("cost")) fields.put("cost", decimalOrNull(patch.get("cost")));
    if (fields.containsKey("confidentiality") && !CONFIDENTIALITIES.contains(String.valueOf(fields.get("confidentiality")))) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "不支持的密级：" + fields.get("confidentiality"));
    }
    if (fields.containsKey("name") && blank(String.valueOf(fields.get("name")))) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "资产名称不能为空");
    }
    if (fields.isEmpty()) return asset(orgId, id);
    StringBuilder sql = new StringBuilder("update asset set updated_at = now(), version = version + 1");
    Map<String, Object> params = params("id", id, "orgId", orgId);
    fields.forEach((column, value) -> {
      sql.append(", ").append(column).append(" = :").append(column);
      params.put(column, value);
    });
    sql.append(" where id = :id and organization_id = :orgId and deleted_at is null");
    jdbc.update(sql.toString(), params);
    audit.log(orgId, user, "asset", "asset.update", "asset", id, "success");
    return asset(orgId, id);
  }

  @Transactional
  public Map<String, Object> updateAssetStatus(CurrentUser user, UUID orgId, UUID id, String status, String note) {
    user.require(orgId, Perm.ASSET_MANAGE);
    Map<String, Object> current = asset(orgId, id);
    String from = String.valueOf(current.get("status"));
    if (blank(status)) throw new ApiException(ErrorCode.VALIDATION_FAILED, "目标状态不能为空");
    String target = status.trim();
    if (!ASSET_STATUSES.contains(target)) throw new ApiException(ErrorCode.VALIDATION_FAILED, "不支持的资产状态：" + target);
    if (from.equals(target)) throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "资产已处于 " + target + " 状态");
    if (!TRANSITIONS.getOrDefault(from, Set.of()).contains(target)) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "不允许从 " + from + " 流转到 " + target);
    }
    jdbc.update("""
        update asset set status = :status, updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("status", target, "id", id, "orgId", orgId));
    audit.log(orgId, user, "asset", "asset.status", "asset", id, "success");
    // note 仅用于审计语义（当前版本未单独落库状态变更明细）
    if (!blank(note)) audit.log(orgId, user, "asset", "asset.status.note", "asset", id, note);
    return asset(orgId, id);
  }

  public Map<String, Object> statistics(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.ASSET_VIEW);
    Map<String, Object> result = new LinkedHashMap<>();
    Map<String, Object> totals = jdbc.queryForMap("""
        select count(*)::int as "total",
               count(*) filter (where status = 'in_use')::int as "inUse",
               count(*) filter (where status in ('in_use', 'maintenance'))::int as "active",
               count(*) filter (where status = 'retired')::int as "retired",
               count(*) filter (where warranty_until is not null and warranty_until < current_date)::int as "warrantyExpired"
          from asset where organization_id = :orgId and deleted_at is null
        """, Map.of("orgId", orgId));
    result.putAll(totals);
    result.put("byType", jdbc.queryForList("""
        select type, count(*)::int as "count" from asset
         where organization_id = :orgId and deleted_at is null group by type order by count desc
        """, Map.of("orgId", orgId)));
    result.put("byStatus", jdbc.queryForList("""
        select status, count(*)::int as "count" from asset
         where organization_id = :orgId and deleted_at is null group by status order by count desc
        """, Map.of("orgId", orgId)));
    result.put("licenseSeats", jdbc.queryForMap("""
        select coalesce(sum(total_seats), 0)::int as "totalSeats",
               coalesce(sum(used_seats), 0)::int as "usedSeats"
          from license where organization_id = :orgId and deleted_at is null and status = 'active'
        """, Map.of("orgId", orgId)));
    result.put("certificatesExpiring", jdbc.queryForMap("""
        select count(*) filter (where expires_at <= current_date + 30)::int as "in30Days",
               count(*) filter (where expires_at <= current_date + 14)::int as "in14Days",
               count(*) filter (where expires_at <= current_date + 7)::int as "in7Days"
          from certificate
         where organization_id = :orgId and deleted_at is null and status = 'active'
        """, Map.of("orgId", orgId)));
    return result;
  }

  /* ===== 配置项 ===== */

  @Transactional
  public Map<String, Object> createConfigurationItem(CurrentUser user, UUID orgId, CiInput request) {
    user.require(orgId, Perm.ASSET_MANAGE);
    if (request == null || blank(request.ciKey()) || blank(request.name()) || blank(request.ciType())) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "配置项标识、名称与类型为必填项");
    }
    String ciType = request.ciType().trim();
    if (!CI_TYPES.contains(ciType)) throw new ApiException(ErrorCode.VALIDATION_FAILED, "不支持的配置项类型：" + ciType);
    String environment = blank(request.environment()) ? "production" : request.environment().trim();
    if (!CI_ENVIRONMENTS.contains(environment)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "不支持的配置项环境：" + environment);
    }
    String criticality = blank(request.criticality()) ? "medium" : request.criticality().trim();
    if (!CI_CRITICALITIES.contains(criticality)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "不支持的重要性等级：" + criticality);
    }
    Integer exists = jdbc.queryForObject("""
        select count(*) from configuration_item
         where organization_id = :orgId and lower(ci_key) = lower(:key) and deleted_at is null
        """, Map.of("orgId", orgId, "key", request.ciKey().trim()), Integer.class);
    if (exists != null && exists > 0) throw ApiException.duplicate("配置项标识已存在：" + request.ciKey().trim());
    if (request.assetId() != null) asset(orgId, request.assetId());
    if (request.ownerId() != null) requireUser(orgId, request.ownerId());
    UUID id;
    try {
      id = jdbc.queryForObject("""
          insert into configuration_item (organization_id, ci_key, name, ci_type, environment, criticality, owner_id,
                                          status, asset_id, created_by)
          values (:orgId, :key, :name, :ciType, :environment, :criticality, cast(:ownerId as uuid), 'active',
                  cast(:assetId as uuid), :createdBy)
          returning id
          """, params("orgId", orgId, "key", request.ciKey().trim(), "name", request.name().trim(), "ciType", ciType,
          "environment", environment, "criticality", criticality, "ownerId", request.ownerId(),
          "assetId", request.assetId(), "createdBy", user.id()), UUID.class);
    } catch (DuplicateKeyException e) {
      throw ApiException.duplicate("配置项标识已存在：" + request.ciKey().trim());
    }
    audit.log(orgId, user, "asset", "configuration_item.create", "configuration_item", id, "success");
    return configurationItem(orgId, id);
  }

  public PageResult<Map<String, Object>> listConfigurationItems(CurrentUser user, UUID orgId, String ciType,
      String environment, String status, int page, int size) {
    user.require(orgId, Perm.ASSET_VIEW);
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), 100);
    Map<String, Object> where = params("orgId", orgId, "ciType", trimToNull(ciType),
        "environment", trimToNull(environment), "status", trimToNull(status),
        "limit", safeSize, "offset", safePage * safeSize);
    String filter = """
         where organization_id = :orgId and deleted_at is null
           and (cast(:ciType as text) is null or ci_type = cast(:ciType as text))
           and (cast(:environment as text) is null or environment = cast(:environment as text))
           and (cast(:status as text) is null or status = cast(:status as text))
        """;
    Long total = jdbc.queryForObject("select count(*) from configuration_item" + filter, where, Long.class);
    List<Map<String, Object>> items = jdbc.queryForList(CI_COLUMNS + filter + """
         order by created_at desc, ci_key limit :limit offset :offset
        """, where);
    return PageResult.of(items, total == null ? 0 : total, safePage, safeSize);
  }

  /* ===== 资产关系 ===== */

  @Transactional
  public Map<String, Object> createRelation(CurrentUser user, UUID orgId, UUID ciId, RelationInput request) {
    user.require(orgId, Perm.ASSET_MANAGE);
    Map<String, Object> ci = configurationItem(orgId, ciId);
    UUID fromAssetId = (UUID) ci.get("assetId");
    if (fromAssetId == null) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "配置项未绑定资产，无法建立资产关系");
    }
    if (request == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, "关系参数缺失");
    String relationType = blank(request.relationType()) ? "depends_on" : request.relationType().trim();
    if (!RELATION_TYPES.contains(relationType)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "不支持的关系类型：" + relationType);
    }
    UUID toAssetId = request.toAssetId();
    if (request.toConfigurationItemId() != null) {
      Map<String, Object> target = configurationItem(orgId, request.toConfigurationItemId());
      toAssetId = (UUID) target.get("assetId");
      if (toAssetId == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, "目标配置项未绑定资产，无法建立关系");
    }
    if (toAssetId == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, "关系目标资产不能为空");
    asset(orgId, toAssetId);
    // 自环与成环都在领域层先行拦截：数据库 check 约束会报 500，必须在此返回 CIRCULAR_REFERENCE
    if (fromAssetId.equals(toAssetId)) throw new ApiException(ErrorCode.CIRCULAR_REFERENCE, "资产关系不允许自环");
    if (reaches(orgId, toAssetId, fromAssetId)) {
      throw new ApiException(ErrorCode.CIRCULAR_REFERENCE, "资产关系不允许成环");
    }
    Integer exists = jdbc.queryForObject("""
        select count(*) from asset_relation
         where organization_id = :orgId and from_asset_id = :fromId and to_asset_id = :toId
           and relation_type = :relationType and deleted_at is null
        """, params("orgId", orgId, "fromId", fromAssetId, "toId", toAssetId, "relationType", relationType),
        Integer.class);
    if (exists != null && exists > 0) throw ApiException.duplicate("相同的资产关系已存在");
    UUID id;
    try {
      id = jdbc.queryForObject("""
          insert into asset_relation (organization_id, from_asset_id, to_asset_id, relation_type, note, created_by)
          values (:orgId, :fromId, :toId, :relationType, :note, :createdBy)
          returning id
          """, params("orgId", orgId, "fromId", fromAssetId, "toId", toAssetId, "relationType", relationType,
          "note", request.note(), "createdBy", user.id()), UUID.class);
    } catch (DuplicateKeyException e) {
      throw ApiException.duplicate("相同的资产关系已存在");
    }
    audit.log(orgId, user, "asset", "asset_relation.create", "asset_relation", id, "success");
    return relation(orgId, id);
  }

  public List<Map<String, Object>> listRelations(CurrentUser user, UUID orgId, UUID ciId) {
    user.require(orgId, Perm.ASSET_VIEW);
    Map<String, Object> ci = configurationItem(orgId, ciId);
    UUID assetId = (UUID) ci.get("assetId");
    if (assetId == null) return List.of();
    return jdbc.queryForList("""
        select r.id, r.relation_type as "relationType", r.note,
               r.from_asset_id as "fromAssetId", r.to_asset_id as "toAssetId",
               fa.code as "fromAssetCode", fa.name as "fromAssetName",
               ta.code as "toAssetCode", ta.name as "toAssetName",
               r.created_at as "createdAt"
          from asset_relation r
          join asset fa on fa.id = r.from_asset_id
          join asset ta on ta.id = r.to_asset_id
         where r.organization_id = :orgId and r.deleted_at is null
           and (r.from_asset_id = :assetId or r.to_asset_id = :assetId)
         order by r.created_at
        """, params("orgId", orgId, "assetId", assetId));
  }

  /**
   * 删除配置项（软删除）。生产环境配置项依赖的资产不允许删除其绑定配置项，
   * 需要先解除依赖关系，避免运行期拓扑被直接抽空。
   */
  @Transactional
  public void deleteConfigurationItem(CurrentUser user, UUID orgId, UUID ciId) {
    user.require(orgId, Perm.ASSET_MANAGE);
    Map<String, Object> ci = configurationItem(orgId, ciId);
    UUID assetId = (UUID) ci.get("assetId");
    if (assetId != null) {
      List<Map<String, Object>> blockers = jdbc.queryForList("""
          select distinct ci.ci_key as "ciKey", ci.name
            from asset_relation r
            join configuration_item ci on ci.asset_id = r.from_asset_id and ci.organization_id = r.organization_id
           where r.organization_id = :orgId and r.deleted_at is null
             and r.to_asset_id = :assetId
             and r.relation_type in (:types)
             and ci.deleted_at is null and ci.id <> :ciId
             and ci.environment = 'production' and ci.status <> 'retired'
          """, params("orgId", orgId, "assetId", assetId, "ciId", ciId, "types", BLOCKING_RELATIONS));
      if (!blockers.isEmpty()) {
        Map<String, String> details = new LinkedHashMap<>();
        details.put("dependentCount", String.valueOf(blockers.size()));
        details.put("dependentKey", String.valueOf(blockers.get(0).get("ciKey")));
        throw new ApiException(ErrorCode.CONFLICT,
            "存在生产环境配置项依赖该资产，无法删除配置项：" + blockers.get(0).get("ciKey"), details);
      }
    }
    jdbc.update("""
        update configuration_item set deleted_at = now(), updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("id", ciId, "orgId", orgId));
    audit.log(orgId, user, "asset", "configuration_item.delete", "configuration_item", ciId, "success");
  }

  /* ===== 许可证 ===== */

  @Transactional
  public Map<String, Object> createLicense(CurrentUser user, UUID orgId, LicenseInput request) {
    user.require(orgId, Perm.ASSET_MANAGE);
    if (request == null || blank(request.name())) throw new ApiException(ErrorCode.VALIDATION_FAILED, "许可证名称为必填项");
    int totalSeats = request.totalSeats() == null ? 0 : request.totalSeats();
    if (totalSeats < 0) throw new ApiException(ErrorCode.VALIDATION_FAILED, "许可证席位总数不能为负数");
    UUID id = jdbc.queryForObject("""
        insert into license (organization_id, name, vendor, total_seats, used_seats, renew_at, created_by)
        values (:orgId, :name, :vendor, :totalSeats, 0, cast(:renewAt as date), :createdBy)
        returning id
        """, params("orgId", orgId, "name", request.name().trim(), "vendor", request.vendor(),
        "totalSeats", totalSeats, "renewAt", request.renewAt(), "createdBy", user.id()), UUID.class);
    audit.log(orgId, user, "asset", "license.create", "license", id, "success");
    return license(orgId, id);
  }

  public List<Map<String, Object>> listLicenses(CurrentUser user, UUID orgId, String status) {
    user.require(orgId, Perm.ASSET_VIEW);
    return jdbc.queryForList(LICENSE_COLUMNS + """
         where organization_id = :orgId and deleted_at is null
           and (cast(:status as text) is null or status = cast(:status as text))
         order by renew_at nulls last, name
        """, params("orgId", orgId, "status", trimToNull(status)));
  }

  /** 分配席位：用带条件的原子 update 扣减，避免并发超卖；超配返回 QUOTA_EXCEEDED。 */
  @Transactional
  public Map<String, Object> assignLicense(CurrentUser user, UUID orgId, UUID licenseId, UUID userId) {
    user.require(orgId, Perm.ASSET_MANAGE);
    if (userId == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, "被分配用户不能为空");
    Map<String, Object> target = license(orgId, licenseId);
    if (!"active".equals(target.get("status"))) {
      throw new ApiException(ErrorCode.CONFLICT, "许可证当前状态不可分配：" + target.get("status"));
    }
    requireUser(orgId, userId);
    Integer active = jdbc.queryForObject("""
        select count(*) from license_assignment
         where organization_id = :orgId and license_id = :licenseId and user_id = :userId and revoked_at is null
        """, params("orgId", orgId, "licenseId", licenseId, "userId", userId), Integer.class);
    if (active != null && active > 0) throw ApiException.duplicate("该用户已分配此许可证席位");
    int updated = jdbc.update("""
        update license set used_seats = used_seats + 1, updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null and used_seats < total_seats
        """, params("id", licenseId, "orgId", orgId));
    if (updated == 0) throw new ApiException(ErrorCode.QUOTA_EXCEEDED, "许可证席位已用尽，无法再分配");
    jdbc.update("""
        insert into license_assignment (organization_id, license_id, user_id, assigned_by)
        values (:orgId, :licenseId, :userId, :assignedBy)
        """, params("orgId", orgId, "licenseId", licenseId, "userId", userId, "assignedBy", user.id()));
    audit.log(orgId, user, "asset", "license.assign", "license", licenseId, "success");
    Map<String, Object> result = new LinkedHashMap<>(license(orgId, licenseId));
    result.put("userId", userId);
    return result;
  }

  /* ===== 证书 ===== */

  @Transactional
  public Map<String, Object> createCertificate(CurrentUser user, UUID orgId, CertificateInput request) {
    user.require(orgId, Perm.ASSET_MANAGE);
    if (request == null || blank(request.domain()) || blank(request.serialNo()) || request.expiresAt() == null) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "域名、序列号与到期日为必填项");
    }
    if (request.issuedAt() != null && request.expiresAt().isBefore(request.issuedAt())) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "证书到期日不能早于签发日");
    }
    Integer exists = jdbc.queryForObject("""
        select count(*) from certificate
         where organization_id = :orgId and serial_no = :serialNo and deleted_at is null
        """, params("orgId", orgId, "serialNo", request.serialNo().trim()), Integer.class);
    if (exists != null && exists > 0) throw ApiException.duplicate("证书序列号已存在：" + request.serialNo().trim());
    UUID id;
    try {
      id = jdbc.queryForObject("""
          insert into certificate (organization_id, domain, issuer, serial_no, issued_at, expires_at, auto_renew,
                                   status, created_by)
          values (:orgId, :domain, :issuer, :serialNo, cast(:issuedAt as date), cast(:expiresAt as date),
                  :autoRenew, 'active', :createdBy)
          returning id
          """, params("orgId", orgId, "domain", request.domain().trim(), "issuer", request.issuer(),
          "serialNo", request.serialNo().trim(), "issuedAt", request.issuedAt(), "expiresAt", request.expiresAt(),
          "autoRenew", request.autoRenew() != null && request.autoRenew(), "createdBy", user.id()), UUID.class);
    } catch (DuplicateKeyException e) {
      throw ApiException.duplicate("证书序列号已存在：" + request.serialNo().trim());
    }
    audit.log(orgId, user, "asset", "certificate.create", "certificate", id, "success");
    return certificate(orgId, id);
  }

  public List<Map<String, Object>> listCertificates(CurrentUser user, UUID orgId, Integer expiringInDays,
      String status) {
    user.require(orgId, Perm.ASSET_VIEW);
    if (expiringInDays != null && expiringInDays < 0) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "到期天数不能为负数");
    }
    return jdbc.queryForList(CERTIFICATE_COLUMNS + """
         where organization_id = :orgId and deleted_at is null
           and (cast(:status as text) is null or status = cast(:status as text))
           and (cast(:days as int) is null or expires_at <= current_date + cast(:days as int))
         order by expires_at
        """, params("orgId", orgId, "status", trimToNull(status), "days", expiringInDays));
  }

  /* ===== 内部查询与校验 ===== */

  private static final String ASSET_COLUMNS = """
      select id, code, name, type, owner_id as "ownerId", user_id as "userId", location, vendor,
             purchased_at as "purchasedAt", cost, warranty_until as "warrantyUntil",
             depreciation_months as "depreciationMonths", confidentiality, status,
             array_to_string(coalesce(tags, '{}'), ',') as tags,
             created_at as "createdAt", updated_at as "updatedAt", version
        from asset
      """;

  private static final String CI_COLUMNS = """
      select id, ci_key as "ciKey", name, ci_type as "ciType", environment, criticality,
             owner_id as "ownerId", status, asset_id as "assetId",
             created_at as "createdAt", updated_at as "updatedAt", version
        from configuration_item
      """;

  private static final String LICENSE_COLUMNS = """
      select id, name, vendor, total_seats as "totalSeats", used_seats as "usedSeats",
             renew_at as "renewAt", status, created_at as "createdAt", version
        from license
      """;

  private static final String CERTIFICATE_COLUMNS = """
      select id, domain, issuer, serial_no as "serialNo", issued_at as "issuedAt", expires_at as "expiresAt",
             auto_renew as "autoRenew", status, created_at as "createdAt", version
        from certificate
      """;

  private Map<String, Object> asset(UUID orgId, UUID id) {
    List<Map<String, Object>> rows = jdbc.queryForList(ASSET_COLUMNS + """
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("id", id, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("资产不存在");
    return rows.get(0);
  }

  private Map<String, Object> configurationItem(UUID orgId, UUID id) {
    List<Map<String, Object>> rows = jdbc.queryForList(CI_COLUMNS + """
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("id", id, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("配置项不存在");
    return rows.get(0);
  }

  private Map<String, Object> license(UUID orgId, UUID id) {
    List<Map<String, Object>> rows = jdbc.queryForList(LICENSE_COLUMNS + """
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("id", id, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("许可证不存在");
    return rows.get(0);
  }

  private Map<String, Object> certificate(UUID orgId, UUID id) {
    List<Map<String, Object>> rows = jdbc.queryForList(CERTIFICATE_COLUMNS + """
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("id", id, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("证书不存在");
    return rows.get(0);
  }

  private Map<String, Object> relation(UUID orgId, UUID id) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select r.id, r.relation_type as "relationType", r.note,
               r.from_asset_id as "fromAssetId", r.to_asset_id as "toAssetId",
               r.created_at as "createdAt"
          from asset_relation r
         where r.id = :id and r.organization_id = :orgId and r.deleted_at is null
        """, params("id", id, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("资产关系不存在");
    return rows.get(0);
  }

  /** 判断 from 沿关系边能否到达 to；能到达说明新增 to → from 会成环。 */
  private boolean reaches(UUID orgId, UUID from, UUID to) {
    Integer count = jdbc.queryForObject("""
        with recursive reach(id) as (
          select cast(:fromId as uuid)
          union
          select r.to_asset_id from asset_relation r join reach on r.from_asset_id = reach.id
           where r.organization_id = :orgId and r.deleted_at is null
        )
        select count(*) from reach where id = cast(:toId as uuid)
        """, params("fromId", from, "toId", to, "orgId", orgId), Integer.class);
    return count != null && count > 0;
  }

  private void requireUser(UUID orgId, UUID userId) {
    Integer count = jdbc.queryForObject("""
        select count(*) from organization_members
         where organization_id = :orgId and user_id = :userId and deleted_at is null
        """, params("orgId", orgId, "userId", userId), Integer.class);
    if (count == null || count == 0) throw new ApiException(ErrorCode.VALIDATION_FAILED, "用户不是该组织成员");
  }

  private static String joinTags(List<String> tags) {
    if (tags == null || tags.isEmpty()) return null;
    return tags.stream().filter(t -> t != null && !t.isBlank()).map(String::trim)
        .filter(t -> !t.contains(",")).reduce((a, b) -> a + "," + b).orElse(null);
  }

  private static void copyString(Map<String, Object> patch, Map<String, Object> fields, String key, String column) {
    if (!patch.containsKey(key)) return;
    Object value = patch.get(key);
    fields.put(column, value == null ? null : String.valueOf(value));
  }

  private static void copyDate(Map<String, Object> patch, Map<String, Object> fields, String key, String column) {
    if (!patch.containsKey(key)) return;
    Object value = patch.get(key);
    if (value == null || String.valueOf(value).isBlank()) {
      fields.put(column, null);
      return;
    }
    try {
      fields.put(column, LocalDate.parse(String.valueOf(value)));
    } catch (java.time.format.DateTimeParseException e) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "日期格式错误：" + key + " 需为 yyyy-MM-dd");
    }
  }

  private static void copyInt(Map<String, Object> patch, Map<String, Object> fields, String key, String column) {
    if (!patch.containsKey(key)) return;
    Object value = patch.get(key);
    if (value == null || String.valueOf(value).isBlank()) {
      fields.put(column, null);
      return;
    }
    try {
      fields.put(column, Integer.valueOf(String.valueOf(value)));
    } catch (NumberFormatException e) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "数值格式错误：" + key);
    }
  }

  private static UUID uuidOrNull(Object value) {
    if (value == null || String.valueOf(value).isBlank()) return null;
    try {
      return UUID.fromString(String.valueOf(value));
    } catch (IllegalArgumentException e) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "UUID 格式错误：" + value);
    }
  }

  private static BigDecimal decimalOrNull(Object value) {
    if (value == null || String.valueOf(value).isBlank()) return null;
    try {
      BigDecimal decimal = new BigDecimal(String.valueOf(value));
      if (decimal.signum() < 0) throw new ApiException(ErrorCode.VALIDATION_FAILED, "金额不能为负数");
      return decimal;
    } catch (NumberFormatException e) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "金额格式错误：" + value);
    }
  }

  private static boolean blank(String value) {
    return value == null || value.isBlank();
  }

  private static String trimToNull(String value) {
    return blank(value) ? null : value.trim();
  }

  private static Map<String, Object> params(Object... pairs) {
    Map<String, Object> map = new HashMap<>();
    for (int i = 0; i < pairs.length; i += 2) map.put(String.valueOf(pairs[i]), pairs[i + 1]);
    return map;
  }
}
