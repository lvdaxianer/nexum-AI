/** Provider/model 本地 token counter 的固定优先级注册表。 */

import {
  estimateNexumContextTokens,
  type ModelPrompt,
  type NexumContextTokenEstimate,
  type NexumContextTokenEstimator,
} from "@nexum/core"

export interface NexumContextTokenCounterRegistration {
  readonly adapterID: string
  readonly modelID?: string
  readonly estimate: NexumContextTokenEstimator
}

export interface NexumContextTokenCounterRegistry {
  readonly register: (registration: NexumContextTokenCounterRegistration) => void
  readonly estimate: (input: {
    readonly adapterID?: string
    readonly modelID?: string
    readonly protocolEstimator?: NexumContextTokenEstimator
    readonly prompt: ModelPrompt
  }) => NexumContextTokenEstimate
}

/**
 * 创建本地 counter 注册表。
 *
 * 选择顺序固定为：Provider/model exact → Provider local → protocol local → Core fallback。
 * 注册项只能是同步 estimator，因此不会读取 credential 或发起远程请求。
 */
export function createNexumContextTokenCounterRegistry(
  registrations: readonly NexumContextTokenCounterRegistration[] = [],
): NexumContextTokenCounterRegistry {
  const counters = [...registrations]
  return {
    register(registration) {
      counters.push(registration)
    },
    estimate(input) {
      const exact = counters.find((counter) => counter.adapterID === input.adapterID && counter.modelID === input.modelID)
      const provider = counters.find((counter) => counter.adapterID === input.adapterID && counter.modelID === undefined)
      return estimateWithFallback([exact?.estimate, provider?.estimate, input.protocolEstimator], input.prompt)
    },
  }
}

/** 创建只含官方 Provider 身份的本地 counter 注册表；没有 exact tokenizer 时走协议 fallback。 */
export function createNexumOfficialContextTokenCounterRegistry(): NexumContextTokenCounterRegistry {
  return createNexumContextTokenCounterRegistry()
}

function estimateWithFallback(
  estimators: readonly (NexumContextTokenEstimator | undefined)[],
  prompt: ModelPrompt,
  index = 0,
): NexumContextTokenEstimate {
  const estimator = estimators[index]
  if (!estimator) {
    if (index < estimators.length) return estimateWithFallback(estimators, prompt, index + 1)
    return estimateNexumContextTokens(prompt)
  }
  try {
    return estimator(prompt)
  } catch {
    return estimateWithFallback(estimators, prompt, index + 1)
  }
}
