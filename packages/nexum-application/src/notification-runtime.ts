/**
 * Nexum 通知服务：运行事件映射、通知领域操作与事件 Hub 包装。
 *
 * 通知是 Application 层能力：Store 只负责持久化，偏好抑制、去重与事件发布都在本文件完成。
 */

import {
  NEXUM_NOTIFICATION_DEFAULT_LIMIT,
  NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
  NEXUM_NOTIFICATION_MAX_LIMIT,
  NexumNotificationStoreError,
  type NexumNotification,
  type NexumNotificationCategory,
  type NexumNotificationCreateInput,
  type NexumNotificationCreateResult,
  type NexumNotificationEvent,
  type NexumNotificationFilter,
  type NexumNotificationPage,
  type NexumNotificationPreference,
  type NexumNotificationPreferenceUpdate,
  type NexumNotificationSeverity,
  type NexumNotificationStore,
  type RuntimeEvent,
} from "@nexum/core"
import type { NexumEventHub } from "@nexum/persistence"

/** 通知事件监听器；单个监听器抛错不会影响其他监听器。 */
export type NexumNotificationListener = (event: NexumNotificationEvent) => void

/** 通知列表查询输入。 */
export interface NexumNotificationListInput {
  readonly recipientID: string
  readonly filter?: NexumNotificationFilter
  readonly cursor?: string
  readonly limit?: number
}

/** 通知全部已读输入。 */
export interface NexumNotificationMarkAllReadInput {
  readonly recipientID: string
  readonly filter?: NexumNotificationFilter
}

/** 通知全部已读结果。 */
export interface NexumNotificationReadAllResult {
  readonly updated: number
  readonly unreadCount: number
}

/** Application 通知服务端口。 */
export interface NexumNotificationService {
  readonly list: (input: NexumNotificationListInput) => Promise<NexumNotificationPage>
  readonly unreadCount: (input: { readonly recipientID: string }) => Promise<number>
  readonly get: (notificationID: string) => Promise<NexumNotification | undefined>
  readonly create: (input: NexumNotificationCreateInput) => Promise<NexumNotificationCreateResult>
  readonly markRead: (notificationID: string) => Promise<NexumNotification | undefined>
  readonly markUnread: (notificationID: string) => Promise<NexumNotification | undefined>
  readonly markAllRead: (input: NexumNotificationMarkAllReadInput) => Promise<NexumNotificationReadAllResult>
  readonly delete: (notificationID: string) => Promise<boolean>
  readonly getPreference: (recipientID: string) => Promise<NexumNotificationPreference>
  readonly updatePreference: (
    recipientID: string,
    update: NexumNotificationPreferenceUpdate,
  ) => Promise<NexumNotificationPreference>
  readonly subscribe: (listener: NexumNotificationListener) => () => void
  /** 观察运行时事件；任何失败都被吞掉，绝不抛出。 */
  readonly observeRuntimeEvent: (event: RuntimeEvent) => Promise<void>
}

/** 通知服务构造选项。 */
export interface NexumNotificationServiceOptions {
  readonly store: NexumNotificationStore
  readonly now?: () => string
}

interface RuntimeEventNotificationTemplate {
  readonly category: NexumNotificationCategory
  readonly severity: NexumNotificationSeverity
  readonly title: string
  /** 正文尾部，与 `Session ${sessionID}` 拼成完整正文。 */
  readonly bodyTail: string
}

const RUNTIME_EVENT_NOTIFICATION_TEMPLATES = new Map<string, RuntimeEventNotificationTemplate>([
  ["session.completed", { category: "session", severity: "success", title: "Session 运行完成", bodyTail: "运行完成" }],
  ["session.failed", { category: "session", severity: "error", title: "Session 运行失败", bodyTail: "运行失败" }],
  ["session.cancelled", { category: "session", severity: "info", title: "Session 已取消", bodyTail: "已取消" }],
  ["run.failed", { category: "session", severity: "error", title: "运行失败", bodyTail: "运行失败" }],
  ["run.timeout", { category: "session", severity: "error", title: "运行超时", bodyTail: "运行超时" }],
  ["subagent.result.ready", { category: "subagent", severity: "success", title: "子代理结果已就绪", bodyTail: "子代理结果已就绪" }],
  ["subagent.failed", { category: "subagent", severity: "error", title: "子代理失败", bodyTail: "子代理失败" }],
  ["subagent.cancelled", { category: "subagent", severity: "info", title: "子代理已取消", bodyTail: "子代理已取消" }],
  [
    "workspace.integration.conflicted",
    { category: "workspace", severity: "warning", title: "工作区集成冲突", bodyTail: "工作区集成冲突" },
  ],
  ["workspace.failed", { category: "workspace", severity: "error", title: "工作区失败", bodyTail: "工作区失败" }],
  ["workspace.cleaned", { category: "workspace", severity: "success", title: "工作区已清理", bodyTail: "工作区已清理" }],
  ["plugin.failed", { category: "plugin", severity: "warning", title: "插件运行失败", bodyTail: "插件运行失败" }],
  ["coding-loop.limit.reached", { category: "session", severity: "warning", title: "达到循环上限", bodyTail: "达到循环上限" }],
  ["permission.requested", { category: "session", severity: "warning", title: "等待权限确认", bodyTail: "等待权限确认" }],
])

