#!/usr/bin/env bash
# Nexum WorkOS 压测编排：准备数据 → 分场景压测 → 读取服务端指标
# 前置：API 已启动（java-api）、数据库可连接；本机无 psql 时自动使用 workos-db 容器
set -euo pipefail
cd "$(dirname "$0")/.."

API=${API:-http://localhost:8080/api}
PG_URL=${PG_URL:-postgres://workos:workos@localhost:35432/workos}
STAMP=${STAMP:-$(date +%s)}
SEED=${SEED_TASKS:-5000}
DURATION=${DURATION:-15}
CONCURRENCY=${CONCURRENCY:-25}
# 默认场景覆盖读、写、评论与交付中心（运营摘要 / 审批门禁）；export 会真实写文件，默认不跑
SCENARIOS=${SCENARIOS:-"read deep write comment ops approve mixed"}
EXTRA_SCENARIOS=${EXTRA_SCENARIOS:-""}

say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

# 优先使用本机 psql，缺失时回退到 workos-db 容器内的 psql
psql_run() {
  if command -v psql >/dev/null 2>&1; then
    psql "$PG_URL" "$@"
  else
    docker exec -i "${DB_CONTAINER:-workos-db}" psql -U "${PG_USER:-workos}" -d "${PG_DB:-workos}" "$@"
  fi
}

say "1. 注册压测账号并创建项目"
REG=$(curl -s -X POST "$API/auth/register" -H 'Content-Type: application/json' \
  -d "{\"username\":\"perf$STAMP\",\"email\":\"perf$STAMP@workos.dev\",\"password\":\"Passw0rd!\",\"nickname\":\"Perf\"}")
TOKEN=$(echo "$REG" | jq -r '.data.token')
USER_ID=$(echo "$REG" | jq -r '.data.user.id')
ORG=$(curl -s -X POST "$API/organizations" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"name\":\"压测组织 $STAMP\",\"code\":\"perf-$STAMP\"}")
ORG_ID=$(echo "$ORG" | jq -r '.data.id')
WORKSPACE_ID=$(curl -s "$API/workspaces?organizationId=$ORG_ID" -H "Authorization: Bearer $TOKEN" | jq -r '.data[0].id')
PROJ=$(curl -s -X POST "$API/projects?organizationId=$ORG_ID" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d "{\"name\":\"压测项目 $STAMP\",\"code\":\"perf-$STAMP\",\"workspaceId\":\"$WORKSPACE_ID\"}")
PROJECT_ID=$(echo "$PROJ" | jq -r '.data.id')
echo "token/org/project = ${TOKEN:0:12}... / $ORG_ID / $PROJECT_ID"

say "2. 灌入 $SEED 条任务与评论"
psql_run -v project_id="$PROJECT_ID" -v user_id="$USER_ID" -v count="$SEED" -f - \
  < script/seed-volume.sql >/dev/null
psql_run -tAc "select count(*) from tasks where project_id = '$PROJECT_ID'" | xargs echo "任务数："

TASK_ID=$(curl -s "$API/tasks?projectId=$PROJECT_ID&size=1" -H "Authorization: Bearer $TOKEN" | jq -r '.data.items[0].id')
echo "样本任务：$TASK_ID"

export TOKEN PROJECT_ID TASK_ID API DURATION CONCURRENCY
for scenario in $SCENARIOS $EXTRA_SCENARIOS; do
  say "3.$scenario 场景（并发 ${CONCURRENCY}，${DURATION}s）"
  SCENARIO=$scenario node script/loadtest.mjs | tee "/tmp/loadtest-$scenario.json" | jq -c '{scenario, rps, errors, errorRate, p50:.latencyMs.p50, p95:.latencyMs.p95, p99:.latencyMs.p99}'
done

say "4. 交付中心导出与运营摘要抽样（真实链路，单次）"
curl -s -X POST "$API/projects/$PROJECT_ID/exports" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -H "Idempotency-Key: lt-export-$STAMP" \
  -d '{"type":"tasks"}' | jq -c '{exportId:.data.id, status:.data.status}'
sleep 2
EXPORT_ID=$(curl -s "$API/projects/$PROJECT_ID/exports?size=1" -H "Authorization: Bearer $TOKEN" | jq -r '.data.items[0].id')
curl -s "$API/exports/$EXPORT_ID" -H "Authorization: Bearer $TOKEN" \
  | jq -c '{status:.data.status, totalRows:.data.totalRows, exportedRows:.data.exportedRows, progress:.data.progressPercent}'
curl -s "$API/projects/$PROJECT_ID/ops-summary" -H "Authorization: Bearer $TOKEN" \
  | jq -c '{totalTasks:.data.summary.totalTasks, openTasks:.data.summary.openTasks, failureRate:.data.summary.failureRate, windowHours:.data.windowHours}'

say "5. 服务端指标（p50/p95/p99、连接池）"
# 运行指标需要平台管理员，未提供 ADMIN_TOKEN 时跳过
if [ -n "${ADMIN_TOKEN:-}" ]; then
  curl -s "$API/admin/perf/summary" -H "Authorization: Bearer $ADMIN_TOKEN" | jq '.data'
else
  echo "未设置 ADMIN_TOKEN，跳过服务端指标读取（登录平台管理员后重跑本步即可）"
fi
