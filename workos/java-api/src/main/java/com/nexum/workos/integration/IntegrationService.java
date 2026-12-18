package com.nexum.workos.integration;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.Perm;
import com.nexum.workos.service.AuditService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 集成平台领域服务：OAuth 应用、API Key、Webhook 订阅与投递、死信重放。
 *
 * <p>安全约束：</p>
 * <ul>
 *   <li>client_secret、api key、webhook secret 的明文只在创建/轮换响应中出现一次，库内只保存 SHA-256 哈希与前缀；</li>
 *   <li>所有查询强制 organization_id 边界，跨组织按 ID 访问统一抛 NOT_FOUND；</li>
 *   <li>读操作需要 {@link Perm#ORG_VIEW}，写操作需要 {@link Perm#ORG_MANAGE_SETTINGS}；</li>
 *   <li>死信重放与投递重试都在事务内对目标行加行锁，保证并发下不重复投递。</li>
 * </ul>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@Service
public class IntegrationService {
  /** Webhook 投递状态，与 V23 的 ck_webhook_delivery_status 保持一致。 */
  private static final Set<String> DELIVERY_STATUSES =
      Set.of("pending", "sending", "success", "retrying", "failed", "dead");

  /** 只有失败或已进死信的投递允许人工重试。 */
  private static final Set<String> RETRYABLE_STATUSES = Set.of("failed", "dead");

  private static final Set<String> SUBSCRIPTION_STATUSES = Set.of("active", "paused", "disabled");

  private static final SecureRandom RANDOM = new SecureRandom();

  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;

  public IntegrationService(NamedParameterJdbcTemplate jdbc, AuditService audit) {
    this.jdbc = jdbc;
    this.audit = audit;
  }

  /* ==================== OAuth 应用 ==================== */

  /**
   * 创建 OAuth 应用，clientSecret 明文只在本方法返回中出现一次。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param name 应用名称
   * @param scopesCsv 逗号分隔的权限范围
   * @param redirectUrisCsv 逗号分隔的回调地址
   * @return 应用详情，含仅此一次的 clientSecret
   */
  @Transactional
  public Map<String, Object> createApplication(CurrentUser user, UUID orgId, String name, String scopesCsv,
      String redirectUrisCsv) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    String appName = requireText(name, "应用名称", 128);
    String clientId = "app_" + token(12);
    String clientSecret = token(32);
    UUID id = jdbc.queryForObject("""
        insert into oauth_application (organization_id, name, client_id, client_secret_hash, scopes, redirect_uris,
                                       created_by)
        values (:orgId, :name, :clientId, :secretHash, cast(:scopes as text[]), cast(:redirectUris as text[]), :userId)
        returning id
        """, params("orgId", orgId, "name", appName, "clientId", clientId,
        "secretHash", sha256(clientSecret), "scopes", arrayLiteral(scopesCsv),
        "redirectUris", arrayLiteral(redirectUrisCsv), "userId", user.id()), UUID.class);
    audit.log(orgId, user, "integration", "oauth_application.create", "oauth_application", id, "success");
    Map<String, Object> created = application(orgId, id);
    created.put("clientSecret", clientSecret);
    return created;
  }

  /**
   * 列出组织内的 OAuth 应用（不含任何密钥明文）。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @return 应用列表
   */
  public List<Map<String, Object>> listApplications(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.ORG_VIEW);
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select id, name, client_id as "clientId", coalesce(array_to_string(scopes, ','), '') as "scopes",
               coalesce(array_to_string(redirect_uris, ','), '') as "redirectUris", status,
               last_rotated_at as "lastRotatedAt", created_at as "createdAt", version
          from oauth_application
         where organization_id = :orgId and deleted_at is null
         order by created_at desc
        """, params("orgId", orgId));
    rows.forEach(row -> splitLists(row, "scopes", "redirectUris"));
    return rows;
  }

  /**
   * 轮换应用密钥，返回仅此一次的新明文。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param applicationId 应用 ID
   * @return 应用详情，含仅此一次的 clientSecret
   */
  @Transactional
  public Map<String, Object> rotateSecret(CurrentUser user, UUID orgId, UUID applicationId) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    String clientSecret = token(32);
    int updated = jdbc.update("""
        update oauth_application
           set client_secret_hash = :secretHash, last_rotated_at = now(), updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("secretHash", sha256(clientSecret), "id", applicationId, "orgId", orgId));
    if (updated == 0) throw ApiException.notFound("OAuth 应用不存在");
    audit.log(orgId, user, "integration", "oauth_application.rotate_secret", "oauth_application", applicationId,
        "success");
    Map<String, Object> rotated = application(orgId, applicationId);
    rotated.put("clientSecret", clientSecret);
    return rotated;
  }

  /* ==================== API Key ==================== */

  /**
   * 创建 API Key，明文只在本方法返回中出现一次。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param name 名称
   * @param scopesCsv 逗号分隔的权限范围
   * @param expiresAt 过期时间，可为空
   * @return Key 详情，含仅此一次的 key
   */
  @Transactional
  public Map<String, Object> createApiKey(CurrentUser user, UUID orgId, String name, String scopesCsv,
      Instant expiresAt) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    String keyName = requireText(name, "Key 名称", 128);
    String plaintext = "wk_" + token(32);
    String prefix = plaintext.substring(0, Math.min(12, plaintext.length()));
    UUID id = jdbc.queryForObject("""
        insert into api_key (organization_id, name, key_prefix, key_hash, scopes, expires_at, created_by)
        values (:orgId, :name, :prefix, :keyHash, cast(:scopes as text[]), :expiresAt, :userId)
        returning id
        """, params("orgId", orgId, "name", keyName, "prefix", prefix, "keyHash", sha256(plaintext),
        "scopes", arrayLiteral(scopesCsv), "expiresAt", expiresAt == null ? null : java.sql.Timestamp.from(expiresAt),
        "userId", user.id()), UUID.class);
    audit.log(orgId, user, "integration", "api_key.create", "api_key", id, "success");
    Map<String, Object> created = apiKey(orgId, id);
    created.put("key", plaintext);
    return created;
  }

  /**
   * 列出 API Key，只返回前缀与状态，不含哈希与明文。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @return Key 列表
   */
  public List<Map<String, Object>> listApiKeys(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.ORG_VIEW);
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select id, name, key_prefix as "keyPrefix", coalesce(array_to_string(scopes, ','), '') as "scopes",
               expires_at as "expiresAt", last_used_at as "lastUsedAt", revoked_at as "revokedAt",
               created_at as "createdAt", version
          from api_key
         where organization_id = :orgId and deleted_at is null
         order by created_at desc
        """, params("orgId", orgId));
    rows.forEach(row -> splitLists(row, "scopes"));
    return rows;
  }

  /**
   * 吊销 API Key（软删除 + revoked_at）。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param keyId Key ID
   */
  @Transactional
  public void revokeApiKey(CurrentUser user, UUID orgId, UUID keyId) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    int updated = jdbc.update("""
        update api_key
           set revoked_at = now(), deleted_at = now(), updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and revoked_at is null
        """, params("id", keyId, "orgId", orgId));
    if (updated == 0) throw ApiException.notFound("API Key 不存在或已吊销");
    audit.log(orgId, user, "integration", "api_key.revoke", "api_key", keyId, "success");
  }

  /* ==================== Webhook 订阅 ==================== */

  /**
   * 创建 Webhook 订阅，签名密钥明文只返回一次。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param name 名称
   * @param targetUrl 目标地址，必须是 http(s)
   * @param eventTypesCsv 逗号分隔的事件类型
   * @param timeoutMs 超时毫秒
   * @param maxAttempts 最大尝试次数
   * @return 订阅详情，含仅此一次的 secret
   */
  @Transactional
  public Map<String, Object> createSubscription(CurrentUser user, UUID orgId, String name, String targetUrl,
      String eventTypesCsv, Integer timeoutMs, Integer maxAttempts) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    String subName = requireText(name, "订阅名称", 128);
    String url = requireUrl(targetUrl);
    int timeout = timeoutMs == null ? 5000 : requireRange(timeoutMs, "timeoutMs", 100, 30000);
    int attempts = maxAttempts == null ? 5 : requireRange(maxAttempts, "maxAttempts", 1, 20);
    String secret = token(24);
    UUID id = jdbc.queryForObject("""
        insert into webhook_subscription (organization_id, name, target_url, event_types, secret_hash, timeout_ms,
                                          max_attempts, created_by)
        values (:orgId, :name, :targetUrl, cast(:eventTypes as text[]), :secretHash, :timeoutMs, :maxAttempts, :userId)
        returning id
        """, params("orgId", orgId, "name", subName, "targetUrl", url, "eventTypes", arrayLiteral(eventTypesCsv),
        "secretHash", sha256(secret), "timeoutMs", timeout, "maxAttempts", attempts, "userId", user.id()),
        UUID.class);
    audit.log(orgId, user, "integration", "webhook_subscription.create", "webhook_subscription", id, "success");
    Map<String, Object> created = subscription(orgId, id);
    created.put("secret", secret);
    return created;
  }

  /**
   * 列出 Webhook 订阅。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @return 订阅列表
   */
  public List<Map<String, Object>> listSubscriptions(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.ORG_VIEW);
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select id, name, target_url as "targetUrl", coalesce(array_to_string(event_types, ','), '') as "eventTypes",
               status, timeout_ms as "timeoutMs", max_attempts as "maxAttempts",
               consecutive_failures as "consecutiveFailures", created_at as "createdAt", version,
               (select count(*) from webhook_delivery d
                 where d.subscription_id = webhook_subscription.id) as "deliveryCount"
          from webhook_subscription
         where organization_id = :orgId and deleted_at is null
         order by created_at desc
        """, params("orgId", orgId));
    rows.forEach(row -> splitLists(row, "eventTypes"));
    return rows;
  }

  /**
   * 更新订阅的名称、地址、事件类型、状态与重试策略。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param subscriptionId 订阅 ID
   * @param patch 待更新字段
   * @return 更新后的订阅
   */
  @Transactional
  public Map<String, Object> updateSubscription(CurrentUser user, UUID orgId, UUID subscriptionId,
      Map<String, Object> patch) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    Map<String, Object> current = subscription(orgId, subscriptionId);
    if (patch == null) patch = Map.of();
    String name = patch.containsKey("name") ? requireText(text(patch.get("name")), "订阅名称", 128)
        : String.valueOf(current.get("name"));
    String targetUrl = patch.containsKey("targetUrl") ? requireUrl(text(patch.get("targetUrl")))
        : String.valueOf(current.get("targetUrl"));
    String status = patch.containsKey("status") ? requireStatus(text(patch.get("status")))
        : String.valueOf(current.get("status"));
    int timeout = patch.containsKey("timeoutMs")
        ? requireRange(intValue(patch.get("timeoutMs")), "timeoutMs", 100, 30000)
        : intValue(current.get("timeoutMs"));
    int attempts = patch.containsKey("maxAttempts")
        ? requireRange(intValue(patch.get("maxAttempts")), "maxAttempts", 1, 20)
        : intValue(current.get("maxAttempts"));
    String eventTypesCsv = patch.containsKey("eventTypes")
        ? text(patch.get("eventTypes"))
        : csv(current.get("eventTypes"));
    jdbc.update("""
        update webhook_subscription
           set name = :name, target_url = :targetUrl, status = :status, timeout_ms = :timeoutMs,
               max_attempts = :maxAttempts, event_types = cast(:eventTypes as text[]), updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("name", name, "targetUrl", targetUrl, "status", status, "timeoutMs", timeout,
        "maxAttempts", attempts, "eventTypes", arrayLiteral(eventTypesCsv), "id", subscriptionId, "orgId", orgId));
    audit.log(orgId, user, "integration", "webhook_subscription.update", "webhook_subscription", subscriptionId,
        "success");
    return subscription(orgId, subscriptionId);
  }

  /**
   * 软删除订阅。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param subscriptionId 订阅 ID
   */
  @Transactional
  public void deleteSubscription(CurrentUser user, UUID orgId, UUID subscriptionId) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    int updated = jdbc.update("""
        update webhook_subscription
           set deleted_at = now(), status = 'disabled', updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("id", subscriptionId, "orgId", orgId));
    if (updated == 0) throw ApiException.notFound("Webhook 订阅不存在");
    audit.log(orgId, user, "integration", "webhook_subscription.delete", "webhook_subscription", subscriptionId,
        "success");
  }

  /* ==================== 投递与死信 ==================== */

  /**
   * 分页查询投递记录。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param subscriptionId 订阅过滤，可为空
   * @param status 状态过滤，可为空
   * @param page 页码，从 0 开始
   * @param size 每页条数
   * @return 分页投递记录
   */
  public PageResult<Map<String, Object>> listDeliveries(CurrentUser user, UUID orgId, UUID subscriptionId,
      String status, int page, int size) {
    user.require(orgId, Perm.ORG_VIEW);
    String normalizedStatus = trimToNull(status);
    if (normalizedStatus != null && !DELIVERY_STATUSES.contains(normalizedStatus)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "非法的投递状态：" + normalizedStatus);
    }
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), 100);
    Map<String, Object> params = params("orgId", orgId, "subscriptionId", subscriptionId,
        "status", normalizedStatus);
    String where = """
        where d.organization_id = :orgId
          and (cast(:subscriptionId as uuid) is null or d.subscription_id = cast(:subscriptionId as uuid))
          and (cast(:status as varchar) is null or d.status = cast(:status as varchar))
        """;
    Long total = jdbc.queryForObject("select count(*) from webhook_delivery d " + where, params, Long.class);
    params.put("limit", safeSize);
    params.put("offset", safePage * safeSize);
    List<Map<String, Object>> items = jdbc.queryForList("""
        select d.id, d.subscription_id as "subscriptionId", s.name as "subscriptionName",
               d.event_id as "eventId", d.event_type as "eventType", d.status, d.attempts,
               d.response_status as "responseStatus", d.duration_ms as "durationMs", d.last_error as "lastError",
               d.next_attempt_at as "nextAttemptAt", d.delivered_at as "deliveredAt", d.created_at as "createdAt"
          from webhook_delivery d left join webhook_subscription s on s.id = d.subscription_id
        """ + where + " order by d.created_at desc limit :limit offset :offset", params);
    return PageResult.of(items, total == null ? 0 : total, safePage, safeSize);
  }

  /**
   * 人工重试一条失败或死信投递。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param deliveryId 投递 ID
   * @return 重置后的投递
   */
  @Transactional
  public Map<String, Object> retryDelivery(CurrentUser user, UUID orgId, UUID deliveryId) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    Map<String, Object> row = lockDelivery(orgId, deliveryId);
    String status = String.valueOf(row.get("status"));
    if (!RETRYABLE_STATUSES.contains(status)) {
      throw ApiException.conflict("只有 failed 或 dead 状态的投递可以重试，当前状态：" + status);
    }
    jdbc.update("""
        update webhook_delivery
           set status = 'pending', next_attempt_at = now(), last_error = null, updated_at = now()
         where id = :id and organization_id = :orgId
        """, params("id", deliveryId, "orgId", orgId));
    audit.log(orgId, user, "integration", "webhook_delivery.retry", "webhook_delivery", deliveryId, "success");
    return delivery(orgId, deliveryId);
  }

  /**
   * 查询死信队列。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param subscriptionId 订阅过滤，可为空
   * @param replayed 是否已重放过滤，可为空
   * @return 死信列表
   */
  public List<Map<String, Object>> listDeadLetters(CurrentUser user, UUID orgId, UUID subscriptionId,
      Boolean replayed) {
    user.require(orgId, Perm.ORG_VIEW);
    return jdbc.queryForList("""
        select e.id, e.delivery_id as "deliveryId", e.subscription_id as "subscriptionId",
               s.name as "subscriptionName", d.event_id as "eventId", d.event_type as "eventType",
               e.reason, e.replayed_at as "replayedAt", e.replay_delivery_id as "replayDeliveryId",
               e.created_at as "createdAt"
          from dead_letter_event e
          join webhook_delivery d on d.id = e.delivery_id
          left join webhook_subscription s on s.id = e.subscription_id
         where e.organization_id = :orgId
           and (cast(:subscriptionId as uuid) is null or e.subscription_id = cast(:subscriptionId as uuid))
           and (cast(:replayed as boolean) is null
                or (cast(:replayed as boolean) = true and e.replayed_at is not null)
                or (cast(:replayed as boolean) = false and e.replayed_at is null))
         order by e.created_at desc
        """, params("orgId", orgId, "subscriptionId", subscriptionId, "replayed", replayed));
  }

  /**
   * 重放死信：幂等——已重放过的死信直接返回 CONFLICT，不会创建第二条投递。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @param deadLetterId 死信 ID
   * @return 新创建的投递
   */
  @Transactional
  public Map<String, Object> replayDeadLetter(CurrentUser user, UUID orgId, UUID deadLetterId) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    Map<String, Object> dead = jdbc.queryForMap("""
        select e.id, e.delivery_id as "deliveryId", e.subscription_id as "subscriptionId", e.replayed_at as "replayedAt",
               d.event_id as "eventId", d.event_type as "eventType", d.payload::text as "payload"
          from dead_letter_event e
          join webhook_delivery d on d.id = e.delivery_id
         where e.id = :id and e.organization_id = :orgId
           for update of e
        """, params("id", deadLetterId, "orgId", orgId));
    if (dead.get("replayedAt") != null) {
      throw ApiException.conflict("该死信已重放，不能重复投递");
    }
    UUID subscriptionId = toUuid(dead.get("subscriptionId"));
    String baseEventId = String.valueOf(dead.get("eventId"));
    Long replayCount = jdbc.queryForObject("""
        select count(*) from webhook_delivery
         where subscription_id = :subscriptionId and event_id like :pattern
        """, params("subscriptionId", subscriptionId, "pattern", baseEventId + ":replay:%"), Long.class);
    long sequence = (replayCount == null ? 0 : replayCount) + 1;
    String replayEventId = baseEventId + ":replay:" + sequence;
    UUID replayDeliveryId = jdbc.queryForObject("""
        insert into webhook_delivery (organization_id, subscription_id, event_id, event_type, payload, status,
                                      next_attempt_at)
        values (:orgId, :subscriptionId, :eventId, :eventType, cast(:payload as jsonb), 'pending', now())
        returning id
        """, params("orgId", orgId, "subscriptionId", subscriptionId, "eventId", replayEventId,
        "eventType", String.valueOf(dead.get("eventType")), "payload", String.valueOf(dead.get("payload"))),
        UUID.class);
    jdbc.update("""
        update dead_letter_event
           set replayed_at = now(), replay_delivery_id = :replayDeliveryId, updated_at = now()
         where id = :id and organization_id = :orgId
        """, params("replayDeliveryId", replayDeliveryId, "id", deadLetterId, "orgId", orgId));
    audit.log(orgId, user, "integration", "dead_letter.replay", "dead_letter_event", deadLetterId, "success");
    return delivery(orgId, replayDeliveryId);
  }

  /**
   * 集成平台统计。
   *
   * @param user 当前用户
   * @param orgId 组织
   * @return 统计指标
   */
  public Map<String, Object> statistics(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.ORG_VIEW);
    Map<String, Object> row = jdbc.queryForMap("""
        select
          (select count(*) from webhook_subscription s
            where s.organization_id = :orgId and s.deleted_at is null) as "subscriptions",
          (select count(*) from webhook_subscription s
            where s.organization_id = :orgId and s.deleted_at is null and s.status = 'active') as "activeSubscriptions",
          (select count(*) from webhook_delivery d
            where d.organization_id = :orgId and d.created_at > now() - interval '7 days') as "deliveries7d",
          (select count(*) from webhook_delivery d
            where d.organization_id = :orgId and d.created_at > now() - interval '7 days'
              and d.status = 'success') as "successes7d",
          (select count(*) from dead_letter_event e
            where e.organization_id = :orgId and e.replayed_at is null) as "openDeadLetters",
          (select count(*) from webhook_delivery d
            where d.organization_id = :orgId and d.status in ('pending', 'retrying', 'failed')) as "pendingRetries",
          (select count(*) from api_key k
            where k.organization_id = :orgId and k.revoked_at is null and k.deleted_at is null) as "activeApiKeys",
          (select count(*) from oauth_application a
            where a.organization_id = :orgId and a.deleted_at is null) as "applications"
        """, params("orgId", orgId));
    long deliveries = longValue(row.get("deliveries7d"));
    long successes = longValue(row.get("successes7d"));
    Map<String, Object> result = new LinkedHashMap<>(row);
    result.put("successRate7d", deliveries == 0 ? 0.0d : Math.round(successes * 10000.0d / deliveries) / 100.0d);
    return result;
  }

  /* ==================== 内部辅助 ==================== */

  /**
   * 读取应用详情（不含明文密钥）。
   *
   * @param orgId 组织
   * @param applicationId 应用 ID
   * @return 应用详情
   */
  private Map<String, Object> application(UUID orgId, UUID applicationId) {
    Map<String, Object> row = queryOne("""
        select id, name, client_id as "clientId", coalesce(array_to_string(scopes, ','), '') as "scopes",
               coalesce(array_to_string(redirect_uris, ','), '') as "redirectUris", status,
               last_rotated_at as "lastRotatedAt", created_at as "createdAt", version
          from oauth_application
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("id", applicationId, "orgId", orgId), "OAuth 应用不存在");
    splitLists(row, "scopes", "redirectUris");
    return row;
  }

  /**
   * 读取 API Key 详情（只含前缀）。
   *
   * @param orgId 组织
   * @param keyId Key ID
   * @return Key 详情
   */
  private Map<String, Object> apiKey(UUID orgId, UUID keyId) {
    Map<String, Object> row = queryOne("""
        select id, name, key_prefix as "keyPrefix", coalesce(array_to_string(scopes, ','), '') as "scopes",
               expires_at as "expiresAt", revoked_at as "revokedAt", created_at as "createdAt", version
          from api_key
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("id", keyId, "orgId", orgId), "API Key 不存在");
    splitLists(row, "scopes");
    return row;
  }

  /**
   * 读取订阅详情（不含签名密钥）。
   *
   * @param orgId 组织
   * @param subscriptionId 订阅 ID
   * @return 订阅详情
   */
  private Map<String, Object> subscription(UUID orgId, UUID subscriptionId) {
    Map<String, Object> row = queryOne("""
        select id, name, target_url as "targetUrl", coalesce(array_to_string(event_types, ','), '') as "eventTypes",
               status, timeout_ms as "timeoutMs", max_attempts as "maxAttempts",
               consecutive_failures as "consecutiveFailures", created_at as "createdAt", version
          from webhook_subscription
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("id", subscriptionId, "orgId", orgId), "Webhook 订阅不存在");
    splitLists(row, "eventTypes");
    return row;
  }

  /**
   * 读取投递详情。
   *
   * @param orgId 组织
   * @param deliveryId 投递 ID
   * @return 投递详情
   */
  private Map<String, Object> delivery(UUID orgId, UUID deliveryId) {
    return queryOne("""
        select id, subscription_id as "subscriptionId", event_id as "eventId", event_type as "eventType",
               status, attempts, response_status as "responseStatus", duration_ms as "durationMs",
               last_error as "lastError", next_attempt_at as "nextAttemptAt", delivered_at as "deliveredAt",
               created_at as "createdAt"
          from webhook_delivery
         where id = :id and organization_id = :orgId
        """, params("id", deliveryId, "orgId", orgId), "投递记录不存在");
  }

  /**
   * 单行查询：空结果统一转换成 NOT_FOUND，避免暴露 500。
   *
   * @param sql SQL
   * @param params 命名参数
   * @param message 未找到时的提示
   * @return 单行结果
   */
  private Map<String, Object> queryOne(String sql, Map<String, Object> params, String message) {
    try {
      return jdbc.queryForMap(sql, params);
    } catch (org.springframework.dao.EmptyResultDataAccessException e) {
      throw ApiException.notFound(message);
    }
  }

  /**
   * 对投递行加锁读取，用于重试的并发保护。
   *
   * @param orgId 组织
   * @param deliveryId 投递 ID
   * @return 投递状态行
   */
  private Map<String, Object> lockDelivery(UUID orgId, UUID deliveryId) {
    try {
      return jdbc.queryForMap("""
          select id, status from webhook_delivery
           where id = :id and organization_id = :orgId for update
          """, params("id", deliveryId, "orgId", orgId));
    } catch (org.springframework.dao.EmptyResultDataAccessException e) {
      throw ApiException.notFound("投递记录不存在");
    }
  }

  /**
   * 生成 URL 安全的随机令牌。
   *
   * @param bytes 随机字节数
   * @return Base64Url 令牌
   */
  private static String token(int bytes) {
    byte[] buffer = new byte[bytes];
    RANDOM.nextBytes(buffer);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(buffer);
  }

  /**
   * 计算 SHA-256 十六进制摘要。
   *
   * @param value 明文
   * @return 小写十六进制摘要
   */
  private static String sha256(String value) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("当前 JVM 不支持 SHA-256", e);
    }
  }

  /**
   * 把逗号分隔字符串转换成可直接传给 text[] 的 PostgreSQL 数组字面量。
   *
   * @param csv 逗号分隔字符串
   * @return 数组字面量，空值返回空数组
   */
  private static String arrayLiteral(String csv) {
    String text = trimToNull(csv);
    if (text == null) return "{}";
    List<String> items = Arrays.stream(text.split(",")).map(String::trim).filter(item -> !item.isEmpty()).toList();
    return "{" + String.join(",", items) + "}";
  }

  /**
   * 把查询结果中的逗号分隔数组列转换成 JSON 数组。
   *
   * @param row 一行结果
   * @param keys 需要转换的字段名
   */
  private static void splitLists(Map<String, Object> row, String... keys) {
    for (String key : keys) {
      Object value = row.get(key);
      String text = value == null ? "" : String.valueOf(value);
      List<String> items = text.isBlank()
          ? new ArrayList<>()
          : new ArrayList<>(Arrays.stream(text.split(",")).map(String::trim).filter(item -> !item.isEmpty()).toList());
      row.put(key, items);
    }
  }

  /**
   * 构造允许 null 值的命名参数表。
   *
   * @param pairs 键值对
   * @return 参数表
   */
  private static Map<String, Object> params(Object... pairs) {
    Map<String, Object> map = new HashMap<>();
    for (int i = 0; i < pairs.length; i += 2) {
      Object value = pairs[i + 1];
      // PostgreSQL JDBC 无法从 java.time.Instant 推断 SQL 类型，统一转换为 Timestamp
      if (value instanceof java.time.Instant instant) value = java.sql.Timestamp.from(instant);
      map.put(String.valueOf(pairs[i]), value);
    }
    return map;
  }

  private static String trimToNull(String value) {
    if (value == null) return null;
    String text = value.trim();
    return text.isEmpty() ? null : text;
  }

  private static String text(Object value) {
    return value == null ? null : String.valueOf(value);
  }

  private static String csv(Object value) {
    if (value instanceof List<?> items) {
      return String.join(",", items.stream().map(String::valueOf).toList());
    }
    return value == null ? null : String.valueOf(value);
  }

  private static String requireText(String value, String label, int maxLength) {
    String text = trimToNull(value);
    if (text == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, label + "不能为空");
    if (text.length() > maxLength) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, label + "长度不能超过 " + maxLength + " 个字符");
    }
    return text;
  }

  private static String requireUrl(String value) {
    String text = requireText(value, "targetUrl", 2048);
    if (!text.startsWith("http://") && !text.startsWith("https://")) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "targetUrl 必须是 http(s) 地址");
    }
    return text;
  }

  private static String requireStatus(String value) {
    String status = requireText(value, "status", 16);
    if (!SUBSCRIPTION_STATUSES.contains(status)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "非法的订阅状态：" + status);
    }
    return status;
  }

  private static int requireRange(Integer value, String label, int min, int max) {
    if (value == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, label + "不能为空");
    if (value < min || value > max) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, label + " 必须在 " + min + "-" + max + " 之间");
    }
    return value;
  }

  private static int intValue(Object value) {
    if (value instanceof Number number) return number.intValue();
    String text = trimToNull(value == null ? null : String.valueOf(value));
    if (text == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, "数值不能为空");
    try {
      return Integer.parseInt(text);
    } catch (NumberFormatException e) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "非法数值：" + text);
    }
  }

  private static long longValue(Object value) {
    if (value instanceof Number number) return number.longValue();
    return 0L;
  }

  private static UUID toUuid(Object value) {
    if (value instanceof UUID uuid) return uuid;
    return UUID.fromString(String.valueOf(value));
  }
}
