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
 * 集成平台 REST 接口：OAuth 应用、API Key、Webhook 订阅与投递、死信重放与统计。
 *
 * <p>组织上下文统一通过 query param {@code organizationId} 传入。读接口需要 organization.view，
 * 写接口需要 organization.manage_settings；密钥明文只在创建或轮换响应中出现一次。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@RestController
@RequestMapping("/api")
public class IntegrationController {
  private final IntegrationService integration;

  public IntegrationController(IntegrationService integration) {
    this.integration = integration;
  }

  /** OAuth 应用创建请求。 */
  public record ApplicationRequest(String name, List<String> scopes, List<String> redirectUris) {}

  /** API Key 创建请求。 */
  public record ApiKeyRequest(String name, List<String> scopes, Instant expiresAt) {}

  /** Webhook 订阅创建请求。 */
  public record SubscriptionRequest(String name, String targetUrl, List<String> eventTypes, Integer timeoutMs,
      Integer maxAttempts) {}

  @PostMapping("/oauth-applications")
  public ApiResponse<Map<String, Object>> createApplication(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody ApplicationRequest request) {
    return ApiResponse.ok(integration.createApplication(user, organizationId, request.name(),
        csv(request.scopes()), csv(request.redirectUris())));
  }

  @GetMapping("/oauth-applications")
  public ApiResponse<List<Map<String, Object>>> listApplications(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(integration.listApplications(user, organizationId));
  }

  @PostMapping("/oauth-applications/{id}/rotate-secret")
  public ApiResponse<Map<String, Object>> rotateSecret(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(integration.rotateSecret(user, organizationId, id));
  }

  @PostMapping("/api-keys")
  public ApiResponse<Map<String, Object>> createApiKey(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody ApiKeyRequest request) {
    return ApiResponse.ok(integration.createApiKey(user, organizationId, request.name(), csv(request.scopes()),
        request.expiresAt()));
  }

  @GetMapping("/api-keys")
  public ApiResponse<List<Map<String, Object>>> listApiKeys(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(integration.listApiKeys(user, organizationId));
  }

  @DeleteMapping("/api-keys/{id}")
  public ApiResponse<Void> revokeApiKey(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id) {
    integration.revokeApiKey(user, organizationId, id);
    return ApiResponse.ok();
  }

  @PostMapping("/webhook-subscriptions")
  public ApiResponse<Map<String, Object>> createSubscription(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody SubscriptionRequest request) {
    return ApiResponse.ok(integration.createSubscription(user, organizationId, request.name(), request.targetUrl(),
        csv(request.eventTypes()), request.timeoutMs(), request.maxAttempts()));
  }

  @GetMapping("/webhook-subscriptions")
  public ApiResponse<List<Map<String, Object>>> listSubscriptions(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(integration.listSubscriptions(user, organizationId));
  }

  @PatchMapping("/webhook-subscriptions/{id}")
  public ApiResponse<Map<String, Object>> updateSubscription(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(integration.updateSubscription(user, organizationId, id, patch));
  }

  @DeleteMapping("/webhook-subscriptions/{id}")
  public ApiResponse<Void> deleteSubscription(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @PathVariable UUID id) {
    integration.deleteSubscription(user, organizationId, id);
    return ApiResponse.ok();
  }

  @GetMapping("/webhook-deliveries")
  public ApiResponse<PageResult<Map<String, Object>>> listDeliveries(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) UUID subscriptionId, @RequestParam(required = false) String status,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(integration.listDeliveries(user, organizationId, subscriptionId, status, page, size));
  }

  @PostMapping("/webhook-deliveries/{id}/retry")
  public ApiResponse<Map<String, Object>> retryDelivery(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(integration.retryDelivery(user, organizationId, id));
  }

  @GetMapping("/dead-letter-events")
  public ApiResponse<List<Map<String, Object>>> listDeadLetters(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) UUID subscriptionId, @RequestParam(required = false) Boolean replayed) {
    return ApiResponse.ok(integration.listDeadLetters(user, organizationId, subscriptionId, replayed));
  }

  @PostMapping("/dead-letter-events/{id}/replay")
  public ApiResponse<Map<String, Object>> replayDeadLetter(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(integration.replayDeadLetter(user, organizationId, id));
  }

  @GetMapping("/integration/statistics")
  public ApiResponse<Map<String, Object>> statistics(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(integration.statistics(user, organizationId));
  }

  /**
   * 把字符串列表转换成逗号分隔文本，null 返回 null。
   *
   * @param values 字符串列表
   * @return 逗号分隔文本
   */
  private static String csv(List<String> values) {
    return values == null ? null : String.join(",", values);
  }
}
