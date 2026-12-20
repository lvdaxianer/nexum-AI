import { formatNexumAgentFleetGateResult, runNexumAgentFleetGate } from "../src/agent-fleet-performance.ts"

const result = await runNexumAgentFleetGate()
console.log(formatNexumAgentFleetGateResult(result))
process.exitCode = result.exitCode
