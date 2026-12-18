package com.nexum.workos.assetregistry;

import com.nexum.workos.assetregistry.AssetRegistryService.AssetInput;
import com.nexum.workos.assetregistry.AssetRegistryService.CertificateInput;
import com.nexum.workos.assetregistry.AssetRegistryService.CiInput;
import com.nexum.workos.assetregistry.AssetRegistryService.LicenseInput;
import com.nexum.workos.assetregistry.AssetRegistryService.RelationInput;
import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.AuthInterceptor;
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
 * 资产配置域 REST 接口：资产、配置项与关系、许可证、证书与统计。
 *
 * <p>组织维度统一用 query 参数 organizationId 传入，权限在服务层校验：
 * 读操作需要 asset.view，写操作需要 asset.manage。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@RestController
@RequestMapping("/api")
public class AssetRegistryController {
  private final AssetRegistryService assets;

  public AssetRegistryController(AssetRegistryService assets) {
    this.assets = assets;
  }

  public record AssetStatusRequest(String status, String note) {}

  public record LicenseAssignRequest(UUID userId) {}

  /* ===== 资产 ===== */

  @PostMapping("/assets")
  public ApiResponse<Map<String, Object>> createAsset(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody AssetInput request) {
    return ApiResponse.ok(assets.createAsset(user, organizationId, request));
  }

  @GetMapping("/assets")
  public ApiResponse<PageResult<Map<String, Object>>> listAssets(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) String type, @RequestParam(required = false) String status,
      @RequestParam(required = false) UUID ownerId,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(assets.listAssets(user, organizationId, type, status, ownerId, page, size));
  }

  @GetMapping("/assets/statistics")
  public ApiResponse<Map<String, Object>> statistics(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(assets.statistics(user, organizationId));
  }

  @GetMapping("/assets/{id}")
  public ApiResponse<Map<String, Object>> assetDetail(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(assets.assetDetail(user, organizationId, id));
  }

  @PatchMapping("/assets/{id}")
  public ApiResponse<Map<String, Object>> updateAsset(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(assets.updateAsset(user, organizationId, id, patch));
  }

  @PostMapping("/assets/{id}/status")
  public ApiResponse<Map<String, Object>> updateAssetStatus(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody AssetStatusRequest request) {
    return ApiResponse.ok(assets.updateAssetStatus(user, organizationId, id, request.status(), request.note()));
  }

  /* ===== 配置项与关系 ===== */

  @PostMapping("/configuration-items")
  public ApiResponse<Map<String, Object>> createConfigurationItem(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody CiInput request) {
    return ApiResponse.ok(assets.createConfigurationItem(user, organizationId, request));
  }

  @GetMapping("/configuration-items")
  public ApiResponse<PageResult<Map<String, Object>>> listConfigurationItems(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) String ciType, @RequestParam(required = false) String environment,
      @RequestParam(required = false) String status,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(assets.listConfigurationItems(user, organizationId, ciType, environment, status, page, size));
  }

  @PostMapping("/configuration-items/{id}/relations")
  public ApiResponse<Map<String, Object>> createRelation(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody RelationInput request) {
    return ApiResponse.ok(assets.createRelation(user, organizationId, id, request));
  }

  @GetMapping("/configuration-items/{id}/relations")
  public ApiResponse<List<Map<String, Object>>> listRelations(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(assets.listRelations(user, organizationId, id));
  }

  @DeleteMapping("/configuration-items/{id}")
  public ApiResponse<Void> deleteConfigurationItem(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    assets.deleteConfigurationItem(user, organizationId, id);
    return ApiResponse.ok();
  }

  /* ===== 许可证 ===== */

  @PostMapping("/licenses")
  public ApiResponse<Map<String, Object>> createLicense(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody LicenseInput request) {
    return ApiResponse.ok(assets.createLicense(user, organizationId, request));
  }

  @GetMapping("/licenses")
  public ApiResponse<List<Map<String, Object>>> listLicenses(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) String status) {
    return ApiResponse.ok(assets.listLicenses(user, organizationId, status));
  }

  @PostMapping("/licenses/{id}/assign")
  public ApiResponse<Map<String, Object>> assignLicense(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody LicenseAssignRequest request) {
    return ApiResponse.ok(assets.assignLicense(user, organizationId, id, request.userId()));
  }

  /* ===== 证书 ===== */

  @PostMapping("/certificates")
  public ApiResponse<Map<String, Object>> createCertificate(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody CertificateInput request) {
    return ApiResponse.ok(assets.createCertificate(user, organizationId, request));
  }

  @GetMapping("/certificates")
  public ApiResponse<List<Map<String, Object>>> listCertificates(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) Integer expiringInDays, @RequestParam(required = false) String status) {
    return ApiResponse.ok(assets.listCertificates(user, organizationId, expiringInDays, status));
  }
}
