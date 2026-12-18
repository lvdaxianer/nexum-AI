-- 交付中心兼容迁移：历史项目仍以 todo / reviewing / backlog 作为活动状态，
-- 补上它们进入评审与草稿的迁移边，保证「草稿 → 待评审 → 已批准」在既有项目上同样可用。
insert into workflow_transitions (project_id, from_state, to_state, require_comment)
select p.id, v.from_state, v.to_state, false
  from projects p
 cross join (values
   ('todo', 'pending_review'),
   ('reviewing', 'pending_review'),
   ('backlog', 'pending_review'),
   ('todo', 'draft')
 ) as v(from_state, to_state)
 where p.deleted_at is null
on conflict (project_id, from_state, to_state) do nothing;
