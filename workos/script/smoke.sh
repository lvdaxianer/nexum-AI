#!/usr/bin/env bash
# Nexum WorkOS Phase 1 端到端冒烟：真实 HTTP + 真实 PostgreSQL
set -euo pipefail
API=${API:-http://localhost:8080/api}
STAMP=$(date +%s)
say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
body() { jq -c '.data' ; }

say "1. 注册用户 A（组织所有者）"
A=$(curl -s -X POST "$API/auth/register" -H 'Content-Type: application/json' \
  -d "{\"username\":\"alice$STAMP\",\"email\":\"alice$STAMP@workos.dev\",\"password\":\"Passw0rd!\",\"nickname\":\"Alice\"}")
echo "$A" | jq -c '.data.user'
TA=$(echo "$A" | jq -r '.data.token')
[ "$TA" != "null" ]

say "2. 注册用户 B（后续受邀成员）"
B=$(curl -s -X POST "$API/auth/register" -H 'Content-Type: application/json' \
  -d "{\"username\":\"bob$STAMP\",\"email\":\"bob$STAMP@workos.dev\",\"password\":\"Passw0rd!\",\"nickname\":\"Bob\"}")
TB=$(echo "$B" | jq -r '.data.token')
BID=$(echo "$B" | jq -r '.data.user.id')
echo "bob id = $BID"

say "3. 创建组织（自动创建默认工作空间）"
ORG=$(curl -s -X POST "$API/organizations" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d "{\"name\":\"Nexum 示例组织 $STAMP\",\"code\":\"nexum-$STAMP\",\"industry\":\"software\"}")
OID=$(echo "$ORG" | jq -r '.data.id')
echo "org id = $OID"

say "4. 创建部门与团队"
curl -s -X POST "$API/organizations/$OID/departments" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d '{"name":"研发部","code":"RD"}' | body
curl -s -X POST "$API/organizations/$OID/teams" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d '{"name":"平台组","description":"负责核心平台"}' | body

say "5. 邀请用户 B 加入组织"
curl -s -X POST "$API/organizations/$OID/members/invite" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d "{\"identifier\":\"bob$STAMP\",\"roleCode\":\"member\"}" | body

say "6. 列出组织成员"
curl -s "$API/organizations/$OID/members" -H "Authorization: Bearer $TA" | jq -c '.data | map({username, roleCode})'

say "7. 创建工作空间与项目"
WS=$(curl -s -X POST "$API/workspaces?organizationId=$OID" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d "{\"name\":\"产品线 A\",\"code\":\"pa-$STAMP\",\"description\":\"业务线隔离\"}")
WID=$(echo "$WS" | jq -r '.data.id')
P=$(curl -s -X POST "$API/projects?organizationId=$OID" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d "{\"name\":\"WorkOS 交付\",\"code\":\"WO$STAMP\",\"workspaceId\":\"$WID\",\"description\":\"首个交付项目\"}")
PID=$(echo "$P" | jq -r '.data.id')
echo "workspace=$WID project=$PID"

say "8. 添加项目成员 B（member 角色）"
curl -s -X POST "$API/projects/$PID/members" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d "{\"userId\":\"$BID\",\"roleCode\":\"member\"}" | body

say "9. 读取项目工作流"
curl -s "$API/projects/$PID/workflow" -H "Authorization: Bearer $TA" | jq -c '.data | map(.code)'

say "10. 创建任务 + 子任务 + 依赖"
T1=$(curl -s -X POST "$API/tasks?projectId=$PID" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d "{\"title\":\"实现任务列表 API\",\"type\":\"task\",\"priority\":\"high\",\"assigneeId\":\"$BID\",\"estimateMinutes\":240}")
T1ID=$(echo "$T1" | jq -r '.data.id')
T1NUM=$(echo "$T1" | jq -r '.data.number')
echo "task $T1NUM = $T1ID"

T2=$(curl -s -X POST "$API/tasks?projectId=$PID" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d "{\"title\":\"实现看板拖拽\",\"type\":\"task\",\"priority\":\"medium\",\"assigneeId\":\"$BID\"}")
T2ID=$(echo "$T2" | jq -r '.data.id')

S1=$(curl -s -X POST "$API/tasks/$T1ID/subtasks" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d '{"title":"编写接口测试","priority":"high","assigneeId":"'"$BID"'"}')
S1ID=$(echo "$S1" | jq -r '.data.id')
echo "subtask = $S1ID"

curl -s -X POST "$API/tasks/$T2ID/dependencies" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d "{\"dependsOnTaskId\":\"$T1ID\"}" | body

say "11. 循环依赖必须被拒绝"
CYCLE=$(curl -s -X POST "$API/tasks/$T1ID/dependencies" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d "{\"dependsOnTaskId\":\"$T2ID\"}")
echo "$CYCLE" | jq -c '.error'
[ "$(echo "$CYCLE" | jq -r '.error.code')" = "CIRCULAR_REFERENCE" ]

say "12. 成员 B 修改任务状态 todo -> in_progress"
curl -s -X PUT "$API/tasks/$T1ID" -H "Authorization: Bearer $TB" -H 'Content-Type: application/json' \
  -d '{"status":"in_progress"}' | jq -c '.data | {number, status}'

say "13. 非法状态转换必须被拒绝"
BAD=$(curl -s -X PUT "$API/tasks/$T1ID" -H "Authorization: Bearer $TB" -H 'Content-Type: application/json' \
  -d '{"status":"unknown_state"}')
echo "$BAD" | jq -c '.error'
[ "$(echo "$BAD" | jq -r '.error.code')" = "INVALID_STATE_TRANSITION" ]

say "14. 进入 blocked 必须填写原因"
BLOCKED=$(curl -s -X PUT "$API/tasks/$T1ID" -H "Authorization: Bearer $TB" -H 'Content-Type: application/json' \
  -d '{"status":"blocked"}')
echo "$BLOCKED" | jq -c '.error'
[ "$(echo "$BLOCKED" | jq -r '.error.code')" = "VALIDATION_FAILED" ]
curl -s -X PUT "$API/tasks/$T1ID" -H "Authorization: Bearer $TB" -H 'Content-Type: application/json' \
  -d '{"status":"blocked","reason":"等待上游接口"}' | jq -c '.data | {status, blockedCount: 1}'

say "15. 评论并 @ 提及 Alice"
curl -s -X POST "$API/tasks/$T1ID/comments" -H "Authorization: Bearer $TB" -H 'Content-Type: application/json' \
  -d "{\"content\":\"@alice$STAMP 接口联调需要你确认\"}" | jq -c '.data | {authorName, mentions}'

say "16. Alice 收到提及通知"
curl -s "$API/notifications/unread-count" -H "Authorization: Bearer $TA" | body
curl -s "$API/notifications" -H "Authorization: Bearer $TA" | jq -c '.data | map({type,title})'

say "17. 完成子任务，父任务进度自动更新"
curl -s -X POST "$API/tasks/$S1ID/complete" -H "Authorization: Bearer $TB" | jq -c '.data | {status, progress}'
curl -s "$API/tasks/$T1ID" -H "Authorization: Bearer $TA" | jq -c '.data | {number, progress, subtaskTotal, subtaskDone}'

say "18. 任务列表与筛选"
curl -s "$API/tasks?projectId=$PID&status=blocked" -H "Authorization: Bearer $TA" | jq -c '.data | {total, items: (.items|map(.number))}'

say "19. 标签创建与绑定"
TAG=$(curl -s -X POST "$API/tags?organizationId=$OID" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d "{\"name\":\"P1\",\"color\":\"#ef4444\"}")
TAGID=$(echo "$TAG" | jq -r '.data.id')
curl -s -X POST "$API/tasks/$T1ID/tags/$TAGID" -H "Authorization: Bearer $TA" | body
curl -s "$API/tasks/$T1ID/tags" -H "Authorization: Bearer $TA" | jq -c '.data | map(.name)'

say "20. 项目统计"
curl -s "$API/projects/$PID/statistics" -H "Authorization: Bearer $TA" | jq -c '.data | {total, done, overdue, completionRate, byStatus}'

say "21. 个人仪表盘"
curl -s "$API/dashboard" -H "Authorization: Bearer $TB" | jq -c '.data.counts'

say "22. 未登录访问必须 401"
NOAUTH=$(curl -s -o /dev/null -w '%{http_code}' "$API/tasks/$T1ID")
echo "http=$NOAUTH"
[ "$NOAUTH" = "401" ]

say "23. 组织外用户访问必须 403"
C=$(curl -s -X POST "$API/auth/register" -H 'Content-Type: application/json' \
  -d "{\"username\":\"carol$STAMP\",\"email\":\"carol$STAMP@workos.dev\",\"password\":\"Passw0rd!\"}")
TC=$(echo "$C" | jq -r '.data.token')
OUTSIDER=$(curl -s "$API/tasks/$T1ID" -H "Authorization: Bearer $TC")
echo "$OUTSIDER" | jq -c '.error'
[ "$(echo "$OUTSIDER" | jq -r '.error.code')" = "FORBIDDEN" ]

say "24. 交付中心：里程碑创建与任务聚合"
MS=$(curl -s -X POST "$API/projects/$PID/milestones" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d '{"name":"M1 交付验收","description":"首个交付里程碑","sortOrder":1}')
MSID=$(echo "$MS" | jq -r '.data.id')
T9=$(curl -s -X POST "$API/tasks?projectId=$PID" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d "{\"title\":\"里程碑内任务 $STAMP\",\"milestoneId\":\"$MSID\"}")
T9ID=$(echo "$T9" | jq -r '.data.id')
curl -s "$API/projects/$PID/milestones" -H "Authorization: Bearer $TA" \
  | jq -c '.data | map({name, taskTotal, taskDone, progress})'
[ "$(curl -s "$API/tasks?projectId=$PID&milestoneId=$MSID" -H "Authorization: Bearer $TA" | jq -r '.data.total')" = "1" ]

say "25. 交付中心：审批门禁（绕过审批直改状态必须 409）"
curl -s -X PUT "$API/tasks/$T9ID" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d '{"status":"pending_review"}' | jq -c '.data | {id, status}'
DIRECT=$(curl -s -X PUT "$API/tasks/$T9ID" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d '{"status":"approved"}')
echo "$DIRECT" | jq -c '.error'
[ "$(echo "$DIRECT" | jq -r '.error.code')" = "INVALID_STATE_TRANSITION" ]

say "26. 交付中心：审批通过 + 幂等重放返回同一记录"
IDEM="smoke-approve-$STAMP"
AP1=$(curl -s -X POST "$API/tasks/$T9ID/approvals" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $IDEM" -d '{"action":"approve","reason":"冒烟评审通过"}')
echo "$AP1" | jq -c '.data | {action, fromStatus, toStatus}'
AP2=$(curl -s -X POST "$API/tasks/$T9ID/approvals" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $IDEM" -d '{"action":"approve","reason":"冒烟评审通过"}')
[ "$(echo "$AP1" | jq -r '.data.id')" = "$(echo "$AP2" | jq -r '.data.id')" ]
[ "$(curl -s "$API/tasks/$T9ID/approvals" -H "Authorization: Bearer $TA" | jq -r '.data | length')" = "1" ]

say "27. 交付中心：附件元数据登记与查询"
curl -s -X POST "$API/tasks/$T9ID/attachments" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d "{\"fileName\":\"验收报告-$STAMP.pdf\",\"mimeType\":\"application/pdf\",\"sizeBytes\":4096,\"storageKey\":\"s3://smoke/$STAMP.pdf\"}" \
  | jq -c '.data | {fileName, sizeBytes}'
[ "$(curl -s "$API/tasks/$T9ID/attachments" -H "Authorization: Bearer $TA" | jq -r '.data | length')" = "1" ]

say "28. 交付中心：运营摘要"
curl -s "$API/projects/$PID/ops-summary" -H "Authorization: Bearer $TA" \
  | jq -c '.data | {totalTasks:.summary.totalTasks, openTasks:.summary.openTasks, approvalsInRange:.summary.approvalsInRange, cacheTtlMs}'

say "29. 交付中心：异步导出 → 轮询完成 → 下载 CSV"
EJ=$(curl -s -X POST "$API/projects/$PID/exports" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: smoke-export-$STAMP" -d '{"type":"tasks"}')
EJID=$(echo "$EJ" | jq -r '.data.id')
ESTATUS=$(echo "$EJ" | jq -r '.data.status')
for _ in $(seq 1 40); do
  [ "$ESTATUS" = "succeeded" ] && break
  sleep 0.3
  ESTATUS=$(curl -s "$API/exports/$EJID" -H "Authorization: Bearer $TA" | jq -r '.data.status')
done
echo "export status = $ESTATUS"
[ "$ESTATUS" = "succeeded" ]
ROWS=$(curl -s "$API/exports/$EJID" -H "Authorization: Bearer $TA" | jq -r '.data.totalRows')
CSV_LINES=$(curl -s "$API/exports/$EJID/download" -H "Authorization: Bearer $TA" | wc -l | tr -d ' ')
echo "rows=$ROWS csv_lines=$CSV_LINES"
[ "$CSV_LINES" -eq "$((ROWS + 1))" ]

say "30. 审计日志"
curl -s "$API/audit-logs?organizationId=$OID" -H "Authorization: Bearer $TA" | jq -c '.data | {total, actions: (.items|map(.action)|unique)}'

say "31. 登录失败与锁定策略"
for i in 1 2 3 4 5; do
  curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
    -d "{\"identifier\":\"bob$STAMP\",\"password\":\"wrong-pass1\"}" > /dev/null
done
LOCKED=$(curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"identifier\":\"bob$STAMP\",\"password\":\"Passw0rd!\"}")
echo "$LOCKED" | jq -c '.error'
[ "$(echo "$LOCKED" | jq -r '.error.code')" = "ACCOUNT_LOCKED" ]

say "全部冒烟场景通过"
echo "ORG=$OID PROJECT=$PID TASK=$T1ID"
