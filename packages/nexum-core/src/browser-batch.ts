const DEFAULT_ERROR_MESSAGE_LENGTH = 256

/**
 * Browser 批处理的默认边界。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
export const NEXUM_BROWSER_BATCH_DEFAULTS = Object.freeze({
  maxBatchItems: 2,
  maxBatchDurationMs: 6000,
  maxActionsPerBatch: 8,
  maxRetries: 1,
} as const)

/**
 * Browser 批处理中的一个有序工作项。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
export type NexumBrowserBatchItem<TInput> = {
  readonly id: string
  readonly input: TInput
  /** 该逻辑项一次性接纳所需的动作数；retry 不重复计入批次 admission budget。 */
  readonly actionCount?: number
}

/**
 * Browser 批处理项的执行状态。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
export type NexumBrowserBatchItemStatus = "completed" | "failed" | "pending"

/**
 * Browser 批处理项的归档结果。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
export type NexumBrowserBatchItemResult<TOutput> = {
  readonly id: string
  readonly status: NexumBrowserBatchItemStatus
  readonly elapsedMs: number
  readonly attempts: number
  readonly result?: TOutput
  readonly error?: string
}

/**
 * Browser 批处理的整体结果。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
export type NexumBrowserBatchResult<TOutput> = {
  readonly status: "completed" | "partial" | "failed"
  readonly elapsedMs: number
  readonly items: readonly NexumBrowserBatchItemResult<TOutput>[]
}

/**
 * Browser 批处理调度策略。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
export type NexumBrowserBatchSchedulerOptions = {
  /** 每个批次最多接纳的逻辑项数。 */
  readonly maxBatchItems?: number
  /** 每个批次的总执行时间预算，达到后从下一批次继续。 */
  readonly maxBatchDurationMs?: number
  /** 每个批次的 admission budget；每个逻辑项的 actionCount 只计一次，retry 不重复计入。 */
  readonly maxActionsPerBatch?: number
  /** 每个失败项允许的额外 retry 次数。 */
  readonly maxRetries?: number
  /** 每个失败项错误消息的最大字符数。 */
  readonly maxErrorMessageLength?: number
  /** 用于测试或受控运行时的单调时间源。 */
  readonly now?: () => number
  /** 判断失败是否允许重试；未配置时默认允许重试。 */
  readonly shouldRetry?: (cause: unknown) => boolean
}

