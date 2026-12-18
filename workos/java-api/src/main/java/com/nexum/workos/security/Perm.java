package com.nexum.workos.security;

import java.util.Set;

public final class Perm {
  public static final String ORG_VIEW = "organization.view";
  public static final String ORG_UPDATE = "organization.update";
  public static final String ORG_MANAGE_MEMBERS = "organization.manage_members";
  public static final String ORG_MANAGE_SETTINGS = "organization.manage_settings";
  public static final String DEPT_MANAGE = "department.manage_members";
  public static final String TEAM_MANAGE = "team.manage_members";
  public static final String WORKSPACE_CREATE = "workspace.create";
  public static final String WORKSPACE_UPDATE = "workspace.update";
  public static final String WORKSPACE_MANAGE_MEMBERS = "workspace.manage_members";
  public static final String PROJECT_VIEW = "project.view";
  public static final String PROJECT_CREATE = "project.create";
  public static final String PROJECT_UPDATE = "project.update";
  public static final String PROJECT_ARCHIVE = "project.archive";
  public static final String PROJECT_DELETE = "project.delete";
  public static final String PROJECT_MANAGE_MEMBERS = "project.manage_members";
  public static final String PROJECT_MANAGE_WORKFLOW = "project.manage_workflow";
  public static final String TASK_VIEW = "task.view";
  public static final String TASK_CREATE = "task.create";
  public static final String TASK_UPDATE = "task.update";
  public static final String TASK_ASSIGN = "task.assign";
  public static final String TASK_DELETE = "task.delete";
  public static final String TASK_COMMENT = "task.comment";
  public static final String TASK_BULK_UPDATE = "task.bulk_update";
  public static final String TASK_APPROVE = "task.approve";
  public static final String TASK_ATTACHMENT = "task.attachment";
  public static final String MILESTONE_VIEW = "milestone.view";
  public static final String MILESTONE_MANAGE = "milestone.manage";
  public static final String PROJECT_EXPORT = "project.export";
  public static final String PROJECT_OPS_VIEW = "project.ops_view";
  public static final String TAG_VIEW = "tag.view";
  public static final String TAG_CREATE = "tag.create";
  public static final String TAG_UPDATE = "tag.update";
  public static final String TAG_DELETE = "tag.delete";
  public static final String AUDIT_VIEW = "audit.view";
  public static final String AUDIT_EXPORT = "audit.export";
  public static final String OPERATION_VIEW = "operation.view_dashboard";
  public static final String OPERATION_MANAGE_ANNOUNCEMENT = "operation.manage_announcement";
  public static final String OPERATION_MANAGE_FLAG = "operation.manage_feature_flag";
  public static final String OPERATION_MANAGE_CONFIG = "operation.manage_system_config";
  public static final String ROLE_VIEW = "role.view";
  public static final String ROLE_CREATE = "role.create";
  public static final String ROLE_UPDATE = "role.update";
  public static final String ROLE_DELETE = "role.delete";
  public static final String ROLE_MANAGE = "role.assign";

