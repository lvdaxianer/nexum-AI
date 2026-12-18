-- 长时稳定性演练数据准备：为指定项目造真实分布的任务、里程碑、状态历史、评论与通知
-- 用法：psql "$WORKOS_DB_URL" -v project_id=... -v owner_id=... -v m1=... -v m2=... -v m3=... -v count=5000 -f script/seed-stability.sql
-- 说明：状态取项目默认工作流中的真实状态，避免造出工作流里不存在的状态导致后续审批/汇总口径失真
insert into milestones (organization_id, project_id, name, description, due_at, sort_order)
select p.organization_id, p.id, v.name, v.description, now() + (v.days || ' days')::interval, v.sort_order
  from projects p,
       (values ('M1 需求与设计', '需求澄清、方案设计与评审', 7, 1),
               ('M2 开发与联调', '编码、联调与自测', 21, 2),
               ('M3 验收与上线', '客户验收、上线与复盘', 35, 3)) as v(name, description, days, sort_order)
 where p.id = :'project_id'
   and not exists (select 1 from milestones m where m.project_id = p.id and m.name = v.name);

-- 任务：状态按真实占比分布（草稿/待评审/已批准/执行中/待验收/完成/阻塞）
insert into tasks (organization_id, workspace_id, project_id, number, title, description, type, status, priority,
                   creator_id, assignee_id, milestone_id, progress, completed_at, due_at, blocked_reason,
                   created_at, updated_at, position)
select p.organization_id,
       p.workspace_id,
       p.id,
       'S-' || g,
       '稳定性任务 ' || g,
       '稳定性演练数据：' || g || ' 号任务，用于长时混合负载与一致性巡检',
       'task',
       case
         when g % 100 < 40 then 'draft'
         when g % 100 < 55 then 'pending_review'
         when g % 100 < 65 then 'approved'
         when g % 100 < 85 then 'in_progress'
         when g % 100 < 93 then 'pending_acceptance'
         when g % 100 < 99 then 'done'
         else 'blocked'
       end,
       (array['low', 'medium', 'high', 'urgent'])[1 + (g % 4)],
       :'owner_id',
       (array[:'owner_id', :'m1', :'m2', :'m3']::uuid[])[1 + (g % 4)],
       (select m.id from milestones m where m.project_id = p.id order by m.sort_order limit 1 offset (g % 3)),
       case when g % 100 >= 93 and g % 100 < 99 then 100 else (g * 7) % 100 end,
       case when g % 100 >= 93 and g % 100 < 99 then now() - ((g % 20) || ' hours')::interval else null end,
       now() + ((g % 40) - 10 || ' days')::interval,
       case when g % 100 >= 99 then '等待外部依赖：第三方接口未就绪' else null end,
       now() - ((g % 43200) || ' minutes')::interval,
       now() - ((g % 1440) || ' minutes')::interval,
       g
  from projects p, generate_series(1, :count) g
 where p.id = :'project_id'
on conflict do nothing;

-- 状态历史：draft → 当前状态，完成的任务再补一条 in_progress → done，供审批耗时与吞吐口径使用
insert into task_status_history (organization_id, project_id, task_id, from_status, to_status, actor_id, actor_name,
                                 reason, source, created_at)
select t.organization_id, t.project_id, t.id, case when t.status = 'draft' then null else 'draft' end, t.status,
       :'owner_id', 'perf-owner', '稳定性演练造数', 'seed', t.created_at + interval '1 minute'
  from tasks t
 where t.project_id = :'project_id'
   and not exists (select 1 from task_status_history h where h.task_id = t.id);

insert into task_status_history (organization_id, project_id, task_id, from_status, to_status, actor_id, actor_name,
                                 reason, source, created_at)
select t.organization_id, t.project_id, t.id, 'in_progress', 'done', :'owner_id', 'perf-owner', '验收通过', 'seed',
       coalesce(t.completed_at, now())
  from tasks t
 where t.project_id = :'project_id' and t.status = 'done'
   and not exists (select 1 from task_status_history h where h.task_id = t.id and h.to_status = 'done');

-- 评论：覆盖最近任务，制造真实的评论读取与写入基数
insert into comments (task_id, author_id, content, created_at)
select t.id,
       (array[:'owner_id', :'m1', :'m2', :'m3']::uuid[])[1 + (g % 4)],
       '评论 ' || g || '：' || t.number || ' 的讨论记录',
       now() - ((g % 2000) || ' minutes')::interval
  from (select id, number from tasks where project_id = :'project_id' order by number limit 500) t,
       generate_series(1, 3) g
on conflict do nothing;

-- 通知：带 dedupe_key 的历史通知，重复键会被唯一索引拦下（验证去重语义仍然成立）
insert into notifications (user_id, organization_id, type, title, content, resource_type, resource_id, is_read,
                           dedupe_key, created_at)
select (array[:'owner_id', :'m1', :'m2', :'m3']::uuid[])[1 + (split_part(t.number, '-', 2)::int % 4)],
       t.organization_id,
       'task.status_changed',
       '任务状态更新：' || t.number,
       t.title,
       'task',
       t.id,
       (split_part(t.number, '-', 2)::int % 3 = 0),
       'seed:status:' || t.id,
       t.updated_at
  from tasks t
 where t.project_id = :'project_id' and t.number like 'S-%'
on conflict do nothing;

select (select count(*) from tasks where project_id = :'project_id') as tasks,
       (select count(*) from comments c join tasks t on t.id = c.task_id where t.project_id = :'project_id') as comments,
       (select count(*) from task_status_history where project_id = :'project_id') as histories,
       (select count(*) from notifications n join tasks t on t.id = n.resource_id where t.project_id = :'project_id')
         as notifications,
       (select count(*) from milestones where project_id = :'project_id') as milestones;
