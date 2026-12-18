package com.nexum.workos.servicedesk;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.Perm;
import com.nexum.workos.service.AuditService;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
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
 * 客户服务台领域服务：客户账户、联系人、服务合同、SLA 策略、工单与 SLA 事件。
 *
 * <p>所有读写都强制 organization_id 边界，跨组织按 ID 访问一律返回 404；工单截止时间由
 * {@link SlaCalendar} 按策略日历推进，SLA 事件以 dedupe_key 幂等落库；进入 waiting_customer
 * 暂停计时，离开时累计 paused_seconds 并顺延待决截止时间。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@Service
public class TicketService {
  private static final Map<String, Set<String>> TICKET_TRANSITIONS = Map.ofEntries(
      Map.entry("new", Set.of("assigned")),
      Map.entry("assigned", Set.of("in_progress")),
      Map.entry("in_progress", Set.of("waiting_customer", "waiting_internal", "resolved")),
      Map.entry("waiting_customer", Set.of("in_progress", "resolved")),
      Map.entry("waiting_internal", Set.of("in_progress", "resolved")),
      Map.entry("resolved", Set.of("closed", "reopened")),
      Map.entry("reopened", Set.of("in_progress")),
      Map.entry("closed", Set.of()));

  private static final Set<String> TICKET_STATUSES = Set.of("new", "assigned", "in_progress", "waiting_customer",
      "waiting_internal", "resolved", "reopened", "closed");
  private static final Set<String> PRIORITIES = Set.of("low", "medium", "high", "urgent");
  private static final Set<String> CUSTOMER_STATUSES = Set.of("active", "inactive", "churned");
  private static final Set<String> CONTRACT_STATUSES = Set.of("draft", "active", "expired", "terminated");

  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;
  private final ObjectMapper json;

  public TicketService(NamedParameterJdbcTemplate jdbc, AuditService audit, ObjectMapper json) {
    this.jdbc = jdbc;
    this.audit = audit;
    this.json = json;
  }

  /* ===================== 客户账户 ===================== */

