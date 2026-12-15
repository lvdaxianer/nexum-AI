# Nexum 提示詞架構與關係矩陣

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · 繁體中文

這是一份獨立的 Nexum 提示詞參考文件，說明提示詞、上下文與 Tool Definition 如何共同組成一次模型請求，並定義各層的責任、範圍、注入時機、持久化與覆蓋規則，以及由模型理解後驅動的 subAgent 委派流程。

## 核心原則

Nexum 不會把所有指令合併成一段巨大的提示詞。每次呼叫模型前，Runtime 會組合以下獨立來源：

```text
產品上下文
  + 內建預設角色策略
  + 自訂全域角色策略
  + Session 提示詞
  + 語言策略
  + Agent 模式策略
  + 已啟用的 Skill 指令
  + 專案上下文
  + canonical history 與目前輸入
  + Tool Definitions
  = 一次模型請求
```

- 內建預設角色是 Runtime 的基礎，不會被自訂角色刪除。
- 自訂全域角色是追加層，適合設定產品角色、語氣、語言與團隊規範。
- Session 提示詞只作用於一個 Session，用來描述目前任務的範圍與輸出格式。
- 模型負責理解複雜度並決定是否委派；Runtime 負責保證策略、`subagent` / `subagent_fork` 工具、執行、權限與恢復。
- Tool Definition 不是 system prompt，但它是模型請求的一部分，決定模型可以採取哪些行動。

## 提示詞關係矩陣

| 層級 | 來源 | 責任 | 範圍 | 注入時機 | 是否持久化 | 覆蓋規則 | source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 產品上下文 | `packages/nexum-core/src/prompts/product-context.txt` | 產品邊界與 Runtime 語義 | 所有 Runtime / Session | 每次請求 | 否 | 基礎層 | `runtime:product-context` |
| 內建預設角色 | `packages/nexum-core/src/prompts/default-role.txt` | 角色、拆解、複雜度、subAgent 協作與驗證 | 所有 Runtime / Session | 每次請求 | 否 | 不可被自訂角色刪除 | `runtime:default-role` |
| 自訂全域角色 | `rolePrompt.update({ prompt })` | 通用角色、語氣、語言與規範 | 一個 Runtime 的所有 Session | 每次請求 | 由 Role Prompt Store 保存 | 追加到預設角色 | `runtime:custom-role` |
| Session 提示詞 | `sessionPrompt` / `session.update` | 目前範圍、限制與輸出格式 | 單一 Session | 該 Session 每次請求 | 保存為 Session metadata | 不取代 Runtime 層 | `session:prompt` |
| 語言策略 | `language-*.txt` | 輸出與推理語言 | 單一 Session | 該 Session 每次請求 | locale/profile 保存；文字暫時注入 | 由 locale 選擇 | `runtime:language-profile` |
| Agent 模式 | `agent-mode-plan.txt` | Plan 模式限制與計畫檔案 | 目前執行 | 僅 Plan 模式 | mode 保存；文字暫時注入 | 僅啟用時存在 | `runtime:agent-mode` |
| Skill 指令 | Skill 的 `SKILL.md` | 專業流程與工作邊界 | 本次 Prompt 啟用的 Skill | Skill 解析後 | 註冊資訊可保存；正文通常不保存 | 需要啟用與權限 | `skill:<skill-id>` |
| 專案上下文 | Project Context Port | 儲存庫事實、規則與參考資料 | 目前專案 / Session | 依需求載入 | 預設不保存 | 由來源設定控制 | 來源 ID |
| canonical history | Message Store | 過去訊息與可恢復事實 | 單一 Session | 每次請求 | 是 | 不被暫時提示詞取代 | message source |
| 目前輸入 | `prompt({ text })` | 本次 Prompt 的任務 | 單一 Prompt | admission 後 | 是 | 不適用 | user message |
| 動態 Runtime 提示 | 步驟上限、續寫、附件與壓縮 | 處理執行狀態與恢復 | 目前 step / run | 條件成立時 | 僅 durable summary 保存 | 由 Runtime 狀態決定 | Runtime ID |
| Tool Definition | Local / Skill / MCP / Plugin registry | 行動、參數與工具邊界 | Session / 目前請求 | 每個 step 前 | 否 | 不可移除內建編排工具 | tool name |

## 邏輯注入順序

```text
1. runtime:product-context
2. runtime:default-role
3. runtime:custom-role       （存在時）
4. session:prompt             （存在時）
5. runtime:language-profile
6. runtime:agent-mode         （僅 Plan）
7. skill:<skill-id>           （僅已啟用）
8. 專案上下文
9. canonical history + 目前輸入

Tool Definitions 會另外傳入：
read / write / edit / shell / Skill / MCP / Plugin / subagent / subagent_fork
```

上下文恢復與壓縮可能重新排列 history；以上表示責任順序，不代表所有 adapter 都使用完全相同的底層序列化格式。

## 模型驅動的 subAgent 流程

```text
複雜任務
  -> Runtime 注入預設角色策略
  -> 模型理解複雜度與可獨立工作的邊界
  -> 呼叫 subagent / subagent_fork
  -> 驗證工具與權限
  -> 建立獨立的 child Session
  -> 執行子任務並回傳結果
  -> 主模型比較、驗證與整合
```

這不是對使用者文字做固定關鍵字匹配，而是模型驅動的 Tool Calling。Runtime 會保留預設策略，即使存在顯式 Workflow catalog 也會保留編排工具，並控制子 Session 的權限、取消、恢復與結算。

## 各類需求應放在哪一層

| 需求 | 建議層級 | 範例 |
| --- | --- | --- |
| 所有任務共通的原則 | 預設角色 / Runtime policy | 拆解複雜工作並驗證結果 |
| 團隊共通習慣 | 自訂全域角色 | 使用繁體中文回答 |
| 目前任務邊界 | Session 提示詞 | 只修改 core |
| 專業流程 | Skill | Migration review |
| 儲存庫事實與規則 | 專案上下文 | `AGENTS.md` |
| 目前目標 | 使用者 Prompt | 實作登入 |
| 可執行能力 | Tool / Plugin / MCP | 檔案、Shell、subAgent |

## 除錯清單

模型沒有呼叫 subAgent 時，依序確認：

1. `subagent` capability 是否啟用；
2. 請求是否包含 `runtime:default-role`；
3. 預設角色是否包含複雜度判斷與委派規則；
4. Tool catalog 是否包含 `subagent` / `subagent_fork`；
5. 選定模型是否支援 Tool Calling；
6. 是否因權限、並行數、深度、timeout 或父 Session 狀態而拒絕。

## 實作參考

- [預設角色](../../packages/nexum-core/src/prompts/default-role.txt)
- [Coding Loop](../../packages/nexum-core/src/index.ts)
- [Local Tools](../../packages/nexum-application/src/local-tools.ts)
- [Session Tool catalog](../../packages/nexum-application/src/session-tool-runtime.ts)