/**
 * Browser 批处理项的执行函数。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
export type NexumBrowserBatchExecutor<TInput, TOutput> = (
  item: NexumBrowserBatchItem<TInput>,
  signal: AbortSignal,
) => Promise<TOutput>

/**
 * Browser 批处理调度器。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
export type NexumBrowserBatchScheduler = {
  readonly run: <TInput, TOutput>(
    items: readonly NexumBrowserBatchItem<TInput>[],
    execute: NexumBrowserBatchExecutor<TInput, TOutput>,
    signal?: AbortSignal,
  ) => Promise<NexumBrowserBatchResult<TOutput>>
}

type NexumBrowserBatchPolicy = {
  readonly maxBatchItems: number
  readonly maxBatchDurationMs: number
  readonly maxActionsPerBatch: number
  readonly maxRetries: number
  readonly maxErrorMessageLength: number
  readonly shouldRetry: (cause: unknown) => boolean
}

type NexumBrowserBatchRunContext<TInput, TOutput> = {
  readonly items: readonly NexumBrowserBatchItem<TInput>[]
  readonly execute: NexumBrowserBatchExecutor<TInput, TOutput>
  readonly signal: AbortSignal
  readonly policy: NexumBrowserBatchPolicy
  readonly now: () => number
  readonly results: Array<NexumBrowserBatchItemResult<TOutput>>
  readonly startIndex: number
}

type NexumBrowserBatchRunInput<TInput, TOutput> = Omit<NexumBrowserBatchRunContext<TInput, TOutput>, "results" | "startIndex">

type NexumBrowserBatchItemContext<TInput, TOutput> = {
  readonly batch: NexumBrowserBatchRunContext<TInput, TOutput>
  readonly index: number
  readonly item: NexumBrowserBatchItem<TInput>
  readonly actionCount: number
}

type NexumBrowserBatchStepContext<TInput, TOutput> = {
  readonly batch: NexumBrowserBatchRunContext<TInput, TOutput>
  readonly batchStartedAt: number
  readonly nextIndex: number
  readonly admittedItems: number
  readonly actionCount: number
}

type NexumBrowserBatchStep = {
  readonly nextIndex: number
  readonly admittedItems: number
  readonly actionCount: number
}

type NexumBrowserBatchAttempt<TOutput> =
  | { readonly status: "completed"; readonly elapsedMs: number; readonly result: TOutput }
  | { readonly status: "failed"; readonly elapsedMs: number; readonly error: string; readonly retryable: boolean }

type NexumBrowserBatchRetryContext<TInput, TOutput> = {
  readonly item: NexumBrowserBatchItem<TInput>
  readonly execute: NexumBrowserBatchExecutor<TInput, TOutput>
  readonly signal: AbortSignal
  readonly policy: NexumBrowserBatchPolicy
  readonly now: () => number
}

/**
 * 创建按顺序执行、按实际耗时扩展的 Browser 批处理调度器。
 *
 * @param options 批次边界与时钟配置
 * @returns Browser 批处理调度器
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
export function createNexumBrowserBatchScheduler(
  options: NexumBrowserBatchSchedulerOptions = {},
): NexumBrowserBatchScheduler {
  const policy = resolvePolicy(options)
  const now = createMonotonicClock(options.now ?? (() => performance.now()))

  const run = <TInput, TOutput>(
    items: readonly NexumBrowserBatchItem<TInput>[],
    execute: NexumBrowserBatchExecutor<TInput, TOutput>,
    signal = new AbortController().signal,
  ): Promise<NexumBrowserBatchResult<TOutput>> => runBrowserBatch({ items, execute, signal, policy, now })

  return { run }
}

/**
 * 解析并校验批处理策略，确保所有预算都是有限的整数。
 *
 * @param options 调度器配置
 * @returns 归一化后的批处理策略
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function resolvePolicy(options: NexumBrowserBatchSchedulerOptions): NexumBrowserBatchPolicy {
  return {
    maxBatchItems: positiveInteger(
      options.maxBatchItems ?? NEXUM_BROWSER_BATCH_DEFAULTS.maxBatchItems,
      "maxBatchItems",
    ),
    maxBatchDurationMs: positiveInteger(
      options.maxBatchDurationMs ?? NEXUM_BROWSER_BATCH_DEFAULTS.maxBatchDurationMs,
      "maxBatchDurationMs",
    ),
    maxActionsPerBatch: positiveInteger(
      options.maxActionsPerBatch ?? NEXUM_BROWSER_BATCH_DEFAULTS.maxActionsPerBatch,
      "maxActionsPerBatch",
    ),
    maxRetries: nonNegativeInteger(options.maxRetries ?? NEXUM_BROWSER_BATCH_DEFAULTS.maxRetries, "maxRetries"),
    maxErrorMessageLength: positiveInteger(
      options.maxErrorMessageLength ?? DEFAULT_ERROR_MESSAGE_LENGTH,
      "maxErrorMessageLength",
    ),
    shouldRetry: options.shouldRetry ?? (() => true),
  }
}

/**
 * 执行完整输入集合，按预算耗尽边界连续启动后续批次。
 *
 * @param context 调度器运行上下文
 * @returns 所有已执行项和中止时保留的 pending 项
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
async function runBrowserBatch<TInput, TOutput>(
  context: NexumBrowserBatchRunInput<TInput, TOutput>,
): Promise<NexumBrowserBatchResult<TOutput>> {
  const startedAt = context.now()
  const results: Array<NexumBrowserBatchItemResult<TOutput>> = context.items.map((item) => pendingResult(item))
  let nextIndex = 0
  while (nextIndex < context.items.length && !context.signal.aborted) {
    nextIndex = await executeBatch({ ...context, results, startIndex: nextIndex })
  }
  return { status: summarizeStatus(results), elapsedMs: elapsedSince(startedAt, context.now), items: results }
}

/**
 * 执行一个批次，并返回下一个尚未处理的输入位置。
 *
 * 每个逻辑项的 actionCount 只在接纳时计入一次；该项的 retry 不会增加本批次 admission budget。
 *
 * @param context 批次执行上下文
 * @returns 下一批次应开始的位置
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
async function executeBatch<TInput, TOutput>(context: NexumBrowserBatchRunContext<TInput, TOutput>): Promise<number> {
  const batchStartedAt = context.now()
  let admittedItems = 0
  let actionCount = 0
  let nextIndex = context.startIndex
  while (
    nextIndex < context.items.length
    && admittedItems < context.policy.maxBatchItems
    && !context.signal.aborted
  ) {
    const step = await executeBatchItem({ batch: context, batchStartedAt, nextIndex, admittedItems, actionCount })
    if (!step) break
    nextIndex = step.nextIndex
    admittedItems = step.admittedItems
    actionCount = step.actionCount
  }
  return nextIndex
}

/**
 * 校验并接纳一个逻辑项，返回更新后的批次游标和 admission cost。
 *
 * @param context 当前批次步骤上下文
 * @returns 无法接纳时返回 undefined，否则返回下一步批次状态
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
async function executeBatchItem<TInput, TOutput>(
  context: NexumBrowserBatchStepContext<TInput, TOutput>,
): Promise<NexumBrowserBatchStep | undefined> {
  const item = context.batch.items[context.nextIndex]
  if (!item) return undefined
  const itemActions = positiveInteger(item.actionCount ?? 1, "actionCount")
  if (
    context.admittedItems > 0
    && !canAdmitNext(context.batch.now() - context.batchStartedAt, context.actionCount, itemActions, context.batch.policy)
  ) return undefined
  await settleBatchItem({ batch: context.batch, index: context.nextIndex, item, actionCount: itemActions })
  return {
    nextIndex: context.nextIndex + 1,
    admittedItems: context.admittedItems + 1,
    actionCount: context.actionCount + (itemActions <= context.batch.policy.maxActionsPerBatch ? itemActions : 0),
  }
}

/**
 * 结算当前批次中的一个逻辑项，超出动作预算时生成失败结果，否则执行并重试该项。
 *
 * @param context 当前批次项上下文
 * @returns 当前项结算完成
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
async function settleBatchItem<TInput, TOutput>(context: NexumBrowserBatchItemContext<TInput, TOutput>): Promise<void> {
  context.batch.results[context.index] = context.actionCount > context.batch.policy.maxActionsPerBatch
    ? createFailedResult(
      context.item,
      0,
      boundError("Browser Batch item 超出动作预算", context.batch.policy.maxErrorMessageLength),
    )
    : await executeWithRetries({ ...context.batch, item: context.item })
}

/**
 * 判断下一个逻辑项是否仍可进入当前批次。
 *
 * @param elapsedMs 当前批次已用时间
 * @param actionCount 当前批次已接纳的动作数
 * @param itemActions 下一个逻辑项的一次性 admission cost
 * @param policy 批处理策略
 * @returns 是否可以接纳下一项
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function canAdmitNext(
  elapsedMs: number,
  actionCount: number,
  itemActions: number,
  policy: NexumBrowserBatchPolicy,
): boolean {
  return elapsedMs < policy.maxBatchDurationMs && actionCount + itemActions <= policy.maxActionsPerBatch
}

/**
 * 顺序执行单项，并只对当前失败项消耗 retry 配额。
 *
 * @param context 当前逻辑项的重试上下文
 * @returns 当前逻辑项的最终结果
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
async function executeWithRetries<TInput, TOutput>(
  context: NexumBrowserBatchRetryContext<TInput, TOutput>,
): Promise<NexumBrowserBatchItemResult<TOutput>> {
  let attempts = 0
  let elapsedMs = 0
  let error = "Browser Batch item 执行失败"

  while (attempts <= context.policy.maxRetries) {
    attempts += 1
    const attempt = await executeAttempt(context)
    elapsedMs += attempt.elapsedMs
    if (attempt.status === "completed") return { id: context.item.id, status: "completed", elapsedMs, attempts, result: attempt.result }
    error = attempt.error
    if (!attempt.retryable || context.signal.aborted || attempts > context.policy.maxRetries) {
      return { id: context.item.id, status: "failed", elapsedMs, attempts, error }
    }
  }

  return { id: context.item.id, status: "failed", elapsedMs, attempts, error }
}

/**
 * 执行一次底层调用并记录该次调用的有界错误和耗时。
 *
 * @param context 当前逻辑项的重试上下文
 * @returns 单次调用结果
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
async function executeAttempt<TInput, TOutput>(
  context: NexumBrowserBatchRetryContext<TInput, TOutput>,
): Promise<NexumBrowserBatchAttempt<TOutput>> {
  const attemptStartedAt = context.now()
  try {
    const result = await context.execute(context.item, context.signal)
    return { status: "completed", elapsedMs: elapsedSince(attemptStartedAt, context.now), result }
  } catch (cause: unknown) {
    return {
      status: "failed",
      elapsedMs: elapsedSince(attemptStartedAt, context.now),
      error: boundError(cause, context.policy.maxErrorMessageLength),
      retryable: context.policy.shouldRetry(cause),
    }
  }
}

/**
 * 创建尚未接纳的逻辑项结果。
 *
 * @param item 尚未执行的逻辑项
 * @returns pending 结果
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function pendingResult<TInput>(item: NexumBrowserBatchItem<TInput>): NexumBrowserBatchItemResult<never> {
  return { id: item.id, status: "pending", elapsedMs: 0, attempts: 0 }
}

/**
 * 创建无需调用执行函数的失败结果。
 *
 * @param item 失败的逻辑项
 * @param attempts 已执行的尝试次数
 * @param error 有界错误消息
 * @returns failed 结果
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function createFailedResult<TInput>(
  item: NexumBrowserBatchItem<TInput>,
  attempts: number,
  error: string,
): NexumBrowserBatchItemResult<never> {
  return { id: item.id, status: "failed", elapsedMs: 0, attempts, error }
}

/**
 * 汇总所有逻辑项的最终批处理状态。
 *
 * @param results 逻辑项结果
 * @returns completed、partial 或 failed
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function summarizeStatus<TOutput>(
  results: readonly NexumBrowserBatchItemResult<TOutput>[],
): "completed" | "partial" | "failed" {
  if (results.every((item) => item.status === "completed")) return "completed"
  if (results.every((item) => item.status === "failed")) return "failed"
  return "partial"
}

/**
 * 计算非负耗时，避免时钟回拨产生负数。
 *
 * @param startedAt 起始时间
 * @param now 当前时间函数
 * @returns 非负耗时
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function elapsedSince(startedAt: number, now: () => number): number {
  return Math.max(0, now() - startedAt)
}

/**
 * 截断异常文本，避免失败结果携带无界消息。
 *
 * @param cause 未知异常值
 * @param maxLength 最大字符数
 * @returns 有界错误消息
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function boundError(cause: unknown, maxLength: number): string {
  const message = cause instanceof Error ? cause.message : String(cause)
  return message.slice(0, maxLength)
}

/**
 * 创建具有非递减保护的时间函数。
 *
 * @param source 原始时间源
 * @returns 不会回拨的时间函数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function createMonotonicClock(source: () => number): () => number {
  let last = Number.NEGATIVE_INFINITY
  return () => {
    const current = source()
    if (!Number.isFinite(current)) throw new RangeError("Browser Batch 时钟必须是有限数字")
    last = Math.max(last, current)
    return last
  }
}

/**
 * 校验正整数配置。
 *
 * @param value 待校验的值
 * @param name 配置名称
 * @returns 已校验的正整数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function positiveInteger(value: number, name: string): number {
  if (!Number.isInteger(value) || value <= 0) throw new RangeError(`${name} 必须是正整数`)
  return value
}

/**
 * 校验非负整数配置。
 *
 * @param value 待校验的值
 * @param name 配置名称
 * @returns 已校验的非负整数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function nonNegativeInteger(value: number, name: string): number {
  if (!Number.isInteger(value) || value < 0) throw new RangeError(`${name} 必须是非负整数`)
  return value
}
