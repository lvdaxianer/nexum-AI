package com.nexum.workos.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.nexum.workos.support.ApiTestBase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * 集成平台域集成测试：真实 PostgreSQL + 完整鉴权链路。
 *
 * <p>覆盖密钥一次性展示、轮换、吊销、投递重试、死信重放幂等和跨租户隔离。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
class IntegrationPlatformTest extends ApiTestBase {

  /**
   * 创建一条 Webhook 订阅，返回创建响应。
   *
   * @param owner 组织所有者
   * @param org 组织
   * @return 订阅响应
   */
  private JsonNode createSubscription(Account owner, Org org) throws Exception {
    return postJson("/api/webhook-subscriptions?organizationId=" + org.id(), owner.token(), Map.of(
        "name", "任务事件订阅",
        "targetUrl", "https://example.test/hooks/tasks",
        "eventTypes", List.of("task.created", "task.completed"),
        "timeoutMs", 3000,
        "maxAttempts", 3));
  }

  /**
   * 直接落一条投递记录，模拟 Worker 已消费后的状态。
   *
   * @param org 组织
   * @param subscriptionId 订阅
   * @param eventId 事件 ID
   * @param status 投递状态
   * @return 投递 ID
   */
  private UUID insertDelivery(Org org, UUID subscriptionId, String eventId, String status) {
    return jdbc.queryForObject("""
        insert into webhook_delivery (organization_id, subscription_id, event_id, event_type, payload, status, attempts)
        values (?, ?, ?, 'task.completed', '{}'::jsonb, ?, 3)
        returning id
        """, UUID.class, org.id(), subscriptionId, eventId, status);
  }

  @Test
  void oauthSecretAppearsOnceAndRotationChangesHash() throws Exception {
    Account owner = register("oauth");
    Org org = createOrg(owner, "集成组织");

    JsonNode created = postJson("/api/oauth-applications?organizationId=" + org.id(), owner.token(), Map.of(
        "name", "报表机器人",
        "scopes", List.of("task.read"),
        "redirectUris", List.of("https://example.test/cb")));
    String clientSecret = created.path("clientSecret").asText();
    String clientId = created.path("clientId").asText();
    assertThat(clientSecret).isNotBlank();
    assertThat(clientId).startsWith("app_");

    String storedHash = jdbc.queryForObject(
        "select client_secret_hash from oauth_application where client_id = ?", String.class, clientId);
    assertThat(storedHash).hasSize(64).isNotEqualTo(clientSecret);

    JsonNode list = getJson("/api/oauth-applications?organizationId=" + org.id(), owner.token());
    assertThat(list.get(0).has("clientSecret")).isFalse();
    assertThat(list.get(0).path("scopes").isArray()).isTrue();
    assertThat(list.get(0).path("scopes").get(0).asText()).isEqualTo("task.read");

    JsonNode rotated = postJson(
        "/api/oauth-applications/" + created.path("id").asText() + "/rotate-secret?organizationId=" + org.id(),
        owner.token(), null);
    String newSecret = rotated.path("clientSecret").asText();
    assertThat(newSecret).isNotBlank().isNotEqualTo(clientSecret);
    String rotatedHash = jdbc.queryForObject(
        "select client_secret_hash from oauth_application where client_id = ?", String.class, clientId);
    assertThat(rotatedHash).isNotEqualTo(storedHash);
  }

  @Test
  void apiKeyPlaintextShownOnceAndRevokes() throws Exception {
    Account owner = register("apikey");
    Org org = createOrg(owner, "Key 组织");

    JsonNode created = postJson("/api/api-keys?organizationId=" + org.id(), owner.token(), Map.of(
        "name", "CI Key",
        "scopes", List.of("task.read"),
        "expiresAt", "2030-01-01T00:00:00Z"));
    String key = created.path("key").asText();
    assertThat(key).startsWith("wk_");
    assertThat(created.path("keyPrefix").asText()).isEqualTo(key.substring(0, 12));

    JsonNode list = getJson("/api/api-keys?organizationId=" + org.id(), owner.token());
    assertThat(list.get(0).has("key")).isFalse();
    assertThat(list.get(0).path("keyPrefix").asText()).isEqualTo(key.substring(0, 12));

    deleteJson("/api/api-keys/" + created.path("id").asText() + "?organizationId=" + org.id(), owner.token());
    Object revokedAt = jdbc.queryForObject("select revoked_at from api_key where key_prefix = ?", Object.class,
        key.substring(0, 12));
    assertThat(revokedAt).isNotNull();
  }

