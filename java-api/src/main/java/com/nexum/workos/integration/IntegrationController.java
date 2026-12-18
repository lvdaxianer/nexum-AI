package com.nexum.workos.integration;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.AuthInterceptor;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 集成平台 REST 接口：OAuth 应用、API Key、Webhook 订阅与投递、死信重放、集成统计。
 *
 * <p>组织边界统一通过 query 参数 organizationId 传入并在服务层校验；创建与轮换类接口的明文密钥
 * 只在本次响应中出现（clientSecret / secret），查询接口仅返回前缀。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-17
 */
@RestController
@RequestMapping("/api")
public class IntegrationController {
  private final IntegrationService integration;

  public IntegrationController(IntegrationService integration) {
    this.integration = integration;
  }

  public record OAuthApplicationRequest(String name, List<String> scopes, List<String> redirectUris, String status) {}

  public record ApiKeyRequest(String name, List<String> scopes, Instant expiresAt) {}

  public record WebhookSubscriptionRequest(String name, String targetUrl, List<String> eventTypes, String status,
      Integer timeoutMs, Integer maxAttempts) {}

  @PostMapping("/oauth-applications")
  public ApiResponse<Map<String, Object>> createOAuthApplication(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody OAuthApplicationRequest request) {
    return ApiResponse.ok(integration.createOAuthApplication(user, organizationId, request.name(),
        request.scopes(), request.redirectUris(), request.status()));
  }

  @GetMapping("/oauth-applications")
  public ApiResponse<List<Map<String, Object>>> listOAuthApplications(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(integration.listOAuthApplications(user, organizationId));
  }

  @PostMapping("/oauth-applications/{id}/rotate-secret")
  public ApiResponse<Map<String, Object>> rotateOAuthSecret(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(integration.rotateOAuthSecret(user, organizationId, id));
  }

  @PostMapping("/api-keys")
  public ApiResponse<Map<String, Object>> createApiKey(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody ApiKeyRequest request) {
    return ApiResponse.ok(integration.createApiKey(user, organizationId, request.name(), request.scopes(),
        request.expiresAt()));
  }

  @GetMapping("/api-keys")
  public ApiResponse<List<Map<String, Object>>> listApiKeys(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(integration.listApiKeys(user, organizationId));
  }

  @DeleteMapping("/api-keys/{id}")
  public ApiResponse<Map<String, Object>> revokeApiKey(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(integration.revokeApiKey(user, organizationId, id));
  }

  @PostMapping("/webhook-subscriptions")
  public ApiResponse<Map<String, Object>> createWebhookSubscription(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody WebhookSubscriptionRequest request) {
    return ApiResponse.ok(integration.createWebhookSubscription(user, organizationId, request.name(),
        request.targetUrl(), request.eventTypes(), request.timeoutMs(), request.maxAttempts()));
  }

  @GetMapping("/webhook-subscriptions")
  public ApiResponse<List<Map<String, Object>>> listWebhookSubscriptions(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(integration.listWebhookSubscriptions(user, organizationId));
  }

  @PatchMapping("/webhook-subscriptions/{id}")
  public ApiResponse<Map<String, Object>> updateWebhookSubscription(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody WebhookSubscriptionRequest request) {
    return ApiResponse.ok(integration.updateWebhookSubscription(user, organizationId, id, request.name(),
        request.targetUrl(), request.eventTypes(), request.status(), request.timeoutMs(), request.maxAttempts()));
  }

  @DeleteMapping("/webhook-subscriptions/{id}")
  public ApiResponse<Map<String, Object>> deleteWebhookSubscription(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(integration.deleteWebhookSubscription(user, organizationId, id));
  }

  @GetMapping("/webhook-deliveries")
  public ApiResponse<PageResult<Map<String, Object>>> listWebhookDeliveries(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) UUID subscriptionId, @RequestParam(required = false) String status,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(integration.listWebhookDeliveries(user, organizationId, subscriptionId, status, page, size));
  }

  @PostMapping("/webhook-deliveries/{id}/retry")
  public ApiResponse<Map<String, Object>> retryWebhookDelivery(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(integration.retryWebhookDelivery(user, organizationId, id));
  }

  @GetMapping("/dead-letter-events")
  public ApiResponse<List<Map<String, Object>>> listDeadLetterEvents(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) UUID subscriptionId, @RequestParam(required = false) Boolean replayed) {
    return ApiResponse.ok(integration.listDeadLetterEvents(user, organizationId, subscriptionId, replayed));
  }

  @PostMapping("/dead-letter-events/{id}/replay")
  public ApiResponse<Map<String, Object>> replayDeadLetterEvent(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(integration.replayDeadLetterEvent(user, organizationId, id));
  }

  @GetMapping("/integration/statistics")
  public ApiResponse<Map<String, Object>> statistics(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(integration.statistics(user, organizationId));
  }
}