/**
 * 把运行时事件映射为通知创建输入。
 *
 * `eventID` 缺失（或空字符串）时返回 `undefined`：否则 `dedupeKey` 会退化成 `"type:undefined"`，
 * 让不同类型的事件互相吞掉。
 */
export function mapRuntimeEventToNotification(event: RuntimeEvent): NexumNotificationCreateInput | undefined {
  const eventID = event.eventID
  if (!eventID) return undefined
  const template = RUNTIME_EVENT_NOTIFICATION_TEMPLATES.get(event.type)
  if (!template) return undefined
  return {
    recipientID: NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
    category: template.category,
    severity: template.severity,
    title: template.title,
    body: `Session ${event.sessionID} ${template.bodyTail}${runtimeErrorSuffix(event)}`,
    sessionID: event.sessionID,
    sourceType: "runtime-event",
    sourceID: eventID,
    dedupeKey: `${event.type}:${eventID}`,
  }
}

/** 将安全结构化错误压缩进通知正文，不读取原始异常内容。 */
function runtimeErrorSuffix(event: RuntimeEvent): string {
  const data = event.data
  const error = data?.error
  if (!error || typeof error !== "object" || Array.isArray(error)) return ""
  const record = error as Record<string, unknown>
  const code = typeof record.code === "string" ? record.code : ""
  const type = typeof record.type === "string" ? record.type : ""
  const action = typeof record.recoveryAction === "string" ? record.recoveryAction : ""
  if (!code || !type || !action) return ""
  return `：${type}/${code}，恢复动作：${action}`
}

