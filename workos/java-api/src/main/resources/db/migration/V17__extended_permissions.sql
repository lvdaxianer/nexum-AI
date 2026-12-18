-- 高级企业域权限目录：与 Perm.java 常量一一对应，供角色配置与 /api/permissions 目录使用。
insert into permissions (code, name, category) values
  ('goal.view', '查看目标', 'goal'),
  ('goal.create', '创建目标', 'goal'),
  ('goal.update', '修改目标', 'goal'),
  ('goal.delete', '删除目标', 'goal'),
  ('goal.score', '目标评分', 'goal'),
  ('worklog.view', '查看工时', 'worklog'),
  ('worklog.create', '登记工时', 'worklog'),
  ('worklog.approve', '审批工时', 'worklog'),
  ('capacity.view', '查看容量', 'capacity'),
  ('capacity.manage', '管理资源分配', 'capacity'),
  ('form.view', '查看表单', 'form'),
  ('form.create', '创建表单', 'form'),
  ('form.update', '修改表单', 'form'),
  ('form.delete', '删除表单', 'form'),
  ('approval.view', '查看审批', 'approval'),
  ('approval.submit', '提交申请', 'approval'),
  ('approval.act', '执行审批', 'approval'),
  ('knowledge.view', '查看知识库', 'knowledge'),
  ('knowledge.create', '创建知识页面', 'knowledge'),
  ('knowledge.update', '修改知识页面', 'knowledge'),
  ('knowledge.delete', '删除知识页面', 'knowledge'),
  ('knowledge.publish', '发布知识页面', 'knowledge'),
  ('ticket.view', '查看工单', 'ticket'),
  ('ticket.create', '创建工单', 'ticket'),
  ('ticket.update', '修改工单', 'ticket'),
  ('ticket.assign', '分派工单', 'ticket'),
  ('ticket.close', '关闭工单', 'ticket'),
  ('release.view', '查看发布', 'release'),
  ('release.manage', '管理发布', 'release'),
  ('release.deploy', '执行部署', 'release'),
  ('change.view', '查看变更', 'change'),
  ('change.create', '创建变更', 'change'),
  ('change.approve', '审批变更', 'change'),
  ('incident.view', '查看事件', 'incident'),
  ('incident.create', '创建事件', 'incident'),
  ('incident.manage', '管理事件', 'incident'),
  ('risk.view', '查看风险', 'risk'),
  ('risk.manage', '管理风险与合规', 'risk'),
  ('asset.view', '查看资产', 'asset'),
  ('asset.manage', '管理资产与许可', 'asset')
on conflict (code) do nothing;

-- 平台超级管理员拥有全部新权限
insert into role_permissions (role_id, permission_code, data_scope)
select r.id, p.code, 'platform'
from roles r
join permissions p on p.category in (
  'goal', 'worklog', 'capacity', 'form', 'approval', 'knowledge',
  'ticket', 'release', 'change', 'incident', 'risk', 'asset'
)
where r.code = 'platform_admin' and r.organization_id is null
on conflict do nothing;

insert into system_configs (key, value, description) values
  ('worklog.daily_limit_minutes', '600', '单日工时上限（分钟）'),
  ('worklog.weekly_limit_minutes', '3000', '单周工时上限（分钟）'),
  ('approval.finance_threshold', '10000', '采购申请自动增加财务审批的金额阈值'),
  ('sla.default_response_minutes', '60', '默认首次响应 SLA'),
  ('sla.default_resolve_minutes', '480', '默认解决 SLA'),
  ('calendar.workday_start_hour', '9', '工作时间开始小时（组织时区）'),
  ('calendar.workday_end_hour', '18', '工作时间结束小时（组织时区）')
on conflict (key) do nothing;
