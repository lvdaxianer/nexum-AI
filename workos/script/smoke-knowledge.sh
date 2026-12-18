#!/usr/bin/env bash
# Nexum WorkOS 第 35 章知识库冒烟：真实 HTTP + 真实 PostgreSQL（不 mock）
# 覆盖：空间、页面树、发布状态机、版本不可变、评论、私有空间可见性、软删除回收站、跨组织隔离
# 用法：bash script/smoke-knowledge.sh          # 默认 http://localhost:8080/api
#       API=http://localhost:18080/api bash script/smoke-knowledge.sh
set -euo pipefail
API=${API:-http://localhost:8080/api}
STAMP=$(date +%s)

say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
fail() { printf '\n\033[31m✗ 失败：%s\033[0m\n' "$*" >&2; exit 1; }
check() { [ "$1" = "$2" ] || fail "$3：期望 [$2]，实际 [$1]"; }
body() { jq -c '.data'; }
code() { jq -r '.error.code // empty'; }

# register <prefix> <nickname> → 打印 "token id username"
register() {
  local prefix=$1 nickname=$2
  local res
  res=$(curl -s -X POST "$API/auth/register" -H 'Content-Type: application/json' \
    -d "{\"username\":\"${prefix}${STAMP}\",\"email\":\"${prefix}${STAMP}@workos.dev\",\"password\":\"Passw0rd!\",\"nickname\":\"${nickname}\"}")
  local token id
  token=$(echo "$res" | jq -r '.data.token')
  id=$(echo "$res" | jq -r '.data.user.id')
  [ "$token" != "null" ] || fail "注册 $prefix 失败：$res"
  echo "${token} ${id} ${prefix}${STAMP}"
}

say "1. 注册用户（组织管理员 / 普通成员 / 访客 / 外部组织管理员）"
read -r TA AID ANAME <<< "$(register kowner '知识管理员')"
read -r TB BID BNAME <<< "$(register kmember '知识成员')"
read -r TD DID DNAME <<< "$(register kguest '知识访客')"
read -r TX XID XNAME <<< "$(register koutsider '外部组织')"
echo "admin=$ANAME member=$BNAME guest=$DNAME outsider=$XNAME"

say "2. 创建组织并邀请成员（member / guest）"
OID=$(curl -s -X POST "$API/organizations" -H "Authorization: Bearer $TA" -H 'Content-Type: application/json' \
  -d "{\"name\":\"知识库冒烟组织 $STAMP\",\"code\":\"kb-${STAMP}\"}" | jq -r '.data.id')
[ "$OID" != "null" ] || fail "创建组织失败"
curl -s -X POST "$API/organizations/$OID/members/invite" -H "Authorization: Bearer $TA" \
  -H 'Content-Type: application/json' -d "{\"identifier\":\"$BNAME\",\"roleCode\":\"member\"}" > /dev/null
curl -s -X POST "$API/organizations/$OID/members/invite" -H "Authorization: Bearer $TA" \
  -H 'Content-Type: application/json' -d "{\"identifier\":\"$DNAME\",\"roleCode\":\"guest\"}" > /dev/null
echo "org=$OID"

say "3. 创建知识空间"
SPACE=$(curl -s -X POST "$API/knowledge/spaces?organizationId=$OID" -H "Authorization: Bearer $TA" \
  -H 'Content-Type: application/json' \
  -d "{\"name\":\"产品手册 $STAMP\",\"description\":\"知识库冒烟空间\",\"visibility\":\"organization\"}")
SID=$(echo "$SPACE" | jq -r '.data.id')
check "$(echo "$SPACE" | jq -r '.data.visibility')" "organization" "空间可见性"
echo "space=$SID"

say "4. 同组织内空间重名必须 409"
DUP=$(curl -s -X POST "$API/knowledge/spaces?organizationId=$OID" -H "Authorization: Bearer $TA" \
  -H 'Content-Type: application/json' -d "{\"name\":\"产品手册 $STAMP\"}")
check "$(echo "$DUP" | code)" "DUPLICATE" "重名空间错误码"

say "5. 创建根页面（内容 + 标签）→ 版本 v1"
ROOT=$(curl -s -X POST "$API/knowledge/spaces/$SID/pages" -H "Authorization: Bearer $TA" \
  -H 'Content-Type: application/json' \
  -d "{\"title\":\"入门指南 $STAMP\",\"content\":\"欢迎使用 Nexum WorkOS 知识库\",\"labels\":[\"onboarding\",\"sop\"]}")
RID=$(echo "$ROOT" | jq -r '.data.id')
check "$(echo "$ROOT" | jq -r '.data.status')" "draft" "新页面状态"
check "$(echo "$ROOT" | jq -r '.data.contentVersion')" "1" "新页面内容版本"
echo "root=$RID"

say "6. 创建子页面并校验页面树"
CHILD=$(curl -s -X POST "$API/knowledge/spaces/$SID/pages" -H "Authorization: Bearer $TA" \
  -H 'Content-Type: application/json' \
  -d "{\"title\":\"安装部署 $STAMP\",\"content\":\"部署步骤说明\",\"parentPageId\":\"$RID\"}")
CID=$(echo "$CHILD" | jq -r '.data.id')
TREE=$(curl -s "$API/knowledge/spaces/$SID/tree" -H "Authorization: Bearer $TA")
check "$(echo "$TREE" | jq -r '.data | length')" "1" "根节点数量"
check "$(echo "$TREE" | jq -r '.data[0].children | length')" "1" "子节点数量"
check "$(echo "$TREE" | jq -r '.data[0].children[0].id')" "$CID" "子节点 ID"

say "7. 循环父子关系必须 409（父 → 子、自引用）"
CYCLE=$(curl -s -X PUT "$API/knowledge/pages/$RID" -H "Authorization: Bearer $TA" \
  -H 'Content-Type: application/json' -d "{\"parentPageId\":\"$CID\"}")
check "$(echo "$CYCLE" | code)" "CIRCULAR_REFERENCE" "循环父页面错误码"
SELF=$(curl -s -X PUT "$API/knowledge/pages/$RID" -H "Authorization: Bearer $TA" \
  -H 'Content-Type: application/json' -d "{\"parentPageId\":\"$RID\"}")
check "$(echo "$SELF" | code)" "CIRCULAR_REFERENCE" "自引用错误码"

say "8. 未提交评审不能直接发布（状态机强制 in_review）"
DIRECT=$(curl -s -X POST "$API/knowledge/pages/$RID/publish" -H "Authorization: Bearer $TA")
check "$(echo "$DIRECT" | code)" "INVALID_STATE_TRANSITION" "跳级发布错误码"

say "9. 普通成员发布必须 403（knowledge.publish）"
curl -s -X POST "$API/knowledge/pages/$RID/submit-review" -H "Authorization: Bearer $TA" \
  -H 'Content-Type: application/json' -d "{\"note\":\"提交评审\"}" | jq -c '.data | {status}'
DENIED=$(curl -s -X POST "$API/knowledge/pages/$RID/publish" -H "Authorization: Bearer $TB")
check "$(echo "$DENIED" | code)" "FORBIDDEN" "成员发布错误码"

say "10. 管理员发布 → published 并写入新版本"
PUB=$(curl -s -X POST "$API/knowledge/pages/$RID/publish" -H "Authorization: Bearer $TA" \
  -H 'Content-Type: application/json' -d "{\"note\":\"首个发布版本\"}")
check "$(echo "$PUB" | jq -r '.data.status')" "published" "发布后状态"
check "$(echo "$PUB" | jq -r '.data.publishedVersion')" "2" "发布版本号"

say "11. 版本历史：v1 创建快照 + v2 发布快照，内容不可变"
VERS=$(curl -s "$API/knowledge/pages/$RID/versions" -H "Authorization: Bearer $TA")
check "$(echo "$VERS" | jq -r '.data | length')" "2" "版本数量"
check "$(echo "$VERS" | jq -r '.data[0].versionNo')" "2" "最新版本号"
check "$(curl -s "$API/knowledge/pages/$RID/versions/1" -H "Authorization: Bearer $TA" | jq -r '.data.content')" \
  "欢迎使用 Nexum WorkOS 知识库" "v1 内容"

say "12. 更新内容产生 v3，历史版本保持原样"
UPD=$(curl -s -X PUT "$API/knowledge/pages/$RID" -H "Authorization: Bearer $TA" \
  -H 'Content-Type: application/json' \
  -d "{\"title\":\"入门指南 V2 $STAMP\",\"content\":\"更新后的正文：灰度发布与回滚\"}")
check "$(echo "$UPD" | jq -r '.data.contentVersion')" "3" "更新后内容版本"
check "$(curl -s "$API/knowledge/pages/$RID/versions/1" -H "Authorization: Bearer $TA" | jq -r '.data.content')" \
  "欢迎使用 Nexum WorkOS 知识库" "v1 内容仍不可变"

say "13. 评论：成员提问 + 管理员回复（父评论）"
C1=$(curl -s -X POST "$API/knowledge/pages/$RID/comments" -H "Authorization: Bearer $TB" \
  -H 'Content-Type: application/json' -d "{\"content\":\"请问灰度比例如何配置？\"}")
C1ID=$(echo "$C1" | jq -r '.data.id')
curl -s -X POST "$API/knowledge/pages/$RID/comments" -H "Authorization: Bearer $TA" \
  -H 'Content-Type: application/json' \
  -d "{\"content\":\"按 5% → 20% → 100% 分三批\",\"parentCommentId\":\"$C1ID\"}" | body
COMMENTS=$(curl -s "$API/knowledge/pages/$RID/comments" -H "Authorization: Bearer $TB")
check "$(echo "$COMMENTS" | jq -r '.data | length')" "2" "评论数量"
check "$(echo "$COMMENTS" | jq -r '.data[1].parentCommentId')" "$C1ID" "子评论父 ID"

say "14. 搜索：标题/内容模糊匹配命中未删除页面"
SEARCH=$(curl -s "$API/knowledge/search?organizationId=$OID&keyword=灰度" -H "Authorization: Bearer $TB")
check "$(echo "$SEARCH" | jq -r '.data.total')" "1" "搜索结果数量"
check "$(echo "$SEARCH" | jq -r '.data.items[0].id')" "$RID" "搜索结果页面 ID"

say "15. 私有空间：仅创建者与具备 knowledge.publish 的用户可见"
PRIV=$(curl -s -X POST "$API/knowledge/spaces?organizationId=$OID" -H "Authorization: Bearer $TB" \
  -H 'Content-Type: application/json' \
  -d "{\"name\":\"成员草稿 $STAMP\",\"visibility\":\"private\"}")
PSID=$(echo "$PRIV" | jq -r '.data.id')
PPAGE=$(curl -s -X POST "$API/knowledge/spaces/$PSID/pages" -H "Authorization: Bearer $TB" \
  -H 'Content-Type: application/json' \
  -d "{\"title\":\"内部草稿 $STAMP\",\"content\":\"仅创建者与发布者可见的内容\"}")
PPID=$(echo "$PPAGE" | jq -r '.data.id')
check "$(curl -s -o /dev/null -w '%{http_code}' "$API/knowledge/spaces/$PSID" -H "Authorization: Bearer $TA")" "200" \
  "管理员可见私有空间"
check "$(curl -s -o /dev/null -w '%{http_code}' "$API/knowledge/spaces/$PSID" -H "Authorization: Bearer $TD")" "403" \
  "访客不可见私有空间"
check "$(curl -s "$API/knowledge/spaces?organizationId=$OID" -H "Authorization: Bearer $TD" \
  | jq -r --arg id "$PSID" '[.data[] | select(.id == $id)] | length')" "0" "访客空间列表不含私有空间"
check "$(curl -s "$API/knowledge/search?organizationId=$OID&keyword=内部草稿" -H "Authorization: Bearer $TD" \
  | jq -r '.data.total')" "0" "访客搜索不含私有空间页面"
check "$(curl -s "$API/knowledge/search?organizationId=$OID&keyword=内部草稿" -H "Authorization: Bearer $TA" \
  | jq -r '.data.total')" "1" "管理员搜索可见私有空间页面"

say "16. 普通成员不能物理删除（knowledge.delete）"
PURGE_DENIED=$(curl -s -X DELETE "$API/knowledge/pages/$RID/purge" -H "Authorization: Bearer $TB")
check "$(echo "$PURGE_DENIED" | code)" "FORBIDDEN" "成员物理删除错误码"

say "17. 软删除：页面与子树进入回收站，查询与搜索不可见"
curl -s -X DELETE "$API/knowledge/pages/$RID" -H "Authorization: Bearer $TA" | body > /dev/null
check "$(curl -s -o /dev/null -w '%{http_code}' "$API/knowledge/pages/$RID" -H "Authorization: Bearer $TA")" "404" \
  "已删除页面详情"
check "$(curl -s -o /dev/null -w '%{http_code}' "$API/knowledge/pages/$CID" -H "Authorization: Bearer $TA")" "404" \
  "已删除子页面详情"
check "$(curl -s "$API/knowledge/search?organizationId=$OID&keyword=灰度" -H "Authorization: Bearer $TA" \
  | jq -r '.data.total')" "0" "删除后搜索不可见"
check "$(curl -s "$API/knowledge/spaces/$SID/pages" -H "Authorization: Bearer $TA" | jq -r '.data | length')" "0" \
  "删除后空间页面列表"

say "18. 回收站可见，版本与审计仍可追溯"
BIN=$(curl -s "$API/knowledge/recycle-bin?organizationId=$OID" -H "Authorization: Bearer $TA")
check "$(echo "$BIN" | jq -r --arg id "$RID" '[.data.items[] | select(.id == $id)] | length')" "1" "回收站包含根页面"
check "$(echo "$BIN" | jq -r --arg id "$CID" '[.data.items[] | select(.id == $id)] | length')" "1" "回收站包含子页面"
check "$(curl -s "$API/knowledge/pages/$RID/versions" -H "Authorization: Bearer $TA" | jq -r '.data | length')" "3" \
  "已删除页面版本仍可审计"
check "$(curl -s "$API/audit-logs?organizationId=$OID&module=knowledge&action=knowledge.page.delete" \
  -H "Authorization: Bearer $TA" | jq -r --arg id "$RID" '[.data.items[] | select(.object_id == $id)] | length')" "1" \
  "删除动作已写审计"

say "19. 从回收站恢复 → 页面回到 published"
RESTORED=$(curl -s -X POST "$API/knowledge/pages/$RID/restore" -H "Authorization: Bearer $TA")
check "$(echo "$RESTORED" | jq -r '.data.status')" "published" "恢复后状态"
check "$(curl -s -o /dev/null -w '%{http_code}' "$API/knowledge/pages/$CID" -H "Authorization: Bearer $TA")" "200" \
  "子页面一并恢复"

say "20. 再次删除后物理删除 → 版本与评论被清理"
curl -s -X DELETE "$API/knowledge/pages/$RID" -H "Authorization: Bearer $TA" | body > /dev/null
curl -s -X DELETE "$API/knowledge/pages/$RID/purge" -H "Authorization: Bearer $TA" | body > /dev/null
check "$(curl -s -o /dev/null -w '%{http_code}' "$API/knowledge/pages/$RID" -H "Authorization: Bearer $TA")" "404" \
  "物理删除后页面"
check "$(curl -s -o /dev/null -w '%{http_code}' "$API/knowledge/pages/$RID/versions" -H "Authorization: Bearer $TA")" \
  "404" "物理删除后版本"
check "$(curl -s "$API/knowledge/recycle-bin?organizationId=$OID" -H "Authorization: Bearer $TA" \
  | jq -r --arg id "$RID" '[.data.items[] | select(.id == $id)] | length')" "0" "回收站不再包含已清理页面"

say "21. 跨组织隔离：外部组织无法读取/搜索/评论"
XORG=$(curl -s -X POST "$API/organizations" -H "Authorization: Bearer $TX" -H 'Content-Type: application/json' \
  -d "{\"name\":\"外部组织 $STAMP\",\"code\":\"kx-${STAMP}\"}" | jq -r '.data.id')
check "$(curl -s -o /dev/null -w '%{http_code}' "$API/knowledge/pages/$PPID" -H "Authorization: Bearer $TX")" "403" \
  "跨组织页面详情"
check "$(curl -s "$API/knowledge/search?organizationId=$XORG&keyword=内部草稿" -H "Authorization: Bearer $TX" \
  | jq -r '.data.total')" "0" "跨组织搜索"
check "$(curl -s -X POST "$API/knowledge/pages/$PPID/comments" -H "Authorization: Bearer $TX" \
  -H 'Content-Type: application/json' -d '{"content":"越权评论"}' | code)" "FORBIDDEN" "跨组织评论"

say "22. 空间软删除：空间详情 404，页面进入回收站"
curl -s -X DELETE "$API/knowledge/spaces/$PSID" -H "Authorization: Bearer $TB" | body > /dev/null
check "$(curl -s -o /dev/null -w '%{http_code}' "$API/knowledge/spaces/$PSID" -H "Authorization: Bearer $TB")" "404" \
  "已删除空间详情"
check "$(curl -s "$API/knowledge/recycle-bin?organizationId=$OID&spaceId=$PSID" -H "Authorization: Bearer $TB" \
  | jq -r --arg id "$PPID" '[.data.items[] | select(.id == $id)] | length')" "1" "空间删除后页面进入回收站"

say "知识库冒烟全部通过"
echo "ORG=$OID SPACE=$SID PAGE=$RID PRIVATE_SPACE=$PSID"
