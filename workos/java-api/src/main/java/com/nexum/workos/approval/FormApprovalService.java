package com.nexum.workos.approval;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.Perm;
import com.nexum.workos.service.AuditService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 表单定义、版本、申请单与串行审批领域服务。
 *
 * <p>表单版本发布后不可变；申请单保存提交时的字段快照；审批节点按 node_order 串行推进，
 * 审批动作幂等（重复点击不会重复写 approval_action 或重复推进）。采购类申请金额超过阈值
 * 自动追加财务审批节点。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@Service
public class FormApprovalService {
  private static final Set<String> FIELD_TYPES = Set.of(
      "text", "textarea", "number", "amount", "date", "daterange", "select", "multiselect",
      "member", "team", "organization", "tag", "attachment", "richtext", "expression", "relation", "boolean");

  private final NamedParameterJdbcTemplate jdbc;
  private final AuditService audit;
  private final ObjectMapper json;

  public FormApprovalService(NamedParameterJdbcTemplate jdbc, AuditService audit, ObjectMapper json) {
    this.jdbc = jdbc;
    this.audit = audit;
    this.json = json;
  }

  @Transactional
  public Map<String, Object> createForm(CurrentUser user, UUID orgId, String name, String description,
      String category, UUID approverId) {
    user.require(orgId, Perm.FORM_CREATE);
    if (name == null || name.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "表单名称不能为空");
    if (approverId != null) requireMember(orgId, approverId);
    UUID id = jdbc.queryForObject("""
        insert into form_definition (organization_id, name, description, category, approver_id, created_by)
        values (:orgId, :name, :description, :category, :approverId, :userId) returning id
        """, params("orgId", orgId, "name", name.trim(), "description", description,
        "category", category == null ? "general" : category, "approverId", approverId, "userId", user.id()), UUID.class);
    audit.log(orgId, user, "approval", "form.create", "form_definition", id, "success");
    return formDetail(user, orgId, id);
  }

  public List<Map<String, Object>> listForms(CurrentUser user, UUID orgId) {
    user.require(orgId, Perm.FORM_VIEW);
    return jdbc.queryForList("""
        select f.id, f.name, f.description, f.category, f.status, f.approver_id as "approverId",
               f.current_version_id as "currentVersionId", f.version,
               (select v.version_no from form_version v where v.id = f.current_version_id) as "currentVersionNo",
               (select count(*) from request_ticket r where r.form_id = f.id and r.deleted_at is null) as "requestCount"
          from form_definition f
         where f.organization_id = :orgId and f.deleted_at is null
         order by f.created_at desc
        """, Map.of("orgId", orgId));
  }

  public Map<String, Object> formDetail(CurrentUser user, UUID orgId, UUID formId) {
    user.require(orgId, Perm.FORM_VIEW);
    Map<String, Object> form = form(orgId, formId);
    UUID versionId = (UUID) form.get("currentVersionId");
    form.put("fields", versionId == null ? List.of() : fields(orgId, versionId));
    return form;
  }