  /* ===== 高级企业域权限（第 31-53 章） ===== */
  public static final String GOAL_VIEW = "goal.view";
  public static final String GOAL_CREATE = "goal.create";
  public static final String GOAL_UPDATE = "goal.update";
  public static final String GOAL_DELETE = "goal.delete";
  public static final String GOAL_SCORE = "goal.score";
  public static final String WORKLOG_VIEW = "worklog.view";
  public static final String WORKLOG_CREATE = "worklog.create";
  public static final String WORKLOG_APPROVE = "worklog.approve";
  public static final String CAPACITY_VIEW = "capacity.view";
  public static final String CAPACITY_MANAGE = "capacity.manage";
  public static final String FORM_VIEW = "form.view";
  public static final String FORM_CREATE = "form.create";
  public static final String FORM_UPDATE = "form.update";
  public static final String FORM_DELETE = "form.delete";
  public static final String APPROVAL_VIEW = "approval.view";
  public static final String APPROVAL_SUBMIT = "approval.submit";
  public static final String APPROVAL_ACT = "approval.act";
  public static final String KNOWLEDGE_VIEW = "knowledge.view";
  public static final String KNOWLEDGE_CREATE = "knowledge.create";
  public static final String KNOWLEDGE_UPDATE = "knowledge.update";
  public static final String KNOWLEDGE_DELETE = "knowledge.delete";
  public static final String KNOWLEDGE_PUBLISH = "knowledge.publish";
  public static final String TICKET_VIEW = "ticket.view";
  public static final String TICKET_CREATE = "ticket.create";
  public static final String TICKET_UPDATE = "ticket.update";
  public static final String TICKET_ASSIGN = "ticket.assign";
  public static final String TICKET_CLOSE = "ticket.close";
  public static final String RELEASE_VIEW = "release.view";
  public static final String RELEASE_MANAGE = "release.manage";
  public static final String RELEASE_DEPLOY = "release.deploy";
  public static final String CHANGE_VIEW = "change.view";
  public static final String CHANGE_CREATE = "change.create";
  public static final String CHANGE_APPROVE = "change.approve";
  public static final String INCIDENT_VIEW = "incident.view";
  public static final String INCIDENT_CREATE = "incident.create";
  public static final String INCIDENT_MANAGE = "incident.manage";
  public static final String RISK_VIEW = "risk.view";
  public static final String RISK_MANAGE = "risk.manage";
  public static final String ASSET_VIEW = "asset.view";
  public static final String ASSET_MANAGE = "asset.manage";
  public static final String CALENDAR_VIEW = "calendar.view";
  public static final String CALENDAR_CREATE = "calendar.create";
  public static final String CALENDAR_UPDATE = "calendar.update";
  public static final String CALENDAR_DELETE = "calendar.delete";
  public static final String CALENDAR_MANAGE_SHARED = "calendar.manage_shared_calendar";

  public static final Set<String> ORG_ADMIN = Set.of(
      ORG_VIEW, ORG_UPDATE, ORG_MANAGE_MEMBERS, ORG_MANAGE_SETTINGS,
      DEPT_MANAGE, TEAM_MANAGE, WORKSPACE_CREATE, WORKSPACE_UPDATE, WORKSPACE_MANAGE_MEMBERS,
      PROJECT_VIEW, PROJECT_CREATE, PROJECT_UPDATE, PROJECT_ARCHIVE, PROJECT_DELETE,
      PROJECT_MANAGE_MEMBERS, PROJECT_MANAGE_WORKFLOW,
      TASK_VIEW, TASK_CREATE, TASK_UPDATE, TASK_ASSIGN, TASK_DELETE, TASK_COMMENT, TASK_BULK_UPDATE,
      TASK_APPROVE, TASK_ATTACHMENT, MILESTONE_VIEW, MILESTONE_MANAGE, PROJECT_EXPORT, PROJECT_OPS_VIEW,
      TAG_VIEW, TAG_CREATE, TAG_UPDATE, TAG_DELETE,
      AUDIT_VIEW, AUDIT_EXPORT,
      ROLE_VIEW, ROLE_CREATE, ROLE_UPDATE, ROLE_DELETE, ROLE_MANAGE,
      GOAL_VIEW, GOAL_CREATE, GOAL_UPDATE, GOAL_DELETE, GOAL_SCORE,
      WORKLOG_VIEW, WORKLOG_CREATE, WORKLOG_APPROVE, CAPACITY_VIEW, CAPACITY_MANAGE,
      FORM_VIEW, FORM_CREATE, FORM_UPDATE, FORM_DELETE, APPROVAL_VIEW, APPROVAL_SUBMIT, APPROVAL_ACT,
      KNOWLEDGE_VIEW, KNOWLEDGE_CREATE, KNOWLEDGE_UPDATE, KNOWLEDGE_DELETE, KNOWLEDGE_PUBLISH,
      TICKET_VIEW, TICKET_CREATE, TICKET_UPDATE, TICKET_ASSIGN, TICKET_CLOSE,
      RELEASE_VIEW, RELEASE_MANAGE, RELEASE_DEPLOY,
      CHANGE_VIEW, CHANGE_CREATE, CHANGE_APPROVE,
      INCIDENT_VIEW, INCIDENT_CREATE, INCIDENT_MANAGE,
      RISK_VIEW, RISK_MANAGE, ASSET_VIEW, ASSET_MANAGE,
      CALENDAR_VIEW, CALENDAR_CREATE, CALENDAR_UPDATE, CALENDAR_DELETE, CALENDAR_MANAGE_SHARED);

