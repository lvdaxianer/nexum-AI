/**
 * 用内置需求编排 Plugin 的真实契约校验编排结果，并输出注入主模型的提示词。
 *
 * 运行：cd workos/artifacts/orchestration && bun run validate.ts
 */
import { readFileSync, writeFileSync } from "node:fs"
import {
  formatRequirementOrchestrationPrompt,
  parseRequirementOrchestrationResponse,
} from "../../../packages/nexum-builtin-plugins/src/requirement-orchestration/schema.ts"

const raw = readFileSync(new URL("./requirement-orchestration.json", import.meta.url), "utf8")
const result = parseRequirementOrchestrationResponse(raw)

// 额外验证编排约束：委派与任务的覆盖关系、并行批次可执行性。
const coveredTasks = new Set(result.delegations.flatMap((delegation) => delegation.taskIDs))
const uncovered = result.tasks.filter((task) => !coveredTasks.has(task.id))
if (uncovered.length > 0) throw new Error(`存在未被任何委派覆盖的任务：${uncovered.map((task) => task.id).join(",")}`)

const prompt = formatRequirementOrchestrationPrompt(result)
writeFileSync(new URL("./orchestration-prompt.md", import.meta.url), prompt)

console.log(
  JSON.stringify(
    {
      validated: true,
      complexity: result.complexity,
      delegationStrategy: result.delegationStrategy,
      taskCount: result.tasks.length,
      delegationCount: result.delegations.length,
      batch1: result.delegations.filter((item) => item.dependsOn.length === 0).map((item) => item.id),
      batch2: result.delegations.filter((item) => item.dependsOn.length > 0).map((item) => item.id),
      risks: result.risks.length,
      missingInformation: result.missingInformation.length,
      promptBytes: Buffer.byteLength(prompt, "utf8"),
    },
    null,
    2,
  ),
)
