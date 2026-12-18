-- 任务位置索引：insert 时 select max(position) 避免全表扫描。
-- 原语句在 72k 任务的 project 上执行 34ms/次（Seq Scan 82k 行），
-- 是写入路径的最大单点开销，并发写入时因 buffer 争用进一步放大。
create index if not exists ix_tasks_project_position
    on tasks (project_id, position desc)
    where deleted_at is null;
