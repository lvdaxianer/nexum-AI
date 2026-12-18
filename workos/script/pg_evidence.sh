#!/usr/bin/env bash
# PostgreSQL 侧证据采集：EXPLAIN ANALYZE + pg_stat_statements + pgbench 直连天花板
# 用法：PROJECT_ID=xxx TASK_ID=yyy bash script/pg_evidence.sh [explain|statements|pgbench|all]
set -uo pipefail
PROJECT_ID=${PROJECT_ID:?需要 PROJECT_ID}
TASK_ID=${TASK_ID:?需要 TASK_ID}
DB_CONTAINER=${DB_CONTAINER:-workos-db}
STEP=${1:-all}

psql_q() { docker exec -i "$DB_CONTAINER" psql -U workos -d workos "$@"; }

if [ "$STEP" = "explain" ] || [ "$STEP" = "all" ]; then
  echo "== 1. count(*)（列表总数） =="
  psql_q -c "explain (analyze, buffers) select count(*) from tasks t where t.project_id = '$PROJECT_ID' and t.deleted_at is null;"
  echo "== 2. 列表首页（含子任务相关子查询） =="
  psql_q -c "explain (analyze, buffers) select t.id, t.number, t.title,
       (select count(*) from tasks s where s.parent_id = t.id and s.deleted_at is null) as subtask_total,
       (select count(*) from tasks s where s.parent_id = t.id and s.deleted_at is null and s.status = 'done') as subtask_done
  from tasks t where t.project_id = '$PROJECT_ID' and t.deleted_at is null
  order by t.created_at desc limit 20 offset 0;"
  echo "== 3. 深分页 offset 2000 =="
  psql_q -c "explain (analyze, buffers) select t.id from tasks t where t.project_id = '$PROJECT_ID' and t.deleted_at is null
  order by t.created_at desc limit 50 offset 2000;"
  echo "== 4. 单任务详情 =="
  psql_q -c "explain (analyze, buffers) select * from tasks where id = '$TASK_ID';"
  echo "== 5. tasks 表访问统计（seq/idx 扫描累计） =="
  psql_q -c "select relname, seq_scan, idx_scan, n_tup_ins, n_tup_upd, n_dead_tup from pg_stat_user_tables
              where relname in ('tasks','notifications','comments','idempotency_keys') order by relname;"
fi

if [ "$STEP" = "statements" ] || [ "$STEP" = "all" ]; then
  echo "== 6. pg_stat_statements（按总执行时间排序） =="
  psql_q -c "select calls, round(total_exec_time::numeric, 1) as total_ms,
                    round(mean_exec_time::numeric, 3) as mean_ms, rows, left(query, 110) as query
               from pg_stat_statements where query not like '%pg_stat_statements%'
              order by total_exec_time desc limit 12;"
fi

if [ "$STEP" = "pgbench" ] || [ "$STEP" = "all" ]; then
  echo "== 7. pgbench 直连天花板（只跑列表两条 SQL，不含 API 开销） =="
  cat > /tmp/pgbench_list.sql <<SQL
select count(*) from tasks t where t.project_id = '$PROJECT_ID' and t.deleted_at is null;
select t.id, t.number, t.title,
       (select count(*) from tasks s where s.parent_id = t.id and s.deleted_at is null),
       (select count(*) from tasks s where s.parent_id = t.id and s.deleted_at is null and s.status = 'done')
  from tasks t where t.project_id = '$PROJECT_ID' and t.deleted_at is null
 order by t.created_at desc limit 20 offset 0;
SQL
  cat > /tmp/pgbench_detail.sql <<SQL
select * from tasks where id = '$TASK_ID';
SQL
  docker cp /tmp/pgbench_list.sql "$DB_CONTAINER":/tmp/pgbench_list.sql >/dev/null
  docker cp /tmp/pgbench_detail.sql "$DB_CONTAINER":/tmp/pgbench_detail.sql >/dev/null
  for c in 1 10 20 40; do
    echo "--- pgbench list 场景 -c $c（10s，仅 count+list）---"
    docker exec -i "$DB_CONTAINER" pgbench -U workos -d workos -n -c "$c" -j 2 -T 10 -f /tmp/pgbench_list.sql 2>&1 | grep -E "number of transactions actually|tps|latency average|failed"
  done
  echo "--- pgbench 单条详情 -c 20（10s）---"
  docker exec -i "$DB_CONTAINER" pgbench -U workos -d workos -n -c 20 -j 2 -T 10 -f /tmp/pgbench_detail.sql 2>&1 | grep -E "number of transactions actually|tps|latency average|failed"
fi
