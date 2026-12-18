package com.nexum.workos.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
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
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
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
 * <p>密钥安全：创建与轮换时生成随机明文，仅在该次响应中出现一次，库内只保存 SHA-256 哈希与前缀；
 * 查询接口只返回前缀。所有读写强制 organization_id 边界，跨组织按 ID 访问统一抛出 NOT_FOUND。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-17
 */
@Service
public class IntegrationService {
  private static final String MODULE = "integration";
  private static final Set<String> SUBSCRIPTION_STATUS = Set.of("active", "paused", "disabled");
  private static final Set<String> RETRYABLE_STATUS = Set.of("failed", "dead");
  private static final Set<String> DELIVERY_STATUS =
      Set.of("pending", "sending", "success", "retrying", "failed", "dead");
  private static final String URI_SEP = "\u0001";
  private static final SecureRandom RANDOM = new SecureRandom();

  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;
  private final ObjectMapper json;

  public IntegrationService(NamedParameterJdbcTemplate jdbc, AuditService audit, ObjectMapper json) {
    this.jdbc = jdbc;
    this.audit = audit;
    this.json = json;
  }

  /* ================= OAuth 应用 ================= */

  @Transactional
  public Map<String, Object> createOAuthApplication(CurrentUser user, UUID orgId, String name, List<String> scopes,
      List<String> redirectUris, String status) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    String appName = requireText(name, "应用名称不能为空");
    String clientId = "woc_" + randomToken(18);
    String secret = "ocs_" + randomToken(32);
    UUID id = jdbc.queryForObject("""
        insert into oauth_application (organization_id, name, client_id, client_secret_hash, scopes, redirect_uris,
                                       status, created_by)
        values (:orgId, :name, :clientId, :hash,
                coalesce(string_to_array(cast(:scopes as text), ','), '{}'),
                coalesce(string_to_array(cast(:redirectUris as text), chr(1)), '{}'),
                :status, :userId)
        returning id
        """, params("orgId", orgId, "name", appName, "clientId", clientId, "hash", sha256(secret),
        "scopes", join(scopes), "redirectUris", joinWith(redirectUris, URI_SEP),
        "status", normalizeAppStatus(status), "userId", user.id()), UUID.class);
    audit.log(orgId, user, MODULE, "oauth.application.create", "oauth_application", id, "success");
    Map<String, Object> app = oauthApplication(orgId, id);
    app.put("clientSecret", secret);
    return app;
  }

  public List<Map<String, Object>> listOAuthApplications(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.ORG_VIEW);
    return jdbc.queryForList("""
        select a.id, a.name, a.client_id as "clientId", a.status, a.last_rotated_at as "lastRotatedAt",
               array_to_string(coalesce(a.scopes, '{}'), ',') as "scopes",
               array_to_string(coalesce(a.redirect_uris, '{}'), chr(1)) as "redirectUris",
               a.created_at as "createdAt", a.version
          from oauth_application a
         where a.organization_id = :orgId and a.deleted_at is null
         order by a.created_at desc
        """, Map.of("orgId", orgId)).stream().map(IntegrationService::expandArrays).toList();
  }

  @Transactional
  public Map<String, Object> rotateOAuthSecret(CurrentUser user, UUID orgId, UUID appId) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    oauthApplication(orgId, appId);
    String secret = "ocs_" + randomToken(32);
    jdbc.update("""
        update oauth_application
           set client_secret_hash = :hash, last_rotated_at = now(), updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("hash", sha256(secret), "id", appId, "orgId", orgId));
    audit.log(orgId, user, MODULE, "oauth.application.rotate_secret", "oauth_application", appId, "success");
    Map<String, Object> app = oauthApplication(orgId, appId);
    app.put("clientSecret", secret);
    return app;
  }

  private Map<String, Object> oauthApplication(UUID orgId, UUID appId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select a.id, a.name, a.client_id as "clientId", a.status, a.last_rotated_at as "lastRotatedAt",
               array_to_string(coalesce(a.scopes, '{}'), ',') as "scopes",
               array_to_string(coalesce(a.redirect_uris, '{}'), chr(1)) as "redirectUris",
               a.created_at as "createdAt", a.version
          from oauth_application a
         where a.id = :id and a.organization_id = :orgId and a.deleted_at is null
        """, params("id", appId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("OAuth 应用不存在");
    return expandArrays(rows.get(0));
  }

  /* ================= API Key ================= */

  @Transactional
  public Map<String, Object> createApiKey(CurrentUser user, UUID orgId, String name, List<String> scopes,
      Instant expiresAt) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    String keyName = requireText(name, "Key 名称不能为空");
    String plain = "wk_" + randomToken(32);
    String prefix = plain.substring(0, 12);
    UUID id = jdbc.queryForObject("""
        insert into api_key (organization_id, name, key_prefix, key_hash, scopes, expires_at, created_by)
        values (:orgId, :name, :prefix, :hash,
                coalesce(string_to_array(cast(:scopes as text), ','), '{}'), :expiresAt, :userId)
        returning id
        """, params("orgId", orgId, "name", keyName, "prefix", prefix, "hash", sha256(plain),
        "scopes", join(scopes), "expiresAt", expiresAt == null ? null : Timestamp.from(expiresAt),
        "userId", user.id()), UUID.class);
    audit.log(orgId, user, MODULE, "api_key.create", "api_key", id, "success");
    Map<String, Object> key = apiKey(orgId, id);
    key.put("secret", plain);
    return key;
  }

  public List<Map<String, Object>> listApiKeys(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.ORG_VIEW);
    return jdbc.queryForList("""
        select k.id, k.name, k.key_prefix as "keyPrefix",
               array_to_string(coalesce(k.scopes, '{}'), ',') as "scopes",
               k.expires_at as "expiresAt", k.last_used_at as "lastUsedAt", k.revoked_at as "revokedAt",
               k.created_at as "createdAt"
          from api_key k
         where k.organization_id = :orgId and k.deleted_at is null
         order by k.created_at desc
        """, Map.of("orgId", orgId)).stream().map(IntegrationService::expandArrays).toList();
  }

  @Transactional
  public Map<String, Object> revokeApiKey(CurrentUser user, UUID orgId, UUID keyId) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    apiKey(orgId, keyId);
    jdbc.update("""
        update api_key
           set revoked_at = coalesce(revoked_at, now()), updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("id", keyId, "orgId", orgId));
    audit.log(orgId, user, MODULE, "api_key.revoke", "api_key", keyId, "success");
    return apiKey(orgId, keyId);
  }

  private Map<String, Object> apiKey(UUID orgId, UUID keyId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select k.id, k.name, k.key_prefix as "keyPrefix",
               array_to_string(coalesce(k.scopes, '{}'), ',') as "scopes",
               k.expires_at as "expiresAt", k.last_used_at as "lastUsedAt", k.revoked_at as "revokedAt",
               k.created_at as "createdAt"
          from api_key k
         where k.id = :id and k.organization_id = :orgId and k.deleted_at is null
        """, params("id", keyId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("API Key 不存在");
    return expandArrays(rows.get(0));
  }

  /* ================= Webhook 订阅 ================= */

  @Transactional
  public Map<String, Object> createWebhookSubscription(CurrentUser user, UUID orgId, String name, String targetUrl,
      List<String> eventTypes, Integer timeoutMs, Integer maxAttempts) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    String subName = requireText(name, "订阅名称不能为空");
    String url = requireHttpUrl(targetUrl);
    String secret = "whsec_" + randomToken(24);
    UUID id = jdbc.queryForObject("""
        insert into webhook_subscription (organization_id, name, target_url, event_types, secret_hash,
                                          timeout_ms, max_attempts, created_by)
        values (:orgId, :name, :targetUrl,
                coalesce(string_to_array(cast(:eventTypes as text), ','), '{}'), :hash,
                :timeoutMs, :maxAttempts, :userId)
        returning id
        """, params("orgId", orgId, "name", subName, "targetUrl", url, "eventTypes", join(eventTypes),
        "hash", sha256(secret), "timeoutMs", clamp(timeoutMs, 5000, 500, 60000),
        "maxAttempts", clamp(maxAttempts, 5, 1, 20), "userId", user.id()), UUID.class);
    audit.log(orgId, user, MODULE, "webhook.subscription.create", "webhook_subscription", id, "success");
    Map<String, Object> sub = subscription(orgId, id);
    sub.put("secret", secret);
    return sub;
  }

  public List<Map<String, Object>> listWebhookSubscriptions(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.ORG_VIEW);
    return jdbc.queryForList("""
        select s.id, s.name, s.target_url as "targetUrl",
               array_to_string(coalesce(s.event_types, '{}'), ',') as "eventTypes",
               s.status, s.timeout_ms as "timeoutMs", s.max_attempts as "maxAttempts",
               s.consecutive_failures as "consecutiveFailures", s.created_at as "createdAt", s.version
          from webhook_subscription s
         where s.organization_id = :orgId and s.deleted_at is null
         order by s.created_at desc
        """, Map.of("orgId", orgId)).stream().map(IntegrationService::expandArrays).toList();
  }

  @Transactional
  public Map<String, Object> updateWebhookSubscription(CurrentUser user, UUID orgId, UUID subId, String name,
      String targetUrl, List<String> eventTypes, String status, Integer timeoutMs, Integer maxAttempts) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    subscription(orgId, subId);
    String target = status == null || status.isBlank() ? null : status.trim();
    if (target != null && !SUBSCRIPTION_STATUS.contains(target)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "订阅状态只能是 active、paused、disabled");
    }
    jdbc.update("""
        update webhook_subscription
           set name = coalesce(cast(:name as varchar), name),
               target_url = coalesce(cast(:targetUrl as varchar), target_url),
               event_types = coalesce(string_to_array(cast(:eventTypes as text), ','), event_types),
               status = coalesce(cast(:status as varchar), status),
               timeout_ms = coalesce(cast(:timeoutMs as int), timeout_ms),
               max_attempts = coalesce(cast(:maxAttempts as int), max_attempts),
               consecutive_failures = case when cast(:status as varchar) = 'active' then 0 else consecutive_failures end,
               updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("name", trimToNull(name), "targetUrl", targetUrl == null ? null : requireHttpUrl(targetUrl),
        "eventTypes", eventTypes == null ? null : join(eventTypes), "status", target,
        "timeoutMs", timeoutMs == null ? null : clamp(timeoutMs, 5000, 500, 60000),
        "maxAttempts", maxAttempts == null ? null : clamp(maxAttempts, 5, 1, 20),
        "id", subId, "orgId", orgId));
    audit.log(orgId, user, MODULE, "webhook.subscription.update", "webhook_subscription", subId, "success");
    return subscription(orgId, subId);
  }

  @Transactional
  public Map<String, Object> deleteWebhookSubscription(CurrentUser user, UUID orgId, UUID subId) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    subscription(orgId, subId);
    jdbc.update("""
        update webhook_subscription
           set deleted_at = now(), updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("id", subId, "orgId", orgId));
    audit.log(orgId, user, MODULE, "webhook.subscription.delete", "webhook_subscription", subId, "success");
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("id", subId);
    result.put("deleted", true);
    return result;
  }

  private Map<String, Object> subscription(UUID orgId, UUID subId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select s.id, s.name, s.target_url as "targetUrl",
               array_to_string(coalesce(s.event_types, '{}'), ',') as "eventTypes",
               s.status, s.timeout_ms as "timeoutMs", s.max_attempts as "maxAttempts",
               s.consecutive_failures as "consecutiveFailures", s.created_at as "createdAt", s.version
          from webhook_subscription s
         where s.id = :id and s.organization_id = :orgId and s.deleted_at is null
        """, params("id", subId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("Webhook 订阅不存在");
    return expandArrays(rows.get(0));
  }

  /* ================= 投递 ================= */

  public PageResult<Map<String, Object>> listWebhookDeliveries(CurrentUser user, UUID orgId, UUID subscriptionId,
      String status, int page, int size) {
    user.require(orgId, Perm.ORG_VIEW);
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), 100);
    String filter = status == null || status.isBlank() ? null : status.trim();
    if (filter != null && !DELIVERY_STATUS.contains(filter)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "投递状态不合法");
    }
    Map<String, Object> params = params("orgId", orgId, "subscriptionId", subscriptionId, "status", filter);
    String where = """
        where d.organization_id = :orgId and d.deleted_at is null
          and (cast(:subscriptionId as uuid) is null or d.subscription_id = cast(:subscriptionId as uuid))
          and (cast(:status as varchar) is null or d.status = cast(:status as varchar))
        """;
    Long total = jdbc.queryForObject("select count(*) from webhook_delivery d " + where, params, Long.class);
    params.put("limit", safeSize);
    params.put("offset", safePage * safeSize);
    List<Map<String, Object>> items = jdbc.queryForList("""
        select d.id, d.subscription_id as "subscriptionId", s.name as "subscriptionName", d.event_id as "eventId",
               d.event_type as "eventType", d.status, d.attempts, d.response_status as "responseStatus",
               d.duration_ms as "durationMs", d.last_error as "lastError",
               d.next_attempt_at as "nextAttemptAt", d.delivered_at as "deliveredAt",
               d.created_at as "createdAt", d.version
          from webhook_delivery d left join webhook_subscription s on s.id = d.subscription_id
        """ + where + " order by d.created_at desc limit :limit offset :offset", params);
    return PageResult.of(items, total == null ? 0 : total, safePage, safeSize);
  }

  @Transactional
  public Map<String, Object> retryWebhookDelivery(CurrentUser user, UUID orgId, UUID deliveryId) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    Map<String, Object> delivery = delivery(orgId, deliveryId);
    String current = String.valueOf(delivery.get("status"));
    if (!RETRYABLE_STATUS.contains(current)) {
      throw new ApiException(ErrorCode.CONFLICT, "只有 failed 或 dead 状态的投递可以重试，当前状态：" + current);
    }
    jdbc.update("""
        update webhook_delivery
           set status = 'pending', next_attempt_at = now(), last_error = null, delivered_at = null,
               updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("id", deliveryId, "orgId", orgId));
    audit.log(orgId, user, MODULE, "webhook.delivery.retry", "webhook_delivery", deliveryId, "success");
    return delivery(orgId, deliveryId);
  }

  private Map<String, Object> delivery(UUID orgId, UUID deliveryId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select d.id, d.subscription_id as "subscriptionId", d.event_id as "eventId", d.event_type as "eventType",
               d.payload::text as "payload", d.status, d.attempts, d.response_status as "responseStatus",
               d.duration_ms as "durationMs", d.last_error as "lastError",
               d.next_attempt_at as "nextAttemptAt", d.delivered_at as "deliveredAt",
               d.created_at as "createdAt", d.version
          from webhook_delivery d
         where d.id = :id and d.organization_id = :orgId and d.deleted_at is null
        """, params("id", deliveryId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("投递记录不存在");
    return rows.get(0);
  }

  /* ================= 死信 ================= */

  public List<Map<String, Object>> listDeadLetterEvents(CurrentUser user, UUID orgId, UUID subscriptionId,
      Boolean replayed) {
    user.require(orgId, Perm.ORG_VIEW);
    return jdbc.queryForList("""
        select e.id, e.delivery_id as "deliveryId", e.subscription_id as "subscriptionId",
               s.name as "subscriptionName", e.reason, e.payload::text as "payload",
               e.replayed_at as "replayedAt", e.replay_delivery_id as "replayDeliveryId",
               e.created_at as "createdAt"
          from dead_letter_event e left join webhook_subscription s on s.id = e.subscription_id
         where e.organization_id = :orgId and e.deleted_at is null
           and (cast(:subscriptionId as uuid) is null or e.subscription_id = cast(:subscriptionId as uuid))
           and (cast(:replayed as boolean) is null or (e.replayed_at is not null) = cast(:replayed as boolean))
         order by e.created_at desc
        """, params("orgId", orgId, "subscriptionId", subscriptionId, "replayed", replayed));
  }

  @Transactional
  public Map<String, Object> replayDeadLetterEvent(CurrentUser user, UUID orgId, UUID deadLetterId) {
    user.require(orgId, Perm.ORG_MANAGE_SETTINGS);
    Map<String, Object> dead = deadLetter(orgId, deadLetterId);
    if (dead.get("replayedAt") != null) throw ApiException.conflict("死信已重放，不能重复重放");
    int claimed = jdbc.update("""
        update dead_letter_event
           set replayed_at = now(), updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and replayed_at is null
        """, params("id", deadLetterId, "orgId", orgId));
    if (claimed == 0) throw ApiException.conflict("死信已重放，不能重复重放");
    UUID subscriptionId = (UUID) dead.get("subscriptionId");
    String baseEventId = String.valueOf(dead.get("eventId"));
    String eventType = dead.get("eventType") == null ? "unknown" : String.valueOf(dead.get("eventType"));
    String payload = dead.get("payload") == null ? "{}" : String.valueOf(dead.get("payload"));
    Integer used = jdbc.queryForObject("""
        select count(*) from webhook_delivery
         where subscription_id = :subscriptionId
           and left(event_id, :prefixLength) = :prefix
        """, params("subscriptionId", subscriptionId,
        "prefixLength", (baseEventId + ":replay:").length(), "prefix", baseEventId + ":replay:"), Integer.class);
    String replayEventId = baseEventId + ":replay:" + ((used == null ? 0 : used) + 1);
    UUID newDeliveryId = jdbc.queryForObject("""
        insert into webhook_delivery (organization_id, subscription_id, event_id, event_type, payload,
                                      status, next_attempt_at, created_by)
        values (:orgId, :subscriptionId, :eventId, :eventType, cast(:payload as jsonb), 'pending', now(), :userId)
        returning id
        """, params("orgId", orgId, "subscriptionId", subscriptionId, "eventId", replayEventId,
        "eventType", eventType, "payload", payload, "userId", user.id()), UUID.class);
    jdbc.update("""
        update dead_letter_event
           set replay_delivery_id = :deliveryId, updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId
        """, params("deliveryId", newDeliveryId, "id", deadLetterId, "orgId", orgId));
    audit.log(orgId, user, MODULE, "webhook.dead_letter.replay", "dead_letter_event", deadLetterId, "success");
    Map<String, Object> result = deadLetter(orgId, deadLetterId);
    result.put("createdDeliveryId", newDeliveryId);
    result.put("createdEventId", replayEventId);
    return result;
  }

  private Map<String, Object> deadLetter(UUID orgId, UUID deadLetterId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select e.id, e.delivery_id as "deliveryId", e.subscription_id as "subscriptionId", e.reason,
               e.payload::text as "payload", e.replayed_at as "replayedAt",
               e.replay_delivery_id as "replayDeliveryId", e.created_at as "createdAt",
               d.event_id as "eventId", d.event_type as "eventType"
          from dead_letter_event e join webhook_delivery d on d.id = e.delivery_id
         where e.id = :id and e.organization_id = :orgId and e.deleted_at is null
        """, params("id", deadLetterId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("死信事件不存在");
    return rows.get(0);
  }

  /* ================= 统计 ================= */

  public Map<String, Object> statistics(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.OPERATION_MANAGE_CONFIG);
    Map<String, Object> stats = new LinkedHashMap<>();
    stats.put("organizationId", orgId);
    stats.put("oauthApplications", count("""
        select count(*) from oauth_application where organization_id = :orgId and deleted_at is null
        """, orgId));
    stats.put("activeOauthApplications", count("""
        select count(*) from oauth_application
         where organization_id = :orgId and deleted_at is null and status = 'active'
        """, orgId));
    stats.put("apiKeys", count("""
        select count(*) from api_key where organization_id = :orgId and deleted_at is null
        """, orgId));
    stats.put("activeApiKeys", count("""
        select count(*) from api_key
         where organization_id = :orgId and deleted_at is null and revoked_at is null
        """, orgId));
    stats.put("webhookSubscriptions", count("""
        select count(*) from webhook_subscription where organization_id = :orgId and deleted_at is null
        """, orgId));
    stats.put("activeSubscriptions", count("""
        select count(*) from webhook_subscription
         where organization_id = :orgId and deleted_at is null and status = 'active'
        """, orgId));
    stats.put("deliveries", count("""
        select count(*) from webhook_delivery where organization_id = :orgId and deleted_at is null
        """, orgId));
    stats.put("pendingDeliveries", count("""
        select count(*) from webhook_delivery
         where organization_id = :orgId and deleted_at is null and status in ('pending', 'sending', 'retrying')
        """, orgId));
    stats.put("failedDeliveries", count("""
        select count(*) from webhook_delivery
         where organization_id = :orgId and deleted_at is null and status in ('failed', 'dead')
        """, orgId));
    stats.put("successDeliveries", count("""
        select count(*) from webhook_delivery
         where organization_id = :orgId and deleted_at is null and status = 'success'
        """, orgId));
    stats.put("deliveriesLast24h", count("""
        select count(*) from webhook_delivery
         where organization_id = :orgId and deleted_at is null and created_at >= now() - interval '24 hours'
        """, orgId));
    stats.put("deadLetterEvents", count("""
        select count(*) from dead_letter_event where organization_id = :orgId and deleted_at is null
        """, orgId));
    stats.put("unreplayedDeadLetterEvents", count("""
        select count(*) from dead_letter_event
         where organization_id = :orgId and deleted_at is null and replayed_at is null
        """, orgId));
    return stats;
  }

  private long count(String sql, UUID orgId) {
    Long value = jdbc.queryForObject(sql, Map.of("orgId", orgId), Long.class);
    return value == null ? 0L : value;
  }

  /* ================= 工具方法 ================= */

  private static Map<String, Object> params(Object... pairs) {
    Map<String, Object> map = new HashMap<>();
    for (int i = 0; i + 1 < pairs.length; i += 2) {
      map.put(String.valueOf(pairs[i]), pairs[i + 1]);
    }
    return map;
  }

  /** 把 SQL 里 array_to_string 出来的字符串还原成 JSON 数组字段，避免暴露 PGArray 对象 */
  private static Map<String, Object> expandArrays(Map<String, Object> row) {
    if (row.containsKey("scopes")) row.put("scopes", split(String.valueOf(row.get("scopes")), ","));
    if (row.containsKey("eventTypes")) row.put("eventTypes", split(String.valueOf(row.get("eventTypes")), ","));
    if (row.containsKey("redirectUris")) {
      row.put("redirectUris", split(String.valueOf(row.get("redirectUris")), URI_SEP));
    }
    return row;
  }

  private static List<String> split(String raw, String separator) {
    List<String> values = new ArrayList<>();
    if (raw == null || raw.isBlank()) return values;
    for (String part : raw.split(separator, -1)) {
      if (!part.isBlank()) values.add(part);
    }
    return values;
  }

  private static String join(List<String> values) {
    return joinWith(values, ",");
  }

  private static String joinWith(List<String> values, String separator) {
    if (values == null) return null;
    List<String> cleaned = values.stream().filter(v -> v != null && !v.isBlank()).map(String::trim).toList();
    if (cleaned.isEmpty()) return null;
    if (",".equals(separator)) {
      cleaned.forEach(v -> {
        if (v.contains(",")) throw new ApiException(ErrorCode.VALIDATION_FAILED, "列表项不能包含逗号");
      });
    }
    return String.join(separator, cleaned);
  }

  private static String randomToken(int bytes) {
    byte[] buffer = new byte[bytes];
    RANDOM.nextBytes(buffer);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(buffer);
  }

  private static String sha256(String value) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("缺少 SHA-256 摘要算法", e);
    }
  }

  private static String requireText(String value, String message) {
    if (value == null || value.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, message);
    return value.trim();
  }

  private static String trimToNull(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }

  private static String requireHttpUrl(String url) {
    String value = requireText(url, "回调地址不能为空");
    if (!value.startsWith("http://") && !value.startsWith("https://")) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "回调地址必须是 http 或 https");
    }
    return value;
  }

  private static String normalizeAppStatus(String status) {
    String value = status == null || status.isBlank() ? "active" : status.trim();
    if (!Set.of("active", "disabled").contains(value)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "应用状态只能是 active 或 disabled");
    }
    return value;
  }

  private static int clamp(Integer value, int fallback, int min, int max) {
    int raw = value == null ? fallback : value;
    return Math.min(Math.max(raw, min), max);
  }
}