/** 创建通知服务：负责偏好抑制、去重、事件发布与运行时事件桥接。 */
export function createNexumNotificationService(options: NexumNotificationServiceOptions): NexumNotificationService {
  const store = options.store
  const now = options.now ?? (() => new Date().toISOString())
  const listeners = new Set<NexumNotificationListener>()

  const publish = (event: NexumNotificationEvent): void => {
    for (const listener of listeners) {
      try {
        listener(event)
      } catch {
        // 一个监听器失败不能影响其他监听器，也不能让已提交的通知写入变成失败
      }
    }
  }

  /** 逐页扫描同 recipientID 的记录，寻找相同 dedupeKey 的既有通知。 */
  const findDeduped = async (
    recipientID: string,
    dedupeKey: string,
    cursor?: string,
  ): Promise<NexumNotification | undefined> => {
    const page = await store.list({ recipientID, cursor, limit: NEXUM_NOTIFICATION_MAX_LIMIT })
    const existing = page.items.find((item) => item.dedupeKey === dedupeKey)
    if (existing) return existing
    if (!page.nextCursor) return undefined
    return findDeduped(recipientID, dedupeKey, page.nextCursor)
  }

  const service: NexumNotificationService = {
    async list(input) {
      const limit = input.limit ?? NEXUM_NOTIFICATION_DEFAULT_LIMIT
      if (!Number.isInteger(limit) || limit < 1 || limit > NEXUM_NOTIFICATION_MAX_LIMIT) {
        throw new NexumNotificationStoreError("invalid_input")
      }
      const page = await store.list({
        recipientID: input.recipientID,
        ...(input.filter ? { filter: input.filter } : {}),
        ...(input.cursor ? { cursor: input.cursor } : {}),
        limit,
      })
      return {
        items: page.items,
        ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
        unreadCount: await store.unreadCount(input.recipientID),
        total: page.total,
      }
    },
    async unreadCount(input) {
      return store.unreadCount(input.recipientID)
    },
    async get(notificationID) {
      return store.get(notificationID)
    },
    async create(input) {
      const recipientID = input.recipientID ?? NEXUM_NOTIFICATION_DEFAULT_RECIPIENT
      const preference = await store.getPreference(recipientID)
      if (
        preference.mutedCategories.includes(input.category) ||
        preference.mutedSeverities.includes(input.severity)
      ) {
        return { suppressed: true }
      }
      if (input.dedupeKey) {
        const existing = await findDeduped(recipientID, input.dedupeKey)
        if (existing) return { notification: existing, suppressed: false }
      }
      const notification = await store.create({ ...input, recipientID })
      publish({
        type: "notification.created",
        recipientID: notification.recipientID,
        notificationID: notification.notificationID,
        notification,
        occurredAt: now(),
      })
      return { notification, suppressed: false }
    },
    async markRead(notificationID) {
      const existing = await store.get(notificationID)
      if (!existing) return undefined
      if (existing.readAt !== undefined) return existing
      const timestamp = now()
      const updated = await store.update({ ...existing, readAt: timestamp, updatedAt: timestamp })
      publish({
        type: "notification.updated",
        recipientID: updated.recipientID,
        notificationID: updated.notificationID,
        notification: updated,
        occurredAt: timestamp,
      })
      return updated
    },
    async markUnread(notificationID) {
      const existing = await store.get(notificationID)
      if (!existing) return undefined
      if (existing.readAt === undefined) return existing
      const timestamp = now()
      const updated = await store.update({ ...existing, readAt: undefined, updatedAt: timestamp })
      publish({
        type: "notification.updated",
        recipientID: updated.recipientID,
        notificationID: updated.notificationID,
        notification: updated,
        occurredAt: timestamp,
      })
      return updated
    },
    async markAllRead(input) {
      const timestamp = now()
      const updated = await store.markAllRead(input.recipientID, {
        readAt: timestamp,
        ...(input.filter ? { filter: input.filter } : {}),
      })
      if (updated > 0) {
        publish({
          type: "notification.read_all",
          recipientID: input.recipientID,
          updated,
          occurredAt: timestamp,
        })
      }
      return { updated, unreadCount: await store.unreadCount(input.recipientID) }
    },
    async delete(notificationID) {
      const existing = await store.get(notificationID)
      if (!existing) return false
      const deleted = await store.delete(notificationID)
      if (!deleted) return false
      publish({
        type: "notification.deleted",
        recipientID: existing.recipientID,
        notificationID,
        occurredAt: now(),
      })
      return true
    },
    async getPreference(recipientID) {
      return store.getPreference(recipientID)
    },
    async updatePreference(recipientID, update) {
      return store.updatePreference(recipientID, {
        ...update,
        ...(update.mutedCategories ? { mutedCategories: uniqueSorted(update.mutedCategories) } : {}),
        ...(update.mutedSeverities ? { mutedSeverities: uniqueSorted(update.mutedSeverities) } : {}),
      })
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    async observeRuntimeEvent(event) {
      const mapped = mapRuntimeEventToNotification(event)
      if (!mapped) return
      try {
        await service.create(mapped)
      } catch {
        // 通知失败绝不能阻断运行时事件流
      }
    },
  }

  return service
}

/**
 * 包装事件 Hub：在 `append`/`publish` 成功后把事件交给通知服务观察。
 *
 * 所有 Hub 成员都显式委托给原实例；`oldestSequence`/`ready` 只在原实例提供时透传。
 */
export function createNotificationAwareEventHub(
  eventHub: NexumEventHub,
  service: NexumNotificationService,
): NexumEventHub {
  const oldestSequence = eventHub.oldestSequence
  const ready = eventHub.ready
  return {
    subscribe: (sessionID, options) => eventHub.subscribe(sessionID, options),
    replay: (sessionID, options) => eventHub.replay(sessionID, options),
    lastSequence: (sessionID) => eventHub.lastSequence(sessionID),
    ...(oldestSequence ? { oldestSequence: (sessionID: string) => oldestSequence(sessionID) } : {}),
    nextSequence: (sessionID) => eventHub.nextSequence(sessionID),
    append: async (event) => {
      const committed = await eventHub.append(event)
      await service.observeRuntimeEvent(committed)
      return committed
    },
    delete: (sessionID) => eventHub.delete(sessionID),
    ...(ready ? { ready: () => ready() } : {}),
    publish: async (event) => {
      await eventHub.publish(event)
      await service.observeRuntimeEvent(event)
    },
  }
}

/** 去重并按字符串升序排序偏好屏蔽列表。 */
function uniqueSorted<T extends string>(values: readonly T[]): readonly T[] {
  return [...new Set(values)].sort()
}