  @Transactional
  public Map<String, Object> createCustomer(CurrentUser user, UUID orgId, String name, String code, String industry,
      Integer healthScore, UUID ownerId, String status) {
    user.require(orgId, Perm.TICKET_CREATE);
    if (name == null || name.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "客户名称不能为空");
    if (code == null || code.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "客户编码不能为空");
    if (healthScore != null && (healthScore < 0 || healthScore > 100)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "健康分必须在 0-100 之间");
    }
    provideMember(orgId, ownerId);
    UUID id;
    try {
      id = jdbc.queryForObject("""
          insert into customer_account (organization_id, name, code, industry, health_score, status, owner_id, created_by)
          values (:orgId, :name, :code, :industry, :healthScore, :status, :ownerId, :userId)
          returning id
          """, params("orgId", orgId, "name", name.trim(), "code", code.trim(), "industry", industry,
          "healthScore", healthScore == null ? 80 : healthScore,
          "status", normalize(CUSTOMER_STATUSES, status, "active", "客户状态"),
          "ownerId", ownerId, "userId", user.id()), UUID.class);
    } catch (DuplicateKeyException ex) {
      throw new ApiException(ErrorCode.DUPLICATE, "客户编码已存在");
    }
    audit.log(orgId, user, "service_desk", "customer.create", "customer_account", id, "success");
    return customerDetail(user, orgId, id);
  }

  public PageResult<Map<String, Object>> listCustomers(CurrentUser user, UUID orgId, String keyword, int page,
      int size) {
    user.require(orgId, Perm.TICKET_VIEW);
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), 100);
    Map<String, Object> params = params("orgId", orgId,
        "keyword", keyword == null || keyword.isBlank() ? null : "%" + keyword.trim().toLowerCase() + "%");
    String where = """
        where c.organization_id = :orgId and c.deleted_at is null
          and (cast(:keyword as varchar) is null
               or lower(c.name) like cast(:keyword as varchar) or lower(c.code) like cast(:keyword as varchar))
        """;
    Long total = jdbc.queryForObject("select count(*) from customer_account c " + where, params, Long.class);
    params.put("limit", safeSize);
    params.put("offset", safePage * safeSize);
    List<Map<String, Object>> items = jdbc.queryForList("""
        select c.id, c.name, c.code, c.industry, c.health_score as "healthScore", c.status,
               c.owner_id as "ownerId", u.nickname as "ownerName", c.version,
               (select count(*) from support_ticket t
                 where t.customer_id = c.id and t.deleted_at is null) as "ticketCount"
          from customer_account c left join users u on u.id = c.owner_id
        """ + where + " order by c.created_at desc limit :limit offset :offset", params);
    return PageResult.of(items, total == null ? 0 : total, safePage, safeSize);
  }

  public Map<String, Object> customerDetail(CurrentUser user, UUID orgId, UUID customerId) {
    user.require(orgId, Perm.TICKET_VIEW);
    Map<String, Object> customer = customer(orgId, customerId);
    customer.put("contacts", contacts(orgId, customerId));
    customer.put("contracts", contracts(orgId, customerId));
    return customer;
  }

  @Transactional
  public Map<String, Object> updateCustomer(CurrentUser user, UUID orgId, UUID customerId,
      Map<String, Object> patch) {
    user.require(orgId, Perm.TICKET_UPDATE);
    Map<String, Object> customer = customer(orgId, customerId);
    Map<String, Object> updates = new LinkedHashMap<>();
    if (patch.containsKey("name")) {
      String name = patch.get("name") == null ? "" : String.valueOf(patch.get("name")).trim();
      if (name.isEmpty()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "客户名称不能为空");
      updates.put("name", name);
    }
    if (patch.containsKey("industry")) updates.put("industry", patch.get("industry"));
    if (patch.containsKey("status")) {
      updates.put("status", normalize(CUSTOMER_STATUSES, patch.get("status"), "active", "客户状态"));
    }
    if (patch.containsKey("healthScore")) {
      int score = intOf(patch.get("healthScore"));
      if (score < 0 || score > 100) throw new ApiException(ErrorCode.VALIDATION_FAILED, "健康分必须在 0-100 之间");
      updates.put("health_score", score);
    }
    if (patch.containsKey("ownerId")) {
      UUID ownerId = toUuid(patch.get("ownerId"));
      provideMember(orgId, ownerId);
      updates.put("owner_id", ownerId);
    }
    if (updates.isEmpty()) return customerDetail(user, orgId, customerId);
    List<String> sets = new ArrayList<>();
    updates.forEach((column, value) -> sets.add(column + " = :" + column));
    Map<String, Object> params = new HashMap<>(updates);
    params.put("id", customerId);
    params.put("orgId", orgId);
    params.put("version", patch.get("version") == null ? customer.get("version") : toLong(patch.get("version")));
    sets.add("updated_at = now()");
    sets.add("version = version + 1");
    int changed = jdbc.update("update customer_account set " + String.join(", ", sets)
        + " where id = :id and organization_id = :orgId and deleted_at is null and version = :version", params);
    if (changed == 0) throw new ApiException(ErrorCode.CONFLICT, "客户已被其他操作修改，请刷新后重试");
    audit.log(orgId, user, "service_desk", "customer.update", "customer_account", customerId, "success");
    return customerDetail(user, orgId, customerId);
  }

  @Transactional
  public Map<String, Object> addContact(CurrentUser user, UUID orgId, UUID customerId, String name, String email,
      String phone, String title, Boolean primary, Boolean portalEnabled) {
    user.require(orgId, Perm.TICKET_UPDATE);
    customer(orgId, customerId);
    if (name == null || name.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "联系人姓名不能为空");
    boolean isPrimary = Boolean.TRUE.equals(primary);
    if (isPrimary) {
      jdbc.update("""
          update customer_contact set is_primary = false, updated_at = now(), version = version + 1
           where organization_id = :orgId and customer_id = :customerId and is_primary and deleted_at is null
          """, params("orgId", orgId, "customerId", customerId));
    }
    UUID id = jdbc.queryForObject("""
        insert into customer_contact (organization_id, customer_id, name, email, phone, title, is_primary,
                                      portal_enabled, created_by)
        values (:orgId, :customerId, :name, :email, :phone, :title, :primary, :portalEnabled, :userId)
        returning id
        """, params("orgId", orgId, "customerId", customerId, "name", name.trim(), "email", email, "phone", phone,
        "title", title, "primary", isPrimary, "portalEnabled", Boolean.TRUE.equals(portalEnabled),
        "userId", user.id()), UUID.class);
    audit.log(orgId, user, "service_desk", "customer.contact.create", "customer_contact", id, "success");
    return contact(orgId, customerId, id);
  }

  public List<Map<String, Object>> listContacts(CurrentUser user, UUID orgId, UUID customerId) {
    user.require(orgId, Perm.TICKET_VIEW);
    customer(orgId, customerId);
    return contacts(orgId, customerId);
  }

  /* ===================== 服务合同 ===================== */

  @Transactional
  public Map<String, Object> createContract(CurrentUser user, UUID orgId, UUID customerId, String contractNo,
      String level, LocalDate startDate, LocalDate endDate, Integer responseMinutes, Integer resolveMinutes,
      String status) {
    user.require(orgId, Perm.TICKET_CREATE);
    customer(orgId, customerId);
    if (contractNo == null || contractNo.isBlank()) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "合同编号不能为空");
    }
    if (startDate != null && endDate != null && endDate.isBefore(startDate)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "合同结束日期不能早于开始日期");
    }
    int response = responseMinutes == null ? 240 : responseMinutes;
    int resolve = resolveMinutes == null ? 2880 : resolveMinutes;
    if (response <= 0 || resolve <= 0) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "响应与解决时限必须大于 0 分钟");
    }
    UUID id;
    try {
      id = jdbc.queryForObject("""
          insert into service_contract (organization_id, customer_id, contract_no, level, start_date, end_date,
                                        response_minutes, resolve_minutes, status, created_by)
          values (:orgId, :customerId, :contractNo, :level, :startDate, :endDate, :response, :resolve, :status, :userId)
          returning id
          """, params("orgId", orgId, "customerId", customerId, "contractNo", contractNo.trim(),
          "level", level == null || level.isBlank() ? "standard" : level.trim(), "startDate", startDate,
          "endDate", endDate, "response", response, "resolve", resolve,
          "status", normalize(CONTRACT_STATUSES, status, "active", "合同状态"), "userId", user.id()), UUID.class);
    } catch (DuplicateKeyException ex) {
      throw new ApiException(ErrorCode.DUPLICATE, "合同编号已存在");
    }
    audit.log(orgId, user, "service_desk", "contract.create", "service_contract", id, "success");
    return jdbc.queryForMap("""
        select id, customer_id as "customerId", contract_no as "contractNo", level,
               start_date as "startDate", end_date as "endDate", response_minutes as "responseMinutes",
               resolve_minutes as "resolveMinutes", status, version, created_at as "createdAt"
          from service_contract where id = :id and organization_id = :orgId
        """, params("id", id, "orgId", orgId));
  }

  public List<Map<String, Object>> listContracts(CurrentUser user, UUID orgId, UUID customerId) {
    user.require(orgId, Perm.TICKET_VIEW);
    if (customerId != null) customer(orgId, customerId);
    return contracts(orgId, customerId);
  }

  /* ===================== SLA 策略 ===================== */

  @Transactional
  public Map<String, Object> createSlaPolicy(CurrentUser user, UUID orgId, String name, String priority,
      Integer responseMinutes, Integer resolveMinutes, Object calendar, Boolean enabled) {
    user.require(orgId, Perm.TICKET_CREATE);
    if (name == null || name.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "SLA 策略名称不能为空");
    String prio = normalize(PRIORITIES, priority, "medium", "SLA 优先级");
    int response = responseMinutes == null ? 240 : responseMinutes;
    int resolve = resolveMinutes == null ? 2880 : resolveMinutes;
    if (response <= 0 || resolve <= 0) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "SLA 响应与解决时限必须大于 0 分钟");
    }
    String raw;
    try {
      raw = calendar == null ? null : json.writeValueAsString(calendar);
    } catch (JsonProcessingException ex) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "SLA 日历无法序列化");
    }
    String normalized = SlaCalendar.parse(json, raw).normalizedJson(json);
    UUID id = jdbc.queryForObject("""
        insert into sla_policy (organization_id, name, priority, response_minutes, resolve_minutes, calendar,
                                enabled, created_by)
        values (:orgId, :name, :priority, :response, :resolve, cast(:calendar as jsonb), :enabled, :userId)
        returning id
        """, params("orgId", orgId, "name", name.trim(), "priority", prio, "response", response, "resolve", resolve,
        "calendar", normalized, "enabled", enabled == null || enabled, "userId", user.id()), UUID.class);
    audit.log(orgId, user, "service_desk", "sla_policy.create", "sla_policy", id, "success");
    return slaPolicy(orgId, id);
  }

  public List<Map<String, Object>> listSlaPolicies(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.TICKET_VIEW);
    return jdbc.queryForList("""
        select id, name, priority, response_minutes as "responseMinutes", resolve_minutes as "resolveMinutes",
               calendar::text as calendar, enabled, version, created_at as "createdAt"
          from sla_policy where organization_id = :orgId and deleted_at is null
         order by priority, created_at desc
        """, params("orgId", orgId));
  }

  /* ===================== 工单 ===================== */

  @Transactional
  public Map<String, Object> createTicket(CurrentUser user, UUID orgId, String title, String description,
      UUID customerId, UUID contactId, String source, String type, String priority, UUID assigneeId, String queue) {
    user.require(orgId, Perm.TICKET_CREATE);
    if (title == null || title.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "工单标题不能为空");
    String prio = normalize(PRIORITIES, priority, "medium", "工单优先级");
    if (customerId != null) customer(orgId, customerId);
    if (contactId != null) contact(orgId, customerId, contactId);
    provideMember(orgId, assigneeId);
    Map<String, Object> policy = matchPolicy(orgId, prio);

    UUID ticketId = null;
    for (int attempt = 0; attempt < 2 && ticketId == null; attempt++) {
      String number = nextNumber(orgId, attempt);
      try {
        ticketId = jdbc.queryForObject("""
            insert into support_ticket (organization_id, number, title, description, customer_id, contact_id,
                                        source, type, priority, status, assignee_id, queue, sla_policy_id, created_by)
            values (:orgId, :number, :title, :description, :customerId, :contactId, :source, :type, :priority,
                    :status, :assigneeId, :queue, :policyId, :userId)
            returning id
            """, params("orgId", orgId, "number", number, "title", title.trim(), "description", description,
            "customerId", customerId, "contactId", contactId,
            "source", source == null || source.isBlank() ? "portal" : source.trim(),
            "type", type == null || type.isBlank() ? "question" : type.trim(),
            "priority", prio, "status", assigneeId == null ? "new" : "assigned", "assigneeId", assigneeId,
            "queue", queue, "policyId", policy == null ? null : policy.get("id"), "userId", user.id()), UUID.class);
      } catch (DuplicateKeyException ex) {
        if (attempt == 1) throw new ApiException(ErrorCode.CONFLICT, "工单编号生成冲突，请重试");
      }
    }
    if (ticketId == null) throw new ApiException(ErrorCode.CONFLICT, "工单创建失败，请重试");
    applySla(orgId, user, ticketId, policy, Instant.now());
    audit.log(orgId, user, "service_desk", "ticket.create", "support_ticket", ticketId, "success");
    return ticketDetail(user, orgId, ticketId);
  }

  public PageResult<Map<String, Object>> listTickets(CurrentUser user, UUID orgId, String status, String priority,
      UUID assigneeId, UUID customerId, int page, int size) {
    user.require(orgId, Perm.TICKET_VIEW);
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), 100);
    Map<String, Object> params = params("orgId", orgId, "status", blankToNull(status),
        "priority", blankToNull(priority), "assigneeId", assigneeId, "customerId", customerId);
    String where = """
        where t.organization_id = :orgId and t.deleted_at is null
          and (cast(:status as varchar) is null or t.status = cast(:status as varchar))
          and (cast(:priority as varchar) is null or t.priority = cast(:priority as varchar))
          and (cast(:assigneeId as uuid) is null or t.assignee_id = cast(:assigneeId as uuid))
          and (cast(:customerId as uuid) is null or t.customer_id = cast(:customerId as uuid))
        """;
    Long total = jdbc.queryForObject("select count(*) from support_ticket t " + where, params, Long.class);
    params.put("limit", safeSize);
    params.put("offset", safePage * safeSize);
    List<Map<String, Object>> items = jdbc.queryForList("""
        select t.id, t.number, t.title, t.priority, t.status, t.type, t.source, t.queue,
               t.customer_id as "customerId", c.name as "customerName",
               t.assignee_id as "assigneeId", u.nickname as "assigneeName",
               t.first_response_at as "firstResponseAt", t.resolved_at as "resolvedAt", t.closed_at as "closedAt",
               t.paused_seconds as "pausedSeconds", t.version, t.created_at as "createdAt",
               (select min(e.due_at) from sla_event e
                 where e.ticket_id = t.id and e.state = 'pending' and e.due_at is not null
                   and e.deleted_at is null) as "nextDueAt"
          from support_ticket t
          left join customer_account c on c.id = t.customer_id
          left join users u on u.id = t.assignee_id
        """ + where + " order by t.created_at desc limit :limit offset :offset", params);
    return PageResult.of(items, total == null ? 0 : total, safePage, safeSize);
  }

  public Map<String, Object> ticketDetail(CurrentUser user, UUID orgId, UUID ticketId) {
    user.require(orgId, Perm.TICKET_VIEW);
    return ticketDetail(orgId, ticketId);
  }

  @Transactional
  public Map<String, Object> updateTicket(CurrentUser user, UUID orgId, UUID ticketId, Map<String, Object> patch) {
    user.require(orgId, Perm.TICKET_UPDATE);
    Map<String, Object> ticket = ticket(orgId, ticketId);
    if ("closed".equals(String.valueOf(ticket.get("status")))) {
      throw new ApiException(ErrorCode.CONFLICT, "工单已关闭，不能再修改");
    }
    Map<String, Object> updates = new LinkedHashMap<>();
    if (patch.containsKey("title")) {
      String title = patch.get("title") == null ? "" : String.valueOf(patch.get("title")).trim();
      if (title.isEmpty()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "工单标题不能为空");
      updates.put("title", title);
    }
    if (patch.containsKey("description")) updates.put("description", patch.get("description"));
    if (patch.containsKey("type")) updates.put("type", patch.get("type"));
    if (patch.containsKey("queue")) updates.put("queue", patch.get("queue"));
    if (patch.containsKey("customerId")) {
      UUID customerId = toUuid(patch.get("customerId"));
      if (customerId != null) customer(orgId, customerId);
      updates.put("customer_id", customerId);
    }
    if (patch.containsKey("contactId")) {
      UUID contactId = toUuid(patch.get("contactId"));
      if (contactId != null) contact(orgId, toUuid(patch.get("customerId")), contactId);
      updates.put("contact_id", contactId);
    }
    Map<String, Object> repolicy = null;
    if (patch.containsKey("priority")) {
      String prio = normalize(PRIORITIES, patch.get("priority"), String.valueOf(ticket.get("priority")),
          "工单优先级");
      updates.put("priority", prio);
      if (!prio.equals(String.valueOf(ticket.get("priority")))) {
        repolicy = matchPolicy(orgId, prio);
        updates.put("sla_policy_id", repolicy == null ? null : repolicy.get("id"));
      }
    }
    if (updates.isEmpty()) return ticketDetail(orgId, ticketId);
    List<String> sets = new ArrayList<>();
    updates.forEach((column, value) -> sets.add(column + " = :" + column));
    Map<String, Object> params = new HashMap<>(updates);
    params.put("id", ticketId);
    params.put("orgId", orgId);
    params.put("version", patch.get("version") == null ? ticket.get("version") : toLong(patch.get("version")));
    sets.add("updated_at = now()");
    sets.add("version = version + 1");
    int changed = jdbc.update("update support_ticket set " + String.join(", ", sets)
        + " where id = :id and organization_id = :orgId and deleted_at is null and version = :version", params);
    if (changed == 0) throw new ApiException(ErrorCode.CONFLICT, "工单已被其他操作修改，请刷新后重试");
    if (repolicy != null) recalcPendingDue(orgId, user, ticket, repolicy);
    audit.log(orgId, user, "service_desk", "ticket.update", "support_ticket", ticketId, "success");
    return ticketDetail(orgId, ticketId);
  }

  @Transactional
  public Map<String, Object> assign(CurrentUser user, UUID orgId, UUID ticketId, UUID assigneeId, String comment) {
    user.require(orgId, Perm.TICKET_ASSIGN);
    Map<String, Object> ticket = ticket(orgId, ticketId);
    if (assigneeId == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, "assigneeId 不能为空");
    provideMember(orgId, assigneeId);
    String from = String.valueOf(ticket.get("status"));
    if (Set.of("resolved", "closed").contains(from)) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "工单处于 " + from + "，不能分派");
    }
    jdbc.update("""
        update support_ticket set assignee_id = :assigneeId, status = :status, updated_at = now(),
               version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("assigneeId", assigneeId, "status", "new".equals(from) ? "assigned" : from,
        "id", ticketId, "orgId", orgId));
    audit.log(orgId, user, "service_desk", "ticket.assign", "support_ticket", ticketId, "success");
    return ticketDetail(orgId, ticketId);
  }

  @Transactional
  public Map<String, Object> changeStatus(CurrentUser user, UUID orgId, UUID ticketId, String status,
      String comment) {
    user.require(orgId, Perm.TICKET_UPDATE);
    Map<String, Object> ticket = ticket(orgId, ticketId);
    String from = String.valueOf(ticket.get("status"));
    String target = status == null ? "" : status.trim();
    if (!TICKET_STATUSES.contains(target)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知工单状态：" + target);
    }
    // 幂等：重复提交同一目标状态不写任何事件，避免 sla_event 重复
    if (target.equals(from)) return ticketDetail(orgId, ticketId);
    if (!TICKET_TRANSITIONS.getOrDefault(from, Set.of()).contains(target)) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "工单不能从 " + from + " 变更为 " + target);
    }

    UUID policyId = (UUID) ticket.get("slaPolicyId");
    Instant now = Instant.now();
    if ("waiting_customer".equals(target)) {
      jdbc.update("""
          update support_ticket set status = :status, paused_at = :now, updated_at = now(), version = version + 1
           where id = :id and organization_id = :orgId and deleted_at is null
          """, params("status", target, "now", now, "id", ticketId, "orgId", orgId));
      insertEvent(orgId, user, ticketId, policyId, "pause", "applied", null,
          ticketId + ":pause:" + nextOccurrence(orgId, ticketId, "pause"),
          comment == null || comment.isBlank() ? "进入等待客户，SLA 计时暂停" : comment);
    } else if ("waiting_customer".equals(from)) {
      int paused = pausedSeconds(ticket, now);
      jdbc.update("""
          update support_ticket
             set status = :status, paused_at = null, paused_seconds = paused_seconds + :paused,
                 resolved_at = coalesce(resolved_at, :resolvedAt), updated_at = now(), version = version + 1
           where id = :id and organization_id = :orgId and deleted_at is null
          """, params("status", target, "paused", paused,
          "resolvedAt", "resolved".equals(target) ? now : null, "id", ticketId, "orgId", orgId));
      insertEvent(orgId, user, ticketId, policyId, "resume", "applied", null,
          ticketId + ":resume:" + nextOccurrence(orgId, ticketId, "resume"),
          comment == null || comment.isBlank() ? "客户已回复，SLA 计时恢复" : comment);
      shiftPendingDue(orgId, ticketId, paused);
    } else if ("resolved".equals(target)) {
      jdbc.update("""
          update support_ticket set status = :status, resolved_at = coalesce(resolved_at, :now),
                 first_response_at = coalesce(first_response_at, :now), updated_at = now(), version = version + 1
           where id = :id and organization_id = :orgId and deleted_at is null
          """, params("status", target, "now", now, "id", ticketId, "orgId", orgId));
    } else if ("in_progress".equals(target)) {
      jdbc.update("""
          update support_ticket set status = :status, first_response_at = coalesce(first_response_at, :now),
                 updated_at = now(), version = version + 1
           where id = :id and organization_id = :orgId and deleted_at is null
          """, params("status", target, "now", now, "id", ticketId, "orgId", orgId));
    } else {
      jdbc.update("""
          update support_ticket set status = :status, updated_at = now(), version = version + 1
           where id = :id and organization_id = :orgId and deleted_at is null
          """, params("status", target, "id", ticketId, "orgId", orgId));
    }
    if ("resolved".equals(target)) {
      markEventState(orgId, ticketId, "resolve", "met");
    }
    audit.log(orgId, user, "service_desk", "ticket.status." + target, "support_ticket", ticketId, "success");
    return ticketDetail(orgId, ticketId);
  }

  @Transactional
  public Map<String, Object> close(CurrentUser user, UUID orgId, UUID ticketId, Integer satisfactionScore,
      String satisfactionComment) {
    user.require(orgId, Perm.TICKET_CLOSE);
    Map<String, Object> ticket = ticket(orgId, ticketId);
    String from = String.valueOf(ticket.get("status"));
    if (satisfactionScore != null && (satisfactionScore < 1 || satisfactionScore > 5)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "满意度评分必须在 1-5 之间");
    }
    if (!"closed".equals(from) && !TICKET_TRANSITIONS.getOrDefault(from, Set.of()).contains("closed")) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "工单不能从 " + from + " 直接关闭");
    }
    Instant now = Instant.now();
    jdbc.update("""
        update support_ticket
           set status = 'closed', closed_at = coalesce(closed_at, :now), resolved_at = coalesce(resolved_at, :now),
               paused_at = null,
               satisfaction_score = coalesce(:score, satisfaction_score),
               satisfaction_comment = coalesce(:comment, satisfaction_comment),
               updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId and deleted_at is null
        """, params("now", now, "score", satisfactionScore, "comment", satisfactionComment,
        "id", ticketId, "orgId", orgId));
    audit.log(orgId, user, "service_desk", "ticket.close", "support_ticket", ticketId, "success");
    return ticketDetail(orgId, ticketId);
  }

  /* ===================== 时间线与统计 ===================== */

  public List<Map<String, Object>> timeline(CurrentUser user, UUID orgId, UUID ticketId) {
    user.require(orgId, Perm.TICKET_VIEW);
    ticket(orgId, ticketId);
    List<Map<String, Object>> entries = new ArrayList<>();
    for (Map<String, Object> row : jdbc.queryForList("""
        select action, actor_name as "actorName", created_at as "at"
          from audit_logs
         where organization_id = :orgId and object_type = 'support_ticket' and object_id = :objectId
        """, params("orgId", orgId, "objectId", ticketId.toString()))) {
      Map<String, Object> entry = new LinkedHashMap<>();
      entry.put("kind", "audit");
      entry.put("action", row.get("action"));
      entry.put("actorName", row.get("actorName"));
      entry.put("at", row.get("at"));
      entries.add(entry);
    }
    for (Map<String, Object> row : jdbc.queryForList("""
        select kind, state, due_at as "dueAt", happened_at as "at", detail
          from sla_event
         where organization_id = :orgId and ticket_id = :ticketId and deleted_at is null
        """, params("orgId", orgId, "ticketId", ticketId))) {
      Map<String, Object> entry = new LinkedHashMap<>();
      entry.put("kind", "sla");
      entry.put("action", row.get("kind"));
      entry.put("state", row.get("state"));
      entry.put("dueAt", row.get("dueAt"));
      entry.put("at", row.get("at"));
      entry.put("detail", row.get("detail"));
      entries.add(entry);
    }
    entries.sort((left, right) -> {
      Instant a = toInstant(left.get("at"));
      Instant b = toInstant(right.get("at"));
      if (a == null && b == null) return 0;
      if (a == null) return -1;
      if (b == null) return 1;
      return a.compareTo(b);
    });
    return entries;
  }

  public Map<String, Object> statistics(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.TICKET_VIEW);
    Map<String, Object> params = params("orgId", orgId);
    Map<String, Object> totals = jdbc.queryForMap("""
        select count(*) as "total",
               count(*) filter (where status not in ('resolved', 'closed')) as "open",
               count(*) filter (where status = 'resolved') as "resolved",
               count(*) filter (where status = 'closed') as "closed",
               count(*) filter (where status in ('waiting_customer', 'waiting_internal')) as "waiting",
               coalesce(sum(paused_seconds), 0) as "pausedSeconds",
               avg(extract(epoch from (first_response_at - created_at)) / 60)
                 filter (where first_response_at is not null) as "avgFirstResponseMinutes",
               avg(extract(epoch from (resolved_at - created_at)) / 60)
                 filter (where resolved_at is not null) as "avgResolveMinutes",
               avg(satisfaction_score) filter (where satisfaction_score is not null) as "avgSatisfactionScore"
          from support_ticket where organization_id = :orgId and deleted_at is null
        """, params);
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("total", longOf(totals.get("total")));
    result.put("open", longOf(totals.get("open")));
    result.put("resolved", longOf(totals.get("resolved")));
    result.put("closed", longOf(totals.get("closed")));
    result.put("waiting", longOf(totals.get("waiting")));
    result.put("pausedSeconds", longOf(totals.get("pausedSeconds")));
    result.put("avgFirstResponseMinutes", num(totals.get("avgFirstResponseMinutes")));
    result.put("avgResolveMinutes", num(totals.get("avgResolveMinutes")));
    result.put("avgSatisfactionScore", num(totals.get("avgSatisfactionScore")));
    result.put("byStatus", jdbc.queryForList("""
        select status as "key", count(*) as "count" from support_ticket
         where organization_id = :orgId and deleted_at is null group by status order by status
        """, params));
    result.put("byPriority", jdbc.queryForList("""
        select priority as "key", count(*) as "count" from support_ticket
         where organization_id = :orgId and deleted_at is null group by priority order by priority
        """, params));
    result.put("sla", jdbc.queryForMap("""
        select count(*) filter (where state = 'pending') as "pending",
               count(*) filter (where state = 'pending' and due_at is not null and due_at < now()) as "atRisk",
               count(*) filter (where state = 'met') as "met",
               count(*) filter (where state = 'breached') as "breached"
          from sla_event where organization_id = :orgId and deleted_at is null
        """, params));
    result.put("customers", jdbc.queryForObject("""
        select count(*) from customer_account where organization_id = :orgId and deleted_at is null
        """, params, Long.class));
    result.put("activeContracts", jdbc.queryForObject("""
        select count(*) from service_contract
         where organization_id = :orgId and deleted_at is null and status = 'active'
        """, params, Long.class));
    result.put("slaPolicies", jdbc.queryForObject("""
        select count(*) from sla_policy
         where organization_id = :orgId and deleted_at is null and enabled
        """, params, Long.class));
    return result;
  }

  /* ===================== 内部实现 ===================== */

  private Map<String, Object> ticketDetail(UUID orgId, UUID ticketId) {
    Map<String, Object> ticket = ticket(orgId, ticketId);
    ticket.put("slaEvents", jdbc.queryForList("""
        select id, kind, state, due_at as "dueAt", happened_at as "happenedAt", detail
          from sla_event where organization_id = :orgId and ticket_id = :ticketId and deleted_at is null
         order by happened_at asc
        """, params("orgId", orgId, "ticketId", ticketId)));
    ticket.put("nextStatuses", TICKET_TRANSITIONS.getOrDefault(String.valueOf(ticket.get("status")), Set.of()));
    return ticket;
  }

  private Map<String, Object> ticket(UUID orgId, UUID ticketId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select t.id, t.number, t.title, t.description, t.source, t.type, t.priority, t.status, t.queue,
               t.customer_id as "customerId", c.name as "customerName",
               t.contact_id as "contactId", t.assignee_id as "assigneeId", u.nickname as "assigneeName",
               t.sla_policy_id as "slaPolicyId", t.first_response_at as "firstResponseAt",
               t.resolved_at as "resolvedAt", t.closed_at as "closedAt",
               t.satisfaction_score as "satisfactionScore", t.satisfaction_comment as "satisfactionComment",
               t.paused_at as "pausedAt", t.paused_seconds as "pausedSeconds",
               t.created_at as "createdAt", t.updated_at as "updatedAt", t.version
          from support_ticket t
          left join customer_account c on c.id = t.customer_id
          left join users u on u.id = t.assignee_id
         where t.id = :id and t.organization_id = :orgId and t.deleted_at is null
        """, params("id", ticketId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("工单不存在");
    return rows.get(0);
  }

  private Map<String, Object> slaPolicy(UUID orgId, UUID policyId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select id, name, priority, response_minutes as "responseMinutes", resolve_minutes as "resolveMinutes",
               calendar::text as calendar, enabled, version, created_at as "createdAt"
          from sla_policy where id = :id and organization_id = :orgId and deleted_at is null
        """, params("id", policyId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("SLA 策略不存在");
    return rows.get(0);
  }

  private Map<String, Object> matchPolicy(UUID orgId, String priority) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select id, name, priority, response_minutes as "responseMinutes", resolve_minutes as "resolveMinutes",
               calendar::text as calendar
          from sla_policy
         where organization_id = :orgId and priority = :priority and enabled and deleted_at is null
         order by created_at desc limit 1
        """, params("orgId", orgId, "priority", priority));
    return rows.isEmpty() ? null : rows.get(0);
  }

  private Map<String, Object> customer(UUID orgId, UUID customerId) {
    if (customerId == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, "customerId 不能为空");
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select c.id, c.name, c.code, c.industry, c.health_score as "healthScore", c.status,
               c.owner_id as "ownerId", u.nickname as "ownerName", c.version, c.created_at as "createdAt"
          from customer_account c left join users u on u.id = c.owner_id
         where c.id = :id and c.organization_id = :orgId and c.deleted_at is null
        """, params("id", customerId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("客户不存在");
    return rows.get(0);
  }

  private Map<String, Object> contact(UUID orgId, UUID customerId, UUID contactId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select ct.id, ct.customer_id as "customerId", ct.name, ct.email, ct.phone, ct.title,
               ct.is_primary as "primary", ct.portal_enabled as "portalEnabled", ct.version
          from customer_contact ct
         where ct.id = :id and ct.organization_id = :orgId and ct.deleted_at is null
           and (cast(:customerId as uuid) is null or ct.customer_id = cast(:customerId as uuid))
        """, params("id", contactId, "orgId", orgId, "customerId", customerId));
    if (rows.isEmpty()) throw ApiException.notFound("联系人不存在");
    return rows.get(0);
  }

  private List<Map<String, Object>> contacts(UUID orgId, UUID customerId) {
    return jdbc.queryForList("""
        select id, customer_id as "customerId", name, email, phone, title,
               is_primary as "primary", portal_enabled as "portalEnabled", version
          from customer_contact
         where organization_id = :orgId and customer_id = :customerId and deleted_at is null
         order by is_primary desc, created_at asc
        """, params("orgId", orgId, "customerId", customerId));
  }

  private List<Map<String, Object>> contracts(UUID orgId, UUID customerId) {
    return jdbc.queryForList("""
        select s.id, s.customer_id as "customerId", c.name as "customerName", s.contract_no as "contractNo",
               s.level, s.start_date as "startDate", s.end_date as "endDate",
               s.response_minutes as "responseMinutes", s.resolve_minutes as "resolveMinutes",
               s.status, s.version, s.created_at as "createdAt"
          from service_contract s left join customer_account c on c.id = s.customer_id
         where s.organization_id = :orgId and s.deleted_at is null
           and (cast(:customerId as uuid) is null or s.customer_id = cast(:customerId as uuid))
         order by s.created_at desc
        """, params("orgId", orgId, "customerId", customerId));
  }

  /** 按策略日历计算首次响应与解决截止时间，并以 dedupe_key 幂等写入 SLA 事件。 */
  private void applySla(UUID orgId, CurrentUser user, UUID ticketId, Map<String, Object> policy, Instant base) {
    if (policy == null) return;
    UUID policyId = (UUID) policy.get("id");
    SlaCalendar calendar = SlaCalendar.parse(json, (String) policy.get("calendar"));
    Instant responseDue = calendar.addWorkingMinutes(base, intOf(policy.get("responseMinutes")));
    Instant resolveDue = calendar.addWorkingMinutes(base, intOf(policy.get("resolveMinutes")));
    insertEvent(orgId, user, ticketId, policyId, "response", "pending", responseDue, ticketId + ":response",
        "首次响应时限");
    insertEvent(orgId, user, ticketId, policyId, "resolve", "pending", resolveDue, ticketId + ":resolve", "解决时限");
  }

  private void insertEvent(UUID orgId, CurrentUser user, UUID ticketId, UUID policyId, String kind, String state,
      Instant dueAt, String dedupeKey, String detail) {
    jdbc.update("""
        insert into sla_event (organization_id, ticket_id, policy_id, kind, due_at, state, detail, dedupe_key,
                               created_by)
        values (:orgId, :ticketId, :policyId, :kind, :dueAt, :state, :detail, :dedupeKey, :userId)
        on conflict (organization_id, dedupe_key) do nothing
        """, params("orgId", orgId, "ticketId", ticketId, "policyId", policyId, "kind", kind, "state", state,
        "dueAt", dueAt, "detail", detail, "dedupeKey", dedupeKey, "userId", user == null ? null : user.id()));
  }

  private int nextOccurrence(UUID orgId, UUID ticketId, String kind) {
    Integer count = jdbc.queryForObject("""
        select count(*) from sla_event where organization_id = :orgId and ticket_id = :ticketId and kind = :kind
        """, params("orgId", orgId, "ticketId", ticketId, "kind", kind), Integer.class);
    return (count == null ? 0 : count) + 1;
  }

  /** 优先级变化后按新策略重算待决截止时间，基准为创建时间加已暂停时长。 */
  private void recalcPendingDue(UUID orgId, CurrentUser user, Map<String, Object> ticket,
      Map<String, Object> policy) {
    UUID ticketId = (UUID) ticket.get("id");
    Instant base = toInstant(ticket.get("createdAt"));
    if (base == null) base = Instant.now();
    base = base.plusSeconds(longOf(ticket.get("pausedSeconds")));
    applySla(orgId, user, ticketId, policy, base);
    UUID policyId = (UUID) policy.get("id");
    SlaCalendar calendar = SlaCalendar.parse(json, (String) policy.get("calendar"));
    setDue(orgId, ticketId, "response", calendar.addWorkingMinutes(base, intOf(policy.get("responseMinutes"))));
    setDue(orgId, ticketId, "resolve", calendar.addWorkingMinutes(base, intOf(policy.get("resolveMinutes"))));
    jdbc.update("""
        update sla_event set policy_id = :policyId, updated_at = now(), version = version + 1
         where organization_id = :orgId and ticket_id = :ticketId and kind in ('response', 'resolve')
           and deleted_at is null
        """, params("policyId", policyId, "orgId", orgId, "ticketId", ticketId));
  }

  private void setDue(UUID orgId, UUID ticketId, String kind, Instant dueAt) {
    jdbc.update("""
        update sla_event set due_at = :dueAt, updated_at = now(), version = version + 1
         where organization_id = :orgId and ticket_id = :ticketId and kind = :kind and state = 'pending'
           and deleted_at is null
        """, params("dueAt", dueAt, "orgId", orgId, "ticketId", ticketId, "kind", kind));
  }

  private void shiftPendingDue(UUID orgId, UUID ticketId, int seconds) {
    if (seconds <= 0) return;
    jdbc.update("""
        update sla_event
           set due_at = due_at + make_interval(secs => cast(:seconds as double precision)),
               updated_at = now(), version = version + 1
         where organization_id = :orgId and ticket_id = :ticketId and kind in ('response', 'resolve')
           and state = 'pending' and due_at is not null and deleted_at is null
        """, params("orgId", orgId, "ticketId", ticketId, "seconds", seconds));
  }

  private void markEventState(UUID orgId, UUID ticketId, String kind, String state) {
    jdbc.update("""
        update sla_event set state = :state, happened_at = now(), updated_at = now(), version = version + 1
         where organization_id = :orgId and ticket_id = :ticketId and kind = :kind and state = 'pending'
           and deleted_at is null
        """, params("orgId", orgId, "ticketId", ticketId, "kind", kind, "state", state));
  }

  private static int pausedSeconds(Map<String, Object> ticket, Instant now) {
    Instant pausedAt = toInstant(ticket.get("pausedAt"));
    if (pausedAt == null) return 0;
    long seconds = now.getEpochSecond() - pausedAt.getEpochSecond();
    if (seconds <= 0) return 0;
    return (int) Math.min(seconds, Integer.MAX_VALUE);
  }

  private static Instant toInstant(Object value) {
    if (value instanceof Instant instant) return instant;
    if (value instanceof java.sql.Timestamp timestamp) return timestamp.toInstant();
    if (value instanceof java.time.OffsetDateTime offset) return offset.toInstant();
    if (value instanceof java.time.ZonedDateTime zoned) return zoned.toInstant();
    return null;
  }

  /** 组织内顺序编号 TK-000001；唯一索引兜底，调用方按 offset 重试一次。 */
  private String nextNumber(UUID orgId, int offset) {
    Integer seq = jdbc.queryForObject("""
        select coalesce(max(cast(substring(number from 4) as int)), 0) + 1 + :offset
          from support_ticket
         where organization_id = :orgId and deleted_at is null and number like 'TK-%'
        """, params("orgId", orgId, "offset", offset), Integer.class);
    return String.format("TK-%06d", seq == null ? 1 : seq);
  }

  private void provideMember(UUID orgId, UUID userId) {
    if (userId == null) return;
    Long count = jdbc.queryForObject("""
        select count(*) from organization_members
         where organization_id = :orgId and user_id = :userId and deleted_at is null and status = 'active'
        """, params("orgId", orgId, "userId", userId), Long.class);
    if (count == null || count == 0) throw new ApiException(ErrorCode.VALIDATION_FAILED, "用户不是该组织成员");
  }

  private static String normalize(Set<String> allowed, Object value, String fallback, String label) {
    String candidate = value == null || String.valueOf(value).isBlank()
        ? fallback : String.valueOf(value).trim();
    if (!allowed.contains(candidate)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知" + label + "：" + candidate);
    }
    return candidate;
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }

  private static UUID toUuid(Object value) {
    if (value == null || String.valueOf(value).isBlank()) return null;
    return UUID.fromString(String.valueOf(value));
  }

  private static long toLong(Object value) {
    return Long.parseLong(String.valueOf(value));
  }

  private static int intOf(Object value) {
    return value instanceof Number number ? number.intValue() : Integer.parseInt(String.valueOf(value));
  }

  private static long longOf(Object value) {
    return value instanceof Number number ? number.longValue() : Long.parseLong(String.valueOf(value));
  }

  private static Double num(Object value) {
    return value instanceof Number number ? number.doubleValue() : null;
  }

  private static Map<String, Object> params(Object... pairs) {
    Map<String, Object> map = new HashMap<>();
    for (int i = 0; i < pairs.length; i += 2) {
      Object value = pairs[i + 1];
      // PostgreSQL JDBC 无法从 java.time.Instant 推断 SQL 类型，统一转换为 Timestamp
      if (value instanceof Instant instant) value = java.sql.Timestamp.from(instant);
      map.put(String.valueOf(pairs[i]), value);
    }
    return map;
  }
}
