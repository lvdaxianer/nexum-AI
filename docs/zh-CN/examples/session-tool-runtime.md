# Skill Session Tool：从声明到执行

[English](../../examples/session-tool-runtime.md) · [简体中文](../../examples/session-tool-runtime.zh-CN.md) · [日本語](../../examples/session-tool-runtime.ja-JP.md) · [한국어](../../examples/session-tool-runtime.ko-KR.md) · [Español](../../examples/session-tool-runtime.es.md) · [Português (Brasil)](../../examples/session-tool-runtime.pt-BR.md) · [繁體中文](../../examples/session-tool-runtime.zh-TW.md)

这个案例回答两个边界问题：Skill 只声明“需要哪些 Tool”，Tool 的实现由宿主注册的 Provider 提供；Session 恢复时只恢复 binding 元数据，Provider 实现仍由当前进程重新注入。

## 1. 在 `SKILL.md` 声明 Tool

不需要新增 `nexum.skill.json`。在 Skill 的 `SKILL.md` frontmatter 中写多个 Provider 组：

```yaml
---
name: dip-workflow
description: 创建并校验 DIP
tools:
  - provider: dix
    names:
      - dx_create_dip
      - dx_validate_dip
  - provider: docs-mcp
    names:
      - search_docs
---
```

Registry 会校验 Provider/name、重复项和数组形状，并把声明纳入 Skill digest。Skill 无法通过 frontmatter 携带函数闭包、HTTP 凭据或 MCP 连接对象。

## 2. 宿主注册 Provider

Provider 由创建 Runtime 的宿主注册一次，按 Skill 的声明懒加载。所有实现都返回同一个 `NexumToolBinding` 契约：

```ts
import type { NexumSkillToolProvider } from "nexum-ai/application"
import { createEmbeddedRuntime } from "nexum-ai/application"

const dixProvider: NexumSkillToolProvider = {
  providerID: "dix",
  load: async ({ names }) => names.map((name) => ({
    definition: {
      name,
      description: name === "dx_create_dip" ? "创建 DIP" : "校验 DIP",
      parameters: { type: "object", properties: { input: { type: "object" } } },
    },
    execute: async (request) => {
      const output = await executeDix(name, request.input, request.signal)
      return { ok: true, output: JSON.stringify(output) }
    },
  })),
}

const runtime = createEmbeddedRuntime({
  skillToolProviders: [dixProvider],
})
```

这里的 `executeDix` 是宿主自己的函数。它不会被写入 Session 或消息历史；重启后宿主重新注册 Provider 即可。

## 3. MCP 和 HTTP 也使用同一契约

MCP Provider 可以在 `load` 中读取已连接 Server 的 Tool definition，再把 `execute` 映射到 `mcp.callTool`：

```ts
const docsMcpProvider: NexumSkillToolProvider = {
  providerID: "docs-mcp",
  load: async ({ names, sessionID }) => {
    const available = await mcp.listTools("docs-server")
    return names.flatMap((name) => {
      const tool = available.find((item) => item.name === name)
      if (!tool) return []
      return [{
        definition: { name, description: tool.description ?? name, parameters: tool.inputSchema ?? { type: "object" } },
        execute: (request) => mcp.callTool({ serverID: "docs-server", toolName: name, input: request.input, sessionID }),
      }]
    })
  },
}
```

HTTP Provider 的 `execute` 可以调用宿主允许的 HTTP client；请求仍然经过 Nexum 的 Permission、取消、超时和事件边界。Provider 不应把 token 放到 binding 或事件 payload 中。

## 4. 回显、刷新和 Skill 更新

每次模型请求前，Runtime 都会合并：

```text
全局 Tool Registry + 当前 Session binding → model.prompt.tools
```

Session binding 的当前元数据由 `NexumSessionToolBindingStore` 持久化，文件、内存、SQLite 都只是适配器。canonical message history 不保存完整 Tool catalog；历史 Tool call/result 仍保留原顺序。

如果旧声明是 `A、B、C`，Skill 文件更新为 `A、D`，下一次模型请求立即使用 `A、D`：`B/C` 不再进入 catalog，`D` 触发 Provider 的懒加载。当前模型请求已经开始后不会在中途改变 Tool 列表，变更从下一次请求生效。

## 相关入口

- [Skill 能力](../capabilities/skills.md)
- [Application 模块](../modules/nexum-application.md)
- [Persistence 适配器](../modules/nexum-persistence.md)