  @Transactional
  public Map<String, Object> createVersion(CurrentUser user, UUID orgId, UUID formId, List<Map<String, Object>> fields) {
    user.require(orgId, Perm.FORM_UPDATE);
    form(orgId, formId);
    if (fields == null || fields.isEmpty()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "表单版本至少需要一个字段");
    Integer max = jdbc.queryForObject("select coalesce(max(version_no), 0) from form_version where form_id = :formId",
        Map.of("formId", formId), Integer.class);
    int versionNo = (max == null ? 0 : max) + 1;
    UUID versionId = jdbc.queryForObject("""
        insert into form_version (organization_id, form_id, version_no, created_by)
        values (:orgId, :formId, :versionNo, :userId) returning id
        """, Map.of("orgId", orgId, "formId", formId, "versionNo", versionNo, "userId", user.id()), UUID.class);
    int order = 0;
    for (Map<String, Object> field : fields) {
      String key = String.valueOf(field.getOrDefault("fieldKey", "")).trim();
      String label = String.valueOf(field.getOrDefault("label", "")).trim();
      String type = String.valueOf(field.getOrDefault("fieldType", "text")).trim();
      if (key.isEmpty() || label.isEmpty()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "字段 key 与 label 不能为空");
      if (!FIELD_TYPES.contains(type)) throw new ApiException(ErrorCode.VALIDATION_FAILED, "未知字段类型：" + type);
      jdbc.update("""
          insert into form_field (organization_id, form_version_id, field_key, label, field_type, required,
                                  options_json, default_value, visible_to, editable_by, sort_order)
          values (:orgId, :versionId, :key, :label, :type, :required, :options, :defaultValue, :visibleTo,
                  :editableBy, :sortOrder)
          """, params("orgId", orgId, "versionId", versionId, "key", key, "label", label, "type", type,
          "required", Boolean.TRUE.equals(field.get("required")),
          "options", field.get("options") == null ? null : toJson(field.get("options")),
          "defaultValue", field.get("defaultValue") == null ? null : String.valueOf(field.get("defaultValue")),
          "visibleTo", field.getOrDefault("visibleTo", "all"),
          "editableBy", field.getOrDefault("editableBy", "applicant"), "sortOrder", order++));
    }
    audit.log(orgId, user, "approval", "form.version.create", "form_version", versionId, "success");
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("id", versionId);
    result.put("formId", formId);
    result.put("versionNo", versionNo);
    result.put("status", "draft");
    result.put("fields", fields(orgId, versionId));
    return result;
  }