  @Test
  void failedDeliveryRetryResetsToPendingAndRejectsSecondRetry() throws Exception {
    Account owner = register("retry");
    Org org = createOrg(owner, "重试组织");
    UUID subscriptionId = UUID.fromString(createSubscription(owner, org).path("id").asText());
    UUID deliveryId = insertDelivery(org, subscriptionId, "evt-retry", "failed");

    JsonNode retried = postJson(
        "/api/webhook-deliveries/" + deliveryId + "/retry?organizationId=" + org.id(), owner.token(), null);
    assertThat(retried.path("status").asText()).isEqualTo("pending");

    var second = raw(post("/api/webhook-deliveries/" + deliveryId + "/retry?organizationId=" + org.id()),
        owner.token(), null);
    assertThat(second.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(second).path("error").path("code").asText()).isEqualTo("CONFLICT");
  }

  @Test
  void deadLetterReplayIsIdempotent() throws Exception {
    Account owner = register("dead");
    Org org = createOrg(owner, "死信组织");
    UUID subscriptionId = UUID.fromString(createSubscription(owner, org).path("id").asText());
    UUID deliveryId = insertDelivery(org, subscriptionId, "evt-dead", "dead");
    UUID deadLetterId = jdbc.queryForObject("""
        insert into dead_letter_event (organization_id, delivery_id, subscription_id, reason, payload)
        values (?, ?, ?, '达到最大重试次数', '{}'::jsonb)
        returning id
        """, UUID.class, org.id(), deliveryId, subscriptionId);

    JsonNode replay = postJson(
        "/api/dead-letter-events/" + deadLetterId + "/replay?organizationId=" + org.id(), owner.token(), null);
    assertThat(replay.path("eventId").asText()).isEqualTo("evt-dead:replay:1");
    assertThat(replay.path("status").asText()).isEqualTo("pending");

    var second = raw(post("/api/dead-letter-events/" + deadLetterId + "/replay?organizationId=" + org.id()),
        owner.token(), null);
    assertThat(second.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(second).path("error").path("code").asText()).isEqualTo("CONFLICT");

    Integer deliveries = jdbc.queryForObject(
        "select count(*) from webhook_delivery where subscription_id = ?", Integer.class, subscriptionId);
    assertThat(deliveries).isEqualTo(2);
    JsonNode deadLetters = getJson("/api/dead-letter-events?organizationId=" + org.id() + "&replayed=true",
        owner.token());
    assertThat(deadLetters.size()).isEqualTo(1);
  }

  @Test
  void crossOrganizationSubscriptionAccessIsNotFound() throws Exception {
    Account owner = register("isoa");
    Org org = createOrg(owner, "甲组织");
    UUID subscriptionId = UUID.fromString(createSubscription(owner, org).path("id").asText());

    Account outsider = register("isob");
    Org otherOrg = createOrg(outsider, "乙组织");

    var denied = raw(patch("/api/webhook-subscriptions/" + subscriptionId + "?organizationId=" + otherOrg.id()),
        outsider.token(), Map.of("name", "越权改名"));
    assertThat(denied.getResponse().getStatus()).isEqualTo(404);
    assertThat(json(denied).path("error").path("code").asText()).isEqualTo("NOT_FOUND");

    assertThat(getJson("/api/webhook-deliveries?organizationId=" + otherOrg.id(), outsider.token())
        .path("total").asInt()).isZero();
    assertThat(getJson("/api/integration/statistics?organizationId=" + org.id(), owner.token())
        .path("subscriptions").asInt()).isEqualTo(1);
  }
}
