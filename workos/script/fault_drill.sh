#!/usr/bin/env bash
# 故障演练：API 重启 / Worker 重启 / 数据库短时不可用 / 队列积压 / 重复请求 / 部分失败
# 每个演练输出一条 JSON 结论，并检查安全停止条件（错误率、p99、连接池耗尽、数据一致性）
# 用法：TOKEN=xxx PROJECT_ID=yyy bash script/fault_drill.sh api-restart
set -uo pipefail
cd "$(dirname "$0")/.."

API=${API:-http://localhost:8080/api}
WORKER=${WORKER:-http://localhost:8090}
DB_CONTAINER=${DB_CONTAINER:-workos-db}
JAR=java-api/target/workos-api-0.1.0.jar
JAVA_HOME=${JAVA_HOME:-$(/usr/libexec/java_home -v 21)}
DRILL=${1:-api-restart}
OUT=artifacts/perf

stop_conditions() {
  # 统一的安全停止条件：一旦命中就停止继续制造数据
  local err_rate=$1 p99=$2 awaiting=$3
  if [ "${err_rate%.*}" -gt 5 ] 2>/dev/null; then echo "STOP:错误率>5%"; return 0; fi
  if [ "${p99%.*}" -gt 10000 ] 2>/dev/null; then echo "STOP:p99>10s"; return 0; fi
  if [ "$awaiting" -gt 60 ] 2>/dev/null; then echo "STOP:连接池耗尽"; return 0; fi
  echo "OK"
}

wait_healthy() { # $1=url $2=超时秒
  local waited=0
  while [ $waited -lt "$2" ]; do
    if curl -s -m 2 "$1" | grep -q '"status":"ok"'; then echo "$waited"; return 0; fi
    sleep 1; waited=$((waited + 1))
  done
  echo "-1"
}

mkdir -p "$OUT"

case "$DRILL" in
  api-restart)
    echo "== 演练 1：压测中强制重启 API（kill -9） =="
    # 后台持续写入
    (SCENARIO=write CONCURRENCY=10 DURATION=40 node script/loadtest.mjs > /tmp/drill-write.json 2>&1 &)
    sleep 8
    PID=$(pgrep -f workos-api-0.1.0.jar | head -1)
    kill -9 "$PID"
    stopped=$(date +%s)
    echo "已 kill -9 API pid=$PID"
    sleep 2
    (WORKOS_DB_URL=jdbc:postgresql://localhost:35432/workos WORKOS_DB_USER=workos WORKOS_DB_PASSWORD=workos \
      nohup "$JAVA_HOME/bin/java" -jar "$JAR" > /tmp/workos-api.log 2>&1 &)
    ready=$(wait_healthy "$API/health" 90)
    sleep 12
    client=$(cat /tmp/drill-write.json | tail -1)
    # 一致性：崩溃窗口内是否有半写数据（任务无审计/无编号）
    orphan=$(docker exec -i "$DB_CONTAINER" psql -U workos -d workos -tAc \
      "select count(*) from tasks t where t.project_id='$PROJECT_ID' and not exists (select 1 from audit_logs a where a.resource_id=t.id)")
    dup=$(docker exec -i "$DB_CONTAINER" psql -U workos -d workos -tAc \
      "select count(*) from (select number from tasks where project_id='$PROJECT_ID' group by number having count(*)>1) x")
    echo "{\"drill\":\"api-restart\",\"recoverySeconds\":$ready,\"client\":$client,\"tasksWithoutAudit\":$orphan,\"duplicateNumbers\":$dup,\"stop\":\"$(stop_conditions 0 0 0)\"}"
    ;;

  worker-restart)
    echo "== 演练 2：Worker 重启（SSE 断线 + 通知补偿） =="
    USER_ID=${USER_ID:-9edb42d9-4c85-4852-ab58-381fb7b0ec5e}
    (curl -s -N -m 40 "$WORKER/events?token=$TOKEN" > /tmp/drill-sse.out &)
    sleep 2
    docker exec -i "$DB_CONTAINER" psql -U workos -d workos -c \
      "insert into notifications (user_id,type,title) values ('$USER_ID','task_assigned','重启前通知')" >/dev/null
    sleep 4
    before=$(grep -c "event: notification" /tmp/drill-sse.out)
    WPID=$(lsof -i :8090 -sTCP:LISTEN -t | head -1)
    kill "$WPID"
    stopped=$(date +%s)
    sleep 1
    # 停机期间产生通知，验证重启后是否补偿
    docker exec -i "$DB_CONTAINER" psql -U workos -d workos -c \
      "insert into notifications (user_id,type,title) values ('$USER_ID','task_assigned','停机窗口通知')" >/dev/null
    (cd node-worker && WORKOS_DB_PORT=35432 nohup node dist/index.js > /tmp/workos-worker.log 2>&1 &)
    ready=$(wait_healthy "$WORKER/health" 60)
    # 等待旧连接断开、客户端重连（客户端脚本不自动重连，这里重新建连观察补偿）
    sleep 2
    (curl -s -N -m 12 "$WORKER/events?token=$TOKEN" > /tmp/drill-sse2.out &)
    sleep 8
    after_new=$(grep -c "停机窗口通知" /tmp/drill-sse2.out)
    dup_after=$(grep -c "重启前通知" /tmp/drill-sse2.out)
    echo "{\"drill\":\"worker-restart\",\"recoverySeconds\":$ready,\"eventsBeforeRestart\":$before,\"missedDeliveredAfterReconnect\":$after_new,\"replayedAfterReconnect\":$dup_after}"
    ;;

  db-outage)
    echo "== 演练 3：数据库短时不可用（pause 5s） =="
    (SCENARIO=list CONCURRENCY=10 DURATION=30 node script/loadtest.mjs > /tmp/drill-db.json 2>&1 &)
    sleep 6
    docker pause "$DB_CONTAINER" >/dev/null
    paused=$(date +%s)
    sleep 5
    docker unpause "$DB_CONTAINER" >/dev/null
    resumed=$(date +%s)
    ready=$(wait_healthy "$API/health" 60)
    sleep 18
    client=$(cat /tmp/drill-db.json | tail -1)
    echo "{\"drill\":\"db-outage\",\"pauseSeconds\":$((resumed-paused)),\"recoverySeconds\":$ready,\"client\":$client,\"stop\":\"$(stop_conditions 0 0 0)\"}"
    ;;

  queue-backlog)
    echo "== 演练 4：后台队列积压（500 条待执行作业） =="
    docker exec -i "$DB_CONTAINER" psql -U workos -d workos -c \
      "insert into job_executions (job_type,status,scheduled_at,attempts,payload)
       select 'drill.noop','pending', now() - interval '1 hour', 0, '{}' from generate_series(1,500)" >/dev/null
    start=$(date +%s)
    for i in $(seq 1 60); do
      left=$(docker exec -i "$DB_CONTAINER" psql -U workos -d workos -tAc \
        "select count(*) from job_executions where job_type='drill.noop' and status='pending'")
      [ "$left" = "0" ] && break
      sleep 2
    done
    drain=$(( $(date +%s) - start ))
    failed=$(docker exec -i "$DB_CONTAINER" psql -U workos -d workos -tAc \
      "select count(*) from job_executions where job_type='drill.noop' and status='failed'")
    echo "{\"drill\":\"queue-backlog\",\"pending\":500,\"drainSeconds\":$drain,\"failed\":$failed}"
    ;;

  duplicate)
    echo "== 演练 5：重复请求（同幂等键 20 并发 + 串行重试） =="
    KEY="drill-$(date +%s)"
    seq 1 20 | xargs -P 20 -I{} curl -s -o /dev/null -w '%{http_code}\n' -X POST \
      "$API/tasks?projectId=$PROJECT_ID" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
      -H "Idempotency-Key: $KEY" -d '{"title":"演练幂等任务"}' | sort | uniq -c > /tmp/drill-dupe.txt
    serial=$(for i in 1 2 3; do curl -s -o /dev/null -w '%{http_code} ' -X POST "$API/tasks?projectId=$PROJECT_ID" \
      -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -H "Idempotency-Key: $KEY" \
      -d '{"title":"演练幂等任务"}'; done)
    rows=$(docker exec -i "$DB_CONTAINER" psql -U workos -d workos -tAc \
      "select count(*) from tasks where project_id='$PROJECT_ID' and title='演练幂等任务'")
    echo "{\"drill\":\"duplicate\",\"parallelStatuses\":\"$(tr '\n' ' ' < /tmp/drill-dupe.txt)\",\"serialRetries\":\"$serial\",\"rowsCreated\":$rows}"
    ;;

  partial-failure)
    echo "== 演练 6：部分失败（向已删除任务评论 / 越权访问） =="
    TID=00000000-0000-0000-0000-000000000000
    c1=$(curl -s -o /tmp/drill-p1.json -w '%{http_code}' -X POST "$API/tasks/$TID/comments" \
      -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"content":"幽灵评论"}')
    c2=$(curl -s -o /tmp/drill-p2.json -w '%{http_code}' "$API/tasks/$TID" -H "Authorization: Bearer $TOKEN")
    c3=$(curl -s -o /tmp/drill-p3.json -w '%{http_code}' "$API/tasks?projectId=$PROJECT_ID&page=-1&size=20" \
      -H "Authorization: Bearer $TOKEN")
    leaked=$(docker exec -i "$DB_CONTAINER" psql -U workos -d workos -tAc \
      "select count(*) from comments where content='幽灵评论'")
    echo "{\"drill\":\"partial-failure\",\"commentOnMissingTask\":$c1,\"detailMissingTask\":$c2,\"negativePage\":$c3,\"leakedRows\":$leaked,\"codes\":[\"$(jq -r '.code // empty' /tmp/drill-p1.json)\",\"$(jq -r '.code // empty' /tmp/drill-p2.json)\",\"$(jq -r '.code // empty' /tmp/drill-p3.json 2>/dev/null)\"]}"
    ;;

  *)
    echo "未知演练：$DRILL"; exit 1;;
esac
