package com.nexum.workos.assetregistry;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.nexum.workos.support.ApiTestBase;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * 资产配置域集成测试：真实 PostgreSQL + 完整鉴权栈，覆盖台账、配置项、关系、许可证与证书。
 *
 * <p>用例重点验证 V22 约束在服务层的边界语义：
 * 1) 资产生命周期流转与配置项/关系链路；
 * 2) 生产环境依赖阻塞配置项删除（409 CONFLICT）；
 * 3) 许可证席位超配（QUOTA_EXCEEDED）；
 * 4) 跨组织按 ID 访问等价于不存在（404）；
 * 5) 关系自环与成环（CIRCULAR_REFERENCE）。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
class AssetRegistryTest extends ApiTestBase {

  private UUID createAsset(Account owner, Org org, String type) throws Exception {
    Map<String, Object> body = new HashMap<>();
    body.put("code", unique("AST").toUpperCase());
    body.put("name", "测试资产");
    body.put("type", type);
    body.put("vendor", "Nexum");
    body.put("purchasedAt", "2026-01-05");
    body.put("cost", 12000);
    body.put("confidentiality", "internal");
    body.put("tags", List.of("生产", "核心"));
    var data = postJson("/api/assets?organizationId=" + org.id(), owner.token(), body);
    return UUID.fromString(data.path("id").asText());
  }

  private UUID createCi(Account owner, Org org, String ciType, String environment, UUID assetId) throws Exception {
    Map<String, Object> body = new HashMap<>();
    body.put("ciKey", unique("CI").toUpperCase());
    body.put("name", "配置项-" + ciType);
    body.put("ciType", ciType);
    body.put("environment", environment);
    body.put("criticality", "high");
    if (assetId != null) body.put("assetId", assetId.toString());
    var data = postJson("/api/configuration-items?organizationId=" + org.id(), owner.token(), body);
    return UUID.fromString(data.path("id").asText());
  }

  private void relate(Account owner, Org org, UUID fromCi, UUID toCi, boolean expectSuccess) throws Exception {
    var result = raw(post("/api/configuration-items/" + fromCi + "/relations?organizationId=" + org.id()),
        owner.token(), Map.of("toConfigurationItemId", toCi.toString(), "relationType", "depends_on", "note", "运行依赖"));
    if (expectSuccess) {
      assertThat(result.getResponse().getStatus()).isEqualTo(200);
    }
  }

  @Test
  void assetLifecycleWithConfigurationItemAndRelation() throws Exception {
    Account owner = register("asset");
    Org org = createOrg(owner, "资产配置组织");

    UUID hostAsset = createAsset(owner, org, "hardware");
    var detail = getJson("/api/assets/" + hostAsset + "?organizationId=" + org.id(), owner.token());
    assertThat(detail.path("status").asText()).isEqualTo("procurement");

    // 状态流转：procurement → registered → in_use
    var registered = postJson("/api/assets/" + hostAsset + "/status?organizationId=" + org.id(), owner.token(),
        Map.of("status", "registered", "note", "到货登记"));
    assertThat(registered.path("status").asText()).isEqualTo("registered");
    var inUse = postJson("/api/assets/" + hostAsset + "/status?organizationId=" + org.id(), owner.token(),
        Map.of("status", "in_use", "note", "上线"));
    assertThat(inUse.path("status").asText()).isEqualTo("in_use");

    // 非法流转：archived 是终态，in_use → procurement 不允许
    var illegal = raw(post("/api/assets/" + hostAsset + "/status?organizationId=" + org.id()), owner.token(),
        Map.of("status", "procurement"));
    assertThat(illegal.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(illegal).path("error").path("code").asText()).isEqualTo("INVALID_STATE_TRANSITION");

    UUID dbAsset = createAsset(owner, org, "database");
    UUID hostCi = createCi(owner, org, "host", "production", hostAsset);
    UUID dbCi = createCi(owner, org, "database", "production", dbAsset);
    relate(owner, org, hostCi, dbCi, true);

    var relations = getJson("/api/configuration-items/" + hostCi + "/relations?organizationId=" + org.id(),
        owner.token());
    assertThat(relations).hasSize(1);
    assertThat(relations.get(0).path("relationType").asText()).isEqualTo("depends_on");
    assertThat(relations.get(0).path("fromAssetId").asText()).isEqualTo(hostAsset.toString());
    assertThat(relations.get(0).path("toAssetId").asText()).isEqualTo(dbAsset.toString());

    // 反向查询也能看到同一条关系
    var reverse = getJson("/api/configuration-items/" + dbCi + "/relations?organizationId=" + org.id(), owner.token());
    assertThat(reverse).hasSize(1);
    assertThat(reverse.get(0).path("fromAssetId").asText()).isEqualTo(hostAsset.toString());

    var page = getJson("/api/assets?organizationId=" + org.id(), owner.token());
    assertThat(page.path("total").asInt()).isEqualTo(2);
    var stats = getJson("/api/assets/statistics?organizationId=" + org.id(), owner.token());
    assertThat(stats.path("total").asInt()).isEqualTo(2);
    assertThat(stats.path("inUse").asInt()).isEqualTo(1);
  }