  /** 经理：部门范围内可管理项目与任务，但不能增删成员/组织设置 */
  public static final Set<String> ORG_MANAGER = Set.of(
      ORG_VIEW, WORKSPACE_UPDATE,
      PROJECT_VIEW, PROJECT_CREATE, PROJECT_UPDATE, PROJECT_ARCHIVE, PROJECT_MANAGE_MEMBERS,
      PROJECT_MANAGE_WORKFLOW,
      TASK_VIEW, TASK_CREATE, TASK_UPDATE, TASK_ASSIGN, TASK_DELETE, TASK_COMMENT, TASK_BULK_UPDATE,
      TASK_APPROVE, TASK_ATTACHMENT, MILESTONE_VIEW, MILESTONE_MANAGE, PROJECT_EXPORT, PROJECT_OPS_VIEW,
      TAG_VIEW, TAG_CREATE, TAG_UPDATE,
      AUDIT_VIEW,
      GOAL_VIEW, GOAL_CREATE, GOAL_UPDATE, GOAL_SCORE,
      WORKLOG_VIEW, WORKLOG_CREATE, WORKLOG_APPROVE, CAPACITY_VIEW, CAPACITY_MANAGE,
      FORM_VIEW, FORM_CREATE, FORM_UPDATE, APPROVAL_VIEW, APPROVAL_SUBMIT, APPROVAL_ACT,
      KNOWLEDGE_VIEW, KNOWLEDGE_CREATE, KNOWLEDGE_UPDATE, KNOWLEDGE_PUBLISH,
      TICKET_VIEW, TICKET_CREATE, TICKET_UPDATE, TICKET_ASSIGN, TICKET_CLOSE,
      RELEASE_VIEW, RELEASE_MANAGE, CHANGE_VIEW, CHANGE_CREATE,
      INCIDENT_VIEW, INCIDENT_CREATE, INCIDENT_MANAGE,
      RISK_VIEW, RISK_MANAGE, ASSET_VIEW,
      CALENDAR_VIEW, CALENDAR_CREATE, CALENDAR_UPDATE, CALENDAR_MANAGE_SHARED);

  /** 访客：只读 */
  /** 观察者：只读，但可见里程碑与运营摘要 */
  public static final Set<String> ORG_GUEST = Set.of(ORG_VIEW, PROJECT_VIEW, TASK_VIEW, TAG_VIEW, AUDIT_VIEW,
      MILESTONE_VIEW, PROJECT_OPS_VIEW, GOAL_VIEW, CAPACITY_VIEW, KNOWLEDGE_VIEW,
      TICKET_VIEW, RELEASE_VIEW, CHANGE_VIEW, INCIDENT_VIEW, RISK_VIEW, ASSET_VIEW, CALENDAR_VIEW);

  public static final Set<String> ORG_MEMBER = Set.of(
      ORG_VIEW, PROJECT_VIEW, PROJECT_CREATE, TASK_VIEW, TASK_CREATE, TASK_UPDATE, TASK_COMMENT,
      TASK_ATTACHMENT, MILESTONE_VIEW, PROJECT_OPS_VIEW,
      TAG_VIEW, TAG_CREATE,
      GOAL_VIEW, GOAL_CREATE, GOAL_UPDATE,
      WORKLOG_VIEW, WORKLOG_CREATE, CAPACITY_VIEW,
      FORM_VIEW, APPROVAL_VIEW, APPROVAL_SUBMIT,
      KNOWLEDGE_VIEW, KNOWLEDGE_CREATE, KNOWLEDGE_UPDATE,
      TICKET_VIEW, TICKET_CREATE, TICKET_UPDATE,
      RELEASE_VIEW, CHANGE_VIEW, INCIDENT_VIEW, INCIDENT_CREATE,
      RISK_VIEW, ASSET_VIEW,
      CALENDAR_VIEW, CALENDAR_CREATE, CALENDAR_UPDATE);

  private Perm() {}
}
