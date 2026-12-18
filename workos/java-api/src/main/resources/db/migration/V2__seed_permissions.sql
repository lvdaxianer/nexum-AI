insert into permissions (code, name, category) values
  ('user.view', '查看用户', 'user'),
  ('user.create', '创建用户', 'user'),
  ('user.update', '修改用户', 'user'),
  ('user.disable', '禁用用户', 'user'),
  ('user.delete', '删除用户', 'user'),
  ('user.export', '导出用户', 'user'),
  ('organization.view', '查看组织', 'organization'),
  ('organization.create', '创建组织', 'organization'),
  ('organization.update', '修改组织', 'organization'),
  ('organization.delete', '删除组织', 'organization'),
  ('organization.manage_members', '管理组织成员', 'organization'),
  ('organization.manage_settings', '管理组织设置', 'organization'),
  ('department.view', '查看部门', 'department'),
  ('department.create', '创建部门', 'department'),
  ('department.update', '修改部门', 'department'),
  ('department.delete', '删除部门', 'department'),
  ('department.manage_members', '管理部门成员', 'department'),
  ('team.view', '查看团队', 'team'),
  ('team.create', '创建团队', 'team'),
  ('team.update', '修改团队', 'team'),
  ('team.delete', '删除团队', 'team'),
  ('team.manage_members', '管理团队成员', 'team'),
  ('workspace.view', '查看工作空间', 'workspace'),
  ('workspace.create', '创建工作空间', 'workspace'),
  ('workspace.update', '修改工作空间', 'workspace'),
  ('workspace.archive', '归档工作空间', 'workspace'),
  ('workspace.delete', '删除工作空间', 'workspace'),
  ('workspace.manage_members', '管理工作空间成员', 'workspace'),
  ('project.view', '查看项目', 'project'),
  ('project.create', '创建项目', 'project'),
  ('project.update', '修改项目', 'project'),
  ('project.archive', '归档项目', 'project'),
  ('project.delete', '删除项目', 'project'),
  ('project.manage_members', '管理项目成员', 'project'),
  ('project.manage_workflow', '管理项目工作流', 'project'),
  ('project.manage_fields', '管理自定义字段', 'project'),
  ('task.view', '查看任务', 'task'),
  ('task.create', '创建任务', 'task'),
  ('task.update', '修改任务', 'task'),
  ('task.assign', '分配任务', 'task'),
  ('task.delete', '删除任务', 'task'),
  ('task.archive', '归档任务', 'task'),
  ('task.complete', '完成任务', 'task'),
  ('task.comment', '评论任务', 'task'),
  ('task.attach_file', '上传附件', 'task'),
  ('task.export', '导出任务', 'task'),
  ('task.bulk_update', '批量修改任务', 'task'),
  ('calendar.view', '查看日历', 'calendar'),
  ('calendar.create', '创建日历', 'calendar'),
  ('calendar.update', '修改日历', 'calendar'),
  ('calendar.delete', '删除日历', 'calendar'),
  ('calendar.manage_shared_calendar', '管理共享日历', 'calendar'),
  ('tag.view', '查看标签', 'tag'),
  ('tag.create', '创建标签', 'tag'),
  ('tag.update', '修改标签', 'tag'),
  ('tag.delete', '删除标签', 'tag'),
  ('tag.merge', '合并标签', 'tag'),
  ('notification.view', '查看通知', 'notification'),
  ('notification.manage_preference', '管理通知偏好', 'notification'),
  ('operation.view_dashboard', '查看运营仪表盘', 'operation'),
  ('operation.manage_announcement', '管理公告', 'operation'),
  ('operation.manage_feature_flag', '管理功能开关', 'operation'),
  ('operation.manage_system_config', '管理系统配置', 'operation'),
  ('operation.manage_job', '管理后台任务', 'operation'),
  ('audit.view', '查看审计日志', 'audit'),
  ('audit.export', '导出审计日志', 'audit'),
  ('security_log.view', '查看安全日志', 'audit'),
  ('api_log.view', '查看 API 日志', 'audit'),
  ('job_log.view', '查看任务执行日志', 'audit'),
  ('role.view', '查看角色', 'role'),
  ('role.create', '创建角色', 'role'),
  ('role.update', '修改角色', 'role'),
  ('role.delete', '删除角色', 'role'),
  ('role.assign', '分配角色', 'role')
on conflict (code) do nothing;

insert into roles (organization_id, code, name, description, scope, is_system, status) values
  (null, 'platform_admin', '平台超级管理员', '跨组织平台管理', 'platform', true, 'active'),
  (null, 'system_admin', '系统管理员', '系统运行配置', 'platform', true, 'active'),
  (null, 'operation_admin', '运营管理员', '运营与公告管理', 'platform', true, 'active'),
  (null, 'security_admin', '安全管理员', '安全与审计', 'platform', true, 'active'),
  (null, 'auditor', '审计员', '只读审计', 'platform', true, 'active')
on conflict do nothing;

insert into role_permissions (role_id, permission_code, data_scope)
select r.id, p.code, 'platform'
from roles r
join permissions p on true
where r.code = 'platform_admin' and r.organization_id is null
on conflict do nothing;

insert into role_permissions (role_id, permission_code, data_scope)
select r.id, p.code, 'platform'
from roles r
join permissions p on p.category in ('operation', 'audit')
where r.code = 'operation_admin' and r.organization_id is null
on conflict do nothing;

insert into role_permissions (role_id, permission_code, data_scope)
select r.id, p.code, 'platform'
from roles r
join permissions p on p.category in ('audit', 'security_log')
where r.code = 'auditor' and r.organization_id is null
on conflict do nothing;

insert into system_configs (key, value, description) values
  ('upload.max_size_bytes', '26214400', '单个上传文件大小上限'),
  ('task.default_status', 'todo', '默认任务状态'),
  ('reminder.default_minutes_before', '60', '默认提前提醒分钟数'),
  ('audit.retention_days', '180', '审计日志保留天数')
on conflict (key) do nothing;

insert into feature_flags (key, enabled, description, scope) values
  ('okr', false, '目标与 OKR 模块', 'global'),
  ('automation', false, '自动化规则引擎', 'global'),
  ('ai_assistant', false, 'AI 助手', 'global')
on conflict (key) do nothing;
