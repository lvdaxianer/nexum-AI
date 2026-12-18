-- 压测数据准备：为指定项目批量造任务与评论，用于验证深分页与索引效果
-- 用法：psql "$WORKOS_DB_URL" -v project_id=... -v user_id=... -v count=5000 -f script/seed-volume.sql
insert into tasks (organization_id, workspace_id, project_id, number, title, description, type, status,
                   priority, creator_id, assignee_id, created_at, updated_at)
select p.organization_id,
       p.workspace_id,
       p.id,
       'L-' || g,
       '压测任务 ' || g,
       '压测描述：用于验证列表与深分页性能 ' || g,
       'task',
       (array['todo', 'in_progress', 'review', 'done'])[1 + (g % 4)],
       (array['low', 'medium', 'high'])[1 + (g % 3)],
       :'user_id',
       :'user_id',
       now() - (g || ' minutes')::interval,
       now() - (g || ' minutes')::interval
  from projects p, generate_series(1, :count) g
 where p.id = :'project_id'
on conflict do nothing;

-- 为前 500 个任务补评论，覆盖评论列表读取路径
insert into comments (task_id, author_id, content, created_at)
select t.id, :'user_id', '压测评论 ' || t.number || ' #' || g, now() - (g || ' minutes')::interval
  from (select id, number from tasks where project_id = :'project_id' order by created_at desc limit 500) t,
       generate_series(1, 3) g
on conflict do nothing;

select count(*) as tasks, (select count(*) from comments c join tasks t on t.id = c.task_id
  where t.project_id = :'project_id') as comments
  from tasks where project_id = :'project_id';