  @Transactional
  public Map<String, Object> publish(CurrentUser user, UUID orgId, UUID formId, UUID versionId) {
    user.require(orgId, Perm.FORM_UPDATE);
    form(orgId, formId);
    Map<String, Object> version = version(orgId, formId, versionId);
    if (!"draft".equals(version.get("status"))) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "只有草稿版本可以发布");
    }
    jdbc.update("update form_version set status = 'published', published_at = now() where id = :id",
        Map.of("id", versionId));
    jdbc.update("""
        update form_definition set current_version_id = :versionId, status = 'published',
               updated_at = now(), version = version + 1
         where id = :formId and organization_id = :orgId
        """, Map.of("versionId", versionId, "formId", formId, "orgId", orgId));
    audit.log(orgId, user, "approval", "form.publish", "form_definition", formId, "success");
    return formDetail(user, orgId, formId);
  }

  @Transactional
  public Map<String, Object> createRequest(CurrentUser user, UUID orgId, UUID formId, String title,
      Map<String, Object> values) {
    user.require(orgId, Perm.APPROVAL_SUBMIT);
    Map<String, Object> form = form(orgId, formId);
    UUID versionId = (UUID) form.get("currentVersionId");
    if (versionId == null) throw new ApiException(ErrorCode.CONFLICT, "表单尚未发布版本");
    if (title == null || title.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "申请标题不能为空");
    Map<String, Object> payload = values == null ? Map.of() : values;
    validateRequired(orgId, versionId, payload);
    String snapshot = toJson(Map.of("form", form, "fields", fields(orgId, versionId)));
    UUID id = jdbc.queryForObject("""
        insert into request_ticket (organization_id, form_id, form_version_id, title, values_json, snapshot_json, applicant_id)
        values (:orgId, :formId, :versionId, :title, :values, :snapshot, :applicantId) returning id
        """, params("orgId", orgId, "formId", formId, "versionId", versionId, "title", title.trim(),
        "values", toJson(payload), "snapshot", snapshot, "applicantId", user.id()), UUID.class);
    audit.log(orgId, user, "approval", "request.create", "request_ticket", id, "success");
    return requestDetail(user, orgId, id);
  }

  public PageResult<Map<String, Object>> listRequests(CurrentUser user, UUID orgId, boolean mine, String status,
      int page, int size) {
    user.require(orgId, Perm.APPROVAL_VIEW);
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), 100);
    Map<String, Object> params = params("orgId", orgId, "applicantId", mine ? user.id() : null, "status", status);
    String where = """
        where r.organization_id = :orgId and r.deleted_at is null
          and (cast(:applicantId as uuid) is null or r.applicant_id = cast(:applicantId as uuid))
          and (cast(:status as varchar) is null or r.status = cast(:status as varchar))
        """;
    Long total = jdbc.queryForObject("select count(*) from request_ticket r " + where, params, Long.class);
    params.put("limit", safeSize);
    params.put("offset", safePage * safeSize);
    List<Map<String, Object>> items = jdbc.queryForList("""
        select r.id, r.form_id as "formId", f.name as "formName", r.title, r.status,
               r.applicant_id as "applicantId", u.nickname as "applicantName",
               r.form_version_id as "formVersionId", r.submitted_at as "submittedAt",
               r.created_at as "createdAt", r.version
          from request_ticket r
          join form_definition f on f.id = r.form_id
          join users u on u.id = r.applicant_id
        """ + where + " order by r.created_at desc limit :limit offset :offset", params);
    return PageResult.of(items, total == null ? 0 : total, safePage, safeSize);
  }

  public Map<String, Object> requestDetail(CurrentUser user, UUID orgId, UUID requestId) {
    user.require(orgId, Perm.APPROVAL_VIEW);
    Map<String, Object> request = request(orgId, requestId);
    request.put("values", fromJson(String.valueOf(request.remove("valuesJson"))));
    request.put("snapshot", fromJson(String.valueOf(request.remove("snapshotJson"))));
    request.put("nodes", jdbc.queryForList("""
        select n.id, n.node_order as "nodeOrder", n.name, n.approver_id as "approverId",
               u.nickname as "approverName", n.status, n.decided_at as "decidedAt", n.version
          from approval_node n
          join approval_instance i on i.id = n.instance_id
          left join users u on u.id = n.approver_id
         where i.request_id = :requestId
         order by n.node_order asc
        """, Map.of("requestId", requestId)));
    request.put("actions", jdbc.queryForList("""
        select a.id, a.action, a.comment, a.actor_id as "actorId", u.nickname as "actorName",
               a.node_id as "nodeId", a.created_at as "createdAt"
          from approval_action a left join users u on u.id = a.actor_id
         where a.request_id = :requestId order by a.created_at asc
        """, Map.of("requestId", requestId)));
    return request;
  }

  @Transactional
  public Map<String, Object> submit(CurrentUser user, UUID orgId, UUID requestId) {
    user.require(orgId, Perm.APPROVAL_SUBMIT);
    Map<String, Object> request = request(orgId, requestId);
    if (!user.id().equals(request.get("applicantId"))) {
      throw new ApiException(ErrorCode.FORBIDDEN, "只能提交自己的申请");
    }
    String status = String.valueOf(request.get("status"));
    if (!Set.of("draft", "rejected").contains(status)) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "申请处于 " + status + "，不能提交");
    }
    UUID formId = (UUID) request.get("formId");
    UUID versionId = (UUID) request.get("formVersionId");
    Map<String, Object> form = form(orgId, formId);
    Map<String, Object> values = fromJson(String.valueOf(request.get("valuesJson")));
    validateRequired(orgId, versionId, values);
    UUID approverId = (UUID) form.get("approverId");
    if (approverId == null) approverId = orgOwner(orgId);
    requireMember(orgId, approverId);

    UUID instanceId = jdbc.queryForObject("""
        insert into approval_instance (organization_id, request_id, form_version_id, status)
        values (:orgId, :requestId, :versionId, 'in_approval') returning id
        """, Map.of("orgId", orgId, "requestId", requestId, "versionId", versionId), UUID.class);
    jdbc.update("""
        insert into approval_node (organization_id, instance_id, node_order, name, approver_id)
        values (:orgId, :instanceId, 1, '直属审批', :approverId)
        """, Map.of("orgId", orgId, "instanceId", instanceId, "approverId", approverId));
    BigDecimal amount = amount(values);
    int threshold = configInt("approval.finance_threshold", 10000);
    if ("procurement".equals(form.get("category")) && amount != null
        && amount.compareTo(BigDecimal.valueOf(threshold)) > 0) {
      UUID finance = financeApprover(orgId, approverId);
      jdbc.update("""
          insert into approval_node (organization_id, instance_id, node_order, name, approver_id)
          values (:orgId, :instanceId, 2, '财务审批', :approverId)
          """, Map.of("orgId", orgId, "instanceId", instanceId, "approverId", finance));
    }
    jdbc.update("""
        update request_ticket set status = 'in_approval', submitted_at = now(), updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId
        """, Map.of("id", requestId, "orgId", orgId));
    jdbc.update("""
        insert into approval_action (organization_id, request_id, actor_id, action, comment)
        values (:orgId, :requestId, :actorId, 'submit', :comment)
        """, params("orgId", orgId, "requestId", requestId, "actorId", user.id(), "comment", "提交申请"));
    audit.log(orgId, user, "approval", "request.submit", "request_ticket", requestId, "success");
    return requestDetail(user, orgId, requestId);
  }

  @Transactional
  public Map<String, Object> withdraw(CurrentUser user, UUID orgId, UUID requestId) {
    Map<String, Object> request = request(orgId, requestId);
    if (!user.id().equals(request.get("applicantId"))) {
      throw new ApiException(ErrorCode.FORBIDDEN, "只能撤回自己的申请");
    }
    String status = String.valueOf(request.get("status"));
    if (!Set.of("submitted", "in_approval", "draft").contains(status)) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "申请处于 " + status + "，不能撤回");
    }
    jdbc.update("""
        update request_ticket set status = 'withdrawn', updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId
        """, Map.of("id", requestId, "orgId", orgId));
    jdbc.update("""
        update approval_instance set status = 'withdrawn', updated_at = now() where request_id = :requestId
        """, Map.of("requestId", requestId));
    jdbc.update("""
        update approval_node n set status = 'skipped', updated_at = now()
          from approval_instance i
         where n.instance_id = i.id and i.request_id = :requestId and n.status = 'pending'
        """, Map.of("requestId", requestId));
    jdbc.update("""
        insert into approval_action (organization_id, request_id, actor_id, action, comment)
        values (:orgId, :requestId, :actorId, 'withdraw', '申请人撤回')
        """, Map.of("orgId", orgId, "requestId", requestId, "actorId", user.id()));
    audit.log(orgId, user, "approval", "request.withdraw", "request_ticket", requestId, "success");
    return requestDetail(user, orgId, requestId);
  }

  public PageResult<Map<String, Object>> pendingApprovals(CurrentUser user, UUID orgId, String status, int page,
      int size) {
    user.require(orgId, Perm.APPROVAL_VIEW);
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), 100);
    boolean supervisor = user.can(orgId, Perm.APPROVAL_ACT) && user.seesWholeOrganization(orgId);
    Map<String, Object> params = params("orgId", orgId,
        "status", status == null ? "pending" : status, "approverId", supervisor ? null : user.id(),
        "supervisor", supervisor);
    String where = """
        where n.organization_id = :orgId
          and (:status is null or n.status = :status)
          and ((:supervisor = true) or n.approver_id = :approverId)
        """;
    Long total = jdbc.queryForObject("select count(*) from approval_node n " + where, params, Long.class);
    params.put("limit", safeSize);
    params.put("offset", safePage * safeSize);
    List<Map<String, Object>> items = jdbc.queryForList("""
        select n.id as "nodeId", n.node_order as "nodeOrder", n.name as "nodeName", n.status,
               n.approver_id as "approverId", r.id as "requestId", r.title, r.status as "requestStatus",
               r.applicant_id as "applicantId", u.nickname as "applicantName",
               f.name as "formName", r.created_at as "createdAt"
          from approval_node n
          join approval_instance i on i.id = n.instance_id
          join request_ticket r on r.id = i.request_id
          join form_definition f on f.id = r.form_id
          join users u on u.id = r.applicant_id
        """ + where + " order by r.created_at asc limit :limit offset :offset", params);
    return PageResult.of(items, total == null ? 0 : total, safePage, safeSize);
  }

  public Map<String, Object> approvalHistory(CurrentUser user, UUID orgId, UUID nodeId) {
    user.require(orgId, Perm.APPROVAL_VIEW);
    Map<String, Object> node = node(orgId, nodeId);
    UUID requestId = (UUID) node.get("requestId");
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("node", node);
    result.put("request", requestDetail(user, orgId, requestId));
    return result;
  }

  @Transactional
  public Map<String, Object> approve(CurrentUser user, UUID orgId, UUID nodeId, String comment) {
    return decide(user, orgId, nodeId, "approve", comment, null);
  }

  @Transactional
  public Map<String, Object> reject(CurrentUser user, UUID orgId, UUID nodeId, String comment,
      Boolean requireSupplement) {
    if (comment == null || comment.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "驳回必须填写意见");
    return decide(user, orgId, nodeId, "reject", comment, requireSupplement);
  }

  @Transactional
  public Map<String, Object> delegate(CurrentUser user, UUID orgId, UUID nodeId, UUID toUserId, String comment) {
    user.require(orgId, Perm.APPROVAL_ACT);
    Map<String, Object> node = node(orgId, nodeId);
    requireApprover(user, orgId, node);
    if (!"pending".equals(node.get("status"))) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "只有待审批节点可以委托");
    }
    requireMember(orgId, toUserId);
    jdbc.update("""
        update approval_node set approver_id = :toUserId, updated_at = now(), version = version + 1
         where id = :id and organization_id = :orgId
        """, Map.of("toUserId", toUserId, "id", nodeId, "orgId", orgId));
    jdbc.update("""
        insert into approval_action (organization_id, request_id, node_id, actor_id, action, comment)
        values (:orgId, :requestId, :nodeId, :actorId, 'delegate', :comment)
        """, params("orgId", orgId, "requestId", node.get("requestId"), "nodeId", nodeId,
        "actorId", user.id(), "comment", comment == null ? "委托审批" : comment));
    audit.log(orgId, user, "approval", "approval.delegate", "approval_node", nodeId, "success");
    return requestDetail(user, orgId, (UUID) node.get("requestId"));
  }

  private Map<String, Object> decide(CurrentUser user, UUID orgId, UUID nodeId, String action, String comment,
      Boolean requireSupplement) {
    user.require(orgId, Perm.APPROVAL_ACT);
    Map<String, Object> node = node(orgId, nodeId);
    requireApprover(user, orgId, node);
    String status = String.valueOf(node.get("status"));
    if (!"pending".equals(status)) {
      // 幂等：已决策节点重复点击直接返回当前申请状态
      return requestDetail(user, orgId, (UUID) node.get("requestId"));
    }
    UUID instanceId = (UUID) node.get("instanceId");
    UUID requestId = (UUID) node.get("requestId");
    Integer currentOrder = jdbc.queryForObject("""
        select min(node_order) from approval_node where instance_id = :instanceId and status = 'pending'
        """, Map.of("instanceId", instanceId), Integer.class);
    if (currentOrder == null || ((Number) node.get("nodeOrder")).intValue() != currentOrder) {
      throw new ApiException(ErrorCode.INVALID_STATE_TRANSITION, "当前不是待审批节点");
    }
    if ("approve".equals(action)) {
      jdbc.update("""
          update approval_node set status = 'approved', decided_at = now(), updated_at = now(), version = version + 1
           where id = :id
          """, Map.of("id", nodeId));
      Integer remaining = jdbc.queryForObject("""
          select count(*) from approval_node where instance_id = :instanceId and status = 'pending'
          """, Map.of("instanceId", instanceId), Integer.class);
      if (remaining == null || remaining == 0) {
        jdbc.update("update approval_instance set status = 'approved', updated_at = now() where id = :id",
            Map.of("id", instanceId));
        jdbc.update("""
            update request_ticket set status = 'approved', updated_at = now(), version = version + 1
             where id = :id
            """, Map.of("id", requestId));
      }
    } else {
      jdbc.update("""
          update approval_node set status = 'rejected', decided_at = now(), updated_at = now(), version = version + 1
           where id = :id
          """, Map.of("id", nodeId));
      jdbc.update("""
          update approval_node set status = 'skipped', updated_at = now()
           where instance_id = :instanceId and status = 'pending'
          """, Map.of("instanceId", instanceId));
      jdbc.update("update approval_instance set status = 'rejected', updated_at = now() where id = :id",
          Map.of("id", instanceId));
      jdbc.update("""
          update request_ticket set status = 'rejected', updated_at = now(), version = version + 1 where id = :id
          """, Map.of("id", requestId));
    }
    jdbc.update("""
        insert into approval_action (organization_id, request_id, node_id, actor_id, action, comment)
        values (:orgId, :requestId, :nodeId, :actorId, :action, :comment)
        """, params("orgId", orgId, "requestId", requestId, "nodeId", nodeId, "actorId", user.id(),
        "action", action, "comment", comment));
    audit.log(orgId, user, "approval", "approval." + action, "approval_node", nodeId, "success");
    Map<String, Object> detail = requestDetail(user, orgId, requestId);
    detail.put("requireSupplement", requireSupplement != null && requireSupplement);
    return detail;
  }

  private void requireApprover(CurrentUser user, UUID orgId, Map<String, Object> node) {
    if (user.id().equals(node.get("approverId"))) return;
    if (user.can(orgId, Perm.APPROVAL_ACT) && user.seesWholeOrganization(orgId)) return;
    throw new ApiException(ErrorCode.FORBIDDEN, "不是该审批节点的审批人");
  }

  private Map<String, Object> form(UUID orgId, UUID formId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select id, name, description, category, status, approver_id as "approverId",
               current_version_id as "currentVersionId", version
          from form_definition where id = :id and organization_id = :orgId and deleted_at is null
        """, Map.of("id", formId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("表单不存在");
    return rows.get(0);
  }

  private Map<String, Object> version(UUID orgId, UUID formId, UUID versionId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select id, form_id as "formId", version_no as "versionNo", status, published_at as "publishedAt"
          from form_version where id = :id and form_id = :formId and organization_id = :orgId
        """, Map.of("id", versionId, "formId", formId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("表单版本不存在");
    return rows.get(0);
  }

  private List<Map<String, Object>> fields(UUID orgId, UUID versionId) {
    return jdbc.queryForList("""
        select id, field_key as "fieldKey", label, field_type as "fieldType", required,
               options_json as "optionsJson", default_value as "defaultValue", visible_to as "visibleTo",
               editable_by as "editableBy", sort_order as "sortOrder"
          from form_field where organization_id = :orgId and form_version_id = :versionId
         order by sort_order asc
        """, Map.of("orgId", orgId, "versionId", versionId));
  }

  private Map<String, Object> request(UUID orgId, UUID requestId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select r.id, r.form_id as "formId", f.name as "formName", r.form_version_id as "formVersionId",
               r.title, r.values_json as "valuesJson", r.snapshot_json as "snapshotJson", r.status,
               r.applicant_id as "applicantId", u.nickname as "applicantName",
               r.submitted_at as "submittedAt", r.created_at as "createdAt", r.version
          from request_ticket r
          join form_definition f on f.id = r.form_id
          join users u on u.id = r.applicant_id
         where r.id = :id and r.organization_id = :orgId and r.deleted_at is null
        """, Map.of("id", requestId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("申请单不存在");
    return rows.get(0);
  }

  private Map<String, Object> node(UUID orgId, UUID nodeId) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        select n.id, n.instance_id as "instanceId", i.request_id as "requestId", n.node_order as "nodeOrder",
               n.name, n.approver_id as "approverId", n.status, n.decided_at as "decidedAt", n.version
          from approval_node n join approval_instance i on i.id = n.instance_id
         where n.id = :id and n.organization_id = :orgId
        """, Map.of("id", nodeId, "orgId", orgId));
    if (rows.isEmpty()) throw ApiException.notFound("审批节点不存在");
    return rows.get(0);
  }

  private void validateRequired(UUID orgId, UUID versionId, Map<String, Object> values) {
    List<Map<String, Object>> fields = fields(orgId, versionId);
    for (Map<String, Object> field : fields) {
      if (!Boolean.TRUE.equals(field.get("required"))) continue;
      Object value = values.get(String.valueOf(field.get("fieldKey")));
      if (value == null || String.valueOf(value).isBlank() || (value instanceof List<?> list && list.isEmpty())) {
        throw new ApiException(ErrorCode.VALIDATION_FAILED, "必填字段缺失：" + field.get("label"));
      }
    }
  }

  private UUID orgOwner(UUID orgId) {
    List<UUID> owners = jdbc.queryForList("""
        select owner_user_id from organizations where id = :orgId and owner_user_id is not null
        """, Map.of("orgId", orgId), UUID.class);
    if (owners.isEmpty()) throw new ApiException(ErrorCode.CONFLICT, "组织未配置所有者，无法确定审批人");
    return owners.get(0);
  }

  private UUID financeApprover(UUID orgId, UUID firstApprover) {
    List<UUID> candidates = jdbc.queryForList("""
        select user_id from organization_members
         where organization_id = :orgId and role_code in ('owner', 'admin') and status = 'active' and deleted_at is null
           and user_id <> :first
         order by role_code asc limit 1
        """, Map.of("orgId", orgId, "first", firstApprover), UUID.class);
    if (!candidates.isEmpty()) return candidates.get(0);
    return orgOwner(orgId);
  }

  private static BigDecimal amount(Map<String, Object> values) {
    Object raw = values.get("amount");
    if (raw == null) return null;
    try {
      return new BigDecimal(String.valueOf(raw));
    } catch (NumberFormatException e) {
      return null;
    }
  }

  private void requireMember(UUID orgId, UUID userId) {
    if (userId == null) throw new ApiException(ErrorCode.VALIDATION_FAILED, "用户不能为空");
    Long count = jdbc.queryForObject("""
        select count(*) from organization_members
         where organization_id = :orgId and user_id = :userId and deleted_at is null and status = 'active'
        """, Map.of("orgId", orgId, "userId", userId), Long.class);
    if (count == null || count == 0) throw new ApiException(ErrorCode.VALIDATION_FAILED, "用户不是该组织成员");
  }

  private int configInt(String key, int fallback) {
    List<String> values = jdbc.queryForList("select value from system_configs where key = :key",
        Map.of("key", key), String.class);
    if (values.isEmpty()) return fallback;
    try {
      return Integer.parseInt(values.get(0));
    } catch (NumberFormatException e) {
      return fallback;
    }
  }

  private String toJson(Object value) {
    try {
      return json.writeValueAsString(value);
    } catch (JsonProcessingException e) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "内容无法序列化");
    }
  }

  private Map<String, Object> fromJson(String value) {
    if (value == null || value.isBlank()) return new LinkedHashMap<>();
    try {
      return json.readValue(value, new TypeReference<Map<String, Object>>() {});
    } catch (JsonProcessingException e) {
      return new LinkedHashMap<>();
    }
  }

  private static Map<String, Object> params(Object... pairs) {
    Map<String, Object> map = new HashMap<>();
    for (int i = 0; i < pairs.length; i += 2) map.put(String.valueOf(pairs[i]), pairs[i + 1]);
    return map;
  }

  /** 保留给未来的到期时间计算。 */
  public static LocalDate today() {
    return LocalDate.now();
  }

  /** 空列表常量，避免 controller 重复构造。 */
  public static final List<Map<String, Object>> EMPTY = new ArrayList<>();
}