  @Test
  void productionDependencyBlocksConfigurationItemDeletion() throws Exception {
    Account owner = register("asset");
    Org org = createOrg(owner, "依赖阻塞组织");

    UUID serviceAsset = createAsset(owner, org, "software");
    UUID dbAsset = createAsset(owner, org, "database");
    UUID serviceCi = createCi(owner, org, "service", "production", serviceAsset);
    UUID dbCi = createCi(owner, org, "database", "production", dbAsset);
    // 生产服务依赖数据库资产
    relate(owner, org, serviceCi, dbCi, true);

    var blocked = raw(delete("/api/configuration-items/" + dbCi + "?organizationId=" + org.id()), owner.token(), null);
    assertThat(blocked.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(blocked).path("error").path("code").asText()).isEqualTo("CONFLICT");

    // 被依赖方受影响，依赖发起方仍可删除
    var allowed = raw(delete("/api/configuration-items/" + serviceCi + "?organizationId=" + org.id()), owner.token(), null);
    assertThat(allowed.getResponse().getStatus()).isEqualTo(200);

    // 删除后不可再读取（配置项列表不再包含它）
    var remaining = getJson("/api/configuration-items?organizationId=" + org.id(), owner.token());
    assertThat(remaining.path("total").asInt()).isEqualTo(1);
    var gone = raw(get("/api/configuration-items/" + serviceCi + "/relations?organizationId=" + org.id()),
        owner.token(), null);
    assertThat(gone.getResponse().getStatus()).isEqualTo(404);
    assertThat(json(gone).path("error").path("code").asText()).isEqualTo("NOT_FOUND");
  }

  @Test
  void licenseOverAllocationReturnsQuotaExceeded() throws Exception {
    Account owner = register("asset");
    Org org = createOrg(owner, "许可组织");
    Account second = register("asset2");
    invite(owner, org, second, "member");

    Map<String, Object> body = new HashMap<>();
    body.put("name", "JetBrains 全家桶");
    body.put("vendor", "JetBrains");
    body.put("totalSeats", 1);
    body.put("renewAt", "2027-01-01");
    var license = postJson("/api/licenses?organizationId=" + org.id(), owner.token(), body);
    UUID licenseId = UUID.fromString(license.path("id").asText());
    assertThat(license.path("usedSeats").asInt()).isZero();

    var first = postJson("/api/licenses/" + licenseId + "/assign?organizationId=" + org.id(), owner.token(),
        Map.of("userId", owner.userId().toString()));
    assertThat(first.path("usedSeats").asInt()).isEqualTo(1);

    // 第二个成员超出 1 个席位 → QUOTA_EXCEEDED
    var overflow = raw(post("/api/licenses/" + licenseId + "/assign?organizationId=" + org.id()), owner.token(),
        Map.of("userId", second.userId().toString()));
    assertThat(overflow.getResponse().getStatus()).isEqualTo(429);
    assertThat(json(overflow).path("error").path("code").asText()).isEqualTo("QUOTA_EXCEEDED");

    // 超配不改变席位计数
    var licenses = getJson("/api/licenses?organizationId=" + org.id(), owner.token());
    assertThat(licenses).hasSize(1);
    assertThat(licenses.get(0).path("usedSeats").asInt()).isEqualTo(1);
  }

  @Test
  void crossOrganizationAssetReadReturnsNotFound() throws Exception {
    Account owner = register("asset");
    Org orgA = createOrg(owner, "甲组织");
    Org orgB = createOrg(owner, "乙组织");
    UUID asset = createAsset(owner, orgA, "cloud");

    // 同一用户用另一个组织边界读取 → 等价于不存在
    var cross = raw(get("/api/assets/" + asset + "?organizationId=" + orgB.id()), owner.token(), null);
    assertThat(cross.getResponse().getStatus()).isEqualTo(404);
    assertThat(json(cross).path("error").path("code").asText()).isEqualTo("NOT_FOUND");

    // 归属组织内可正常读取
    var own = getJson("/api/assets/" + asset + "?organizationId=" + orgA.id(), owner.token());
    assertThat(own.path("type").asText()).isEqualTo("cloud");

    // 乙组织资产列表不包含甲组织资产
    var pageB = getJson("/api/assets?organizationId=" + orgB.id(), owner.token());
    assertThat(pageB.path("total").asInt()).isZero();
  }

  @Test
  void selfLoopAndCycleRelationsReturnCircularReference() throws Exception {
    Account owner = register("asset");
    Org org = createOrg(owner, "关系环检测组织");
    UUID assetA = createAsset(owner, org, "service_account");
    UUID assetB = createAsset(owner, org, "service_account");
    UUID ciA = createCi(owner, org, "application", "production", assetA);
    UUID ciB = createCi(owner, org, "application", "production", assetB);

    // 自环
    var self = raw(post("/api/configuration-items/" + ciA + "/relations?organizationId=" + org.id()),
        owner.token(), Map.of("toConfigurationItemId", ciA.toString(), "relationType", "depends_on"));
    assertThat(self.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(self).path("error").path("code").asText()).isEqualTo("CIRCULAR_REFERENCE");

    // A → B 合法
    relate(owner, org, ciA, ciB, true);

    // B → A 会成环
    var cycle = raw(post("/api/configuration-items/" + ciB + "/relations?organizationId=" + org.id()),
        owner.token(), Map.of("toConfigurationItemId", ciA.toString(), "relationType", "depends_on"));
    assertThat(cycle.getResponse().getStatus()).isEqualTo(409);
    assertThat(json(cycle).path("error").path("code").asText()).isEqualTo("CIRCULAR_REFERENCE");

    // 环未被写入：A 只有一条关系
    var relations = getJson("/api/configuration-items/" + ciA + "/relations?organizationId=" + org.id(),
        owner.token());
    assertThat(relations).hasSize(1);
  }
}
