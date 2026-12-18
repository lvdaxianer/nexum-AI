package com.nexum.workos.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * 集成测试基座：真实 PostgreSQL + 完整 Spring MVC 栈（含鉴权拦截器）。
 * 不使用 H2 / mock，鉴权、SQL、事务与生产保持一致。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public abstract class ApiTestBase {
  private static final AtomicInteger SEQ = new AtomicInteger();
  private static final java.util.concurrent.atomic.AtomicBoolean BASELINE_READY =
      new java.util.concurrent.atomic.AtomicBoolean(false);
  private static final List<String> TABLES = new ArrayList<>();

  @Autowired protected MockMvc mvc;
  @Autowired protected ObjectMapper mapper;
  @Autowired protected JdbcTemplate jdbc;
  @Autowired protected javax.sql.DataSource dataSource;

  /**
   * 只清空业务数据，保留 Flyway 种子的平台角色、权限目录、系统配置与功能开关，
   * 保证测试数据隔离且不破坏 RBAC 基线。
   */
  private static final List<String> VOLATILE = List.of(
      "calendar_events", "calendars",
      "asset_relation", "configuration_item", "asset", "license", "certificate",
      "compliance_evidence", "risk_control", "risk",
      "postmortem", "problem", "incident_timeline", "incident", "deployment", "change_request", "release", "environment",
      "sla_event", "sla_policy", "support_ticket", "service_contract", "customer_contact", "customer_account",
      "knowledge_comment", "knowledge_page_version", "knowledge_page", "knowledge_space",
      "approval_action", "approval_node", "approval_instance", "request_ticket",
      "form_field", "form_version", "form_definition",
      "rate_card", "resource_allocation", "resource_capacity", "worklog_approval", "worklog",
      "goal_score", "goal_check_in", "key_result_update", "key_result", "goal", "okr_cycle",
      "webhook_delivery", "webhook_subscription", "search_index_task", "dead_letter_event", "inbox_event", "outbox_event",
      "oauth_application", "api_key",
      "task_tags", "task_dependencies", "task_watchers", "comments", "reminders", "notifications",
      "approval_records", "attachments", "export_jobs", "milestones",
      "idempotency_keys", "audit_logs", "job_executions", "password_reset_tokens", "organization_invitations", "tasks",
      "workflow_transitions",
      "workflow_states", "project_members", "projects", "workspace_members", "workspaces",
      "team_members", "teams", "department_members", "departments",
      "organization_members", "organizations", "user_roles", "user_sessions", "login_logs",
      "announcements", "tags", "users");

  /**
   * 测试库可能被历史运行清空过 Flyway 种子（permissions / 平台角色）。
   * V2 种子本身幂等（on conflict do nothing），缺失时重新灌入，保证 RBAC 基线与生产一致。
   */
  private void ensureBaselineSeed() {
    if (!BASELINE_READY.compareAndSet(false, true)) return;
    Integer permissionCount = jdbc.queryForObject("select count(*) from permissions", Integer.class);
    if (permissionCount == null || permissionCount == 0) {
      try (java.sql.Connection connection = dataSource.getConnection()) {
        ScriptUtils.executeSqlScript(connection, new ClassPathResource("db/migration/V2__seed_permissions.sql"));
      } catch (java.sql.SQLException e) {
        throw new IllegalStateException("恢复 RBAC 种子数据失败", e);
      }
    }
  }

  @BeforeEach
  void cleanDatabase() {
    ensureBaselineSeed();
    if (TABLES.isEmpty()) {
      List<String> existing = jdbc.queryForList(
          "select tablename from pg_tables where schemaname = 'public'", String.class);
      VOLATILE.stream().filter(existing::contains).forEach(TABLES::add);
    }
    jdbc.execute("truncate table " + String.join(", ", TABLES) + " restart identity cascade");
    jdbc.execute("""
        delete from role_inherits
         where role_id in (select id from roles where organization_id is not null)
            or inherits_role_id in (select id from roles where organization_id is not null)
        """);
    jdbc.execute("delete from role_permissions where role_id in (select id from roles where organization_id is not null)");
    jdbc.execute("delete from roles where organization_id is not null");
  }

  @AfterEach
  void nothing() {
    // 每个测试方法独立数据，无需额外清理
  }

  protected String unique(String prefix) {
    return prefix + System.nanoTime() % 1_000_000 + "_" + SEQ.incrementAndGet();
  }

  protected JsonNode json(MvcResult result) throws Exception {
    String body = utf8Body(result);
    return body.isBlank() ? mapper.nullNode() : mapper.readTree(body);
  }

  protected JsonNode data(MvcResult result) throws Exception {
    return json(result).path("data");
  }

  /** 发送请求并断言 HTTP 200，返回 data 节点 */
  protected JsonNode call(MockHttpServletRequestBuilder builder, String token, Object body) throws Exception {
    MockHttpServletRequestBuilder request = builder;
    if (token != null) request = request.header("Authorization", "Bearer " + token);
    if (body != null) request = request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
    MvcResult result = mvc.perform(request).andReturn();
    JsonNode root = json(result);
    if (result.getResponse().getStatus() != 200 || root.path("error").isObject() && !root.path("error").isNull()) {
      throw new AssertionError("请求失败 status=" + result.getResponse().getStatus() + " body=" + root);
    }
    return root.path("data");
  }

  protected MvcResult raw(MockHttpServletRequestBuilder builder, String token, Object body) throws Exception {
    MockHttpServletRequestBuilder request = builder;
    if (token != null) request = request.header("Authorization", "Bearer " + token);
    if (body != null) request = request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
    return mvc.perform(request).andReturn();
  }

  /**
   * MockMvc 默认以 ISO-8859-1 解码响应体（真实 HTTP 客户端按 UTF-8 解析 JSON），
   * 涉及中文断言时用本方法取原始字节按 UTF-8 解码，避免测试假失败。
   */
  protected String utf8Body(MvcResult result) throws Exception {
    return new String(result.getResponse().getContentAsByteArray(), java.nio.charset.StandardCharsets.UTF_8);
  }

  protected JsonNode getJson(String path, String token) throws Exception {
    return call(get(path), token, null);
  }

  protected JsonNode postJson(String path, String token, Object body) throws Exception {
    return call(post(path), token, body);
  }

  protected JsonNode putJson(String path, String token, Object body) throws Exception {
    return call(put(path), token, body);
  }

  protected JsonNode patchJson(String path, String token, Object body) throws Exception {
    return call(patch(path), token, body);
  }

  protected JsonNode deleteJson(String path, String token) throws Exception {
    return call(delete(path), token, null);
  }

  public record Account(UUID userId, String username, String token) {}

  protected Account register(String prefix) throws Exception {
    String username = unique(prefix);
    JsonNode data = postJson("/api/auth/register", null,
        Map.of("username", username, "email", username + "@test.dev", "password", "Passw0rd!", "nickname", prefix));
    return new Account(UUID.fromString(data.path("user").path("id").asText()), username, data.path("token").asText());
  }

  public record Org(UUID id, String code) {}

  protected Org createOrg(Account owner, String name) throws Exception {
    String code = unique("org").toLowerCase();
    JsonNode data = postJson("/api/organizations", owner.token(), Map.of("name", name, "code", code));
    return new Org(UUID.fromString(data.path("id").asText()), code);
  }

  protected UUID defaultWorkspace(Account owner, Org org) throws Exception {
    JsonNode list = getJson("/api/workspaces?organizationId=" + org.id(), owner.token());
    return UUID.fromString(list.get(0).path("id").asText());
  }

  protected UUID createProject(Account owner, Org org, String name) throws Exception {
    UUID workspaceId = defaultWorkspace(owner, org);
    JsonNode data = postJson("/api/projects?organizationId=" + org.id(), owner.token(), Map.of(
        "name", name, "code", unique("P").toUpperCase(), "workspaceId", workspaceId.toString()));
    return UUID.fromString(data.path("id").asText());
  }

  protected UUID createTask(Account owner, UUID projectId, String title) throws Exception {
    JsonNode data = postJson("/api/tasks?projectId=" + projectId, owner.token(), Map.of("title", title));
    return UUID.fromString(data.path("id").asText());
  }

  protected void invite(Account admin, Org org, Account target, String roleCode) throws Exception {
    postJson("/api/organizations/" + org.id() + "/members/invite", admin.token(),
        Map.of("identifier", target.username(), "roleCode", roleCode));
  }
}
