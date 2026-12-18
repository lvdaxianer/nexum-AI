#!/usr/bin/env bash
# 串行化 Maven 构建：多个 Agent 并行推进不同业务域时，共用一个 target 目录，
# 直接并发执行 mvn 会互相删除/覆盖编译输出。所有 Agent 必须通过本脚本调用 Maven。
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
LOCK=${TMPDIR:-/tmp}/workos-maven.lock
ATTEMPTS=${WORKOS_BUILD_LOCK_ATTEMPTS:-900}

# 本机默认 mvn 走 Homebrew JDK 27，Lombok 注解处理会失效；固定到 JDK 21。
if [ -z "${JAVA_HOME:-}" ] && [ -d /Library/Java/JavaVirtualMachines/jdk-21.jdk/Contents/Home ]; then
  export JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-21.jdk/Contents/Home
fi
export PATH="$JAVA_HOME/bin:$PATH"

cleanup() { rmdir "$LOCK" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

acquired=0
for _ in $(seq 1 "$ATTEMPTS"); do
  if mkdir "$LOCK" 2>/dev/null; then
    acquired=1
    break
  fi
  sleep 2
done

if [ "$acquired" -ne 1 ]; then
  echo "等待 Maven 构建锁超时：$LOCK" >&2
  exit 1
fi

echo "[build-lock] acquired $LOCK: $*" >&2
cd "$ROOT/java-api"
set +e
"$@"
status=$?
set -e
echo "[build-lock] release $LOCK: exit=$status" >&2
exit "$status"
