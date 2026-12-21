/** Nexum 通知中心的进程内与 JSON 文件存储实现。 */

import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import {
  NEXUM_NOTIFICATION_CATEGORIES,
  NEXUM_NOTIFICATION_DEFAULT_LIMIT,
  NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
  NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
  NEXUM_NOTIFICATION_MAX_LIMIT,
  NEXUM_NOTIFICATION_SEVERITIES,
  NexumNotificationStoreError,
} from "@nexum/core"
import type {
  NexumNotification,
  NexumNotificationCategory,
  NexumNotificationCreateInput,
  NexumNotificationFilter,
  NexumNotificationPreference,
  NexumNotificationPreferenceUpdate,
  NexumNotificationSeverity,
  NexumNotificationStore,
  NexumNotificationStorePage,
  NexumNotificationStoreQuery,
} from "@nexum/core"

export interface FileNotificationStoreOptions {
  readonly filePath: string
}

interface NotificationState {
  readonly notifications: Map<string, NexumNotification>
  readonly preferences: Map<string, NexumNotificationPreference>
}

/** 创建进程内通知 Store，适合测试和不需要重启恢复的 Runtime。 */
export function createInMemoryNotificationStore(): NexumNotificationStore {
  const notifications = new Map<string, NexumNotification>()
  const preferences = new Map<string, NexumNotificationPreference>()
  return createNotificationStore({
    async read() {
      return { notifications: new Map(notifications), preferences: new Map(preferences) }
    },
    async write(state) {
      notifications.clear()
      state.notifications.forEach((notification, notificationID) => notifications.set(notificationID, notification))
      preferences.clear()
      state.preferences.forEach((preference, recipientID) => preferences.set(recipientID, preference))
    },
  })
}

/** 创建可跨 Runtime 重启读取的 JSON 文件通知 Store。 */
export function createFileNotificationStore(options: FileNotificationStoreOptions): NexumNotificationStore {
  let loaded: Promise<NotificationState> | undefined
  let writeQueue = Promise.resolve()
  const read = async () => {
    if (!loaded) loaded = readNotificationFile(options.filePath)
    await writeQueue
    const state = await loaded
    return { notifications: new Map(state.notifications), preferences: new Map(state.preferences) }
  }
  const write = async (next: NotificationState) => {
    const operation = writeQueue.then(async () => {
      await persistNotificationFile(options.filePath, next)
      loaded = Promise.resolve(next)
    })
    writeQueue = operation.then(() => undefined, () => undefined)
    await operation
  }
  return createNotificationStore({ read, write })
}

function createNotificationStore(options: {
  readonly read: () => Promise<NotificationState>
  readonly write: (state: NotificationState) => Promise<void>
}): NexumNotificationStore {
  let operationQueue = Promise.resolve()
  const exclusive = <T>(operation: () => Promise<T>) => {
    const current = operationQueue.then(operation, operation)
    operationQueue = current.then(() => undefined, () => undefined)
    return current
  }
  return {
    async list(query: NexumNotificationStoreQuery): Promise<NexumNotificationStorePage> {
      const limit = resolveLimit(query.limit)
      const matched = Array.from((await options.read()).notifications.values())
        .filter((notification) => notification.recipientID === query.recipientID && matchesFilter(notification, query.filter))
        .sort(compareNotifications)
      const startIndex = resolveCursorIndex(matched, query.cursor)
      const items = matched.slice(startIndex, startIndex + limit)
      const lastItem = items.at(-1)
      return {
        items,
        total: matched.length,
        ...(lastItem && startIndex + limit < matched.length ? { nextCursor: lastItem.notificationID } : {}),
      }
    },
    async get(notificationID) {
      return (await options.read()).notifications.get(notificationID)
    },
    async create(input: NexumNotificationCreateInput) {
      return exclusive(async () => {
        const state = await options.read()
        const recipientID = input.recipientID ?? NEXUM_NOTIFICATION_DEFAULT_RECIPIENT
        const dedupeKey = input.dedupeKey
        if (hasDedupeKey(dedupeKey)) {
          const existing = Array.from(state.notifications.values()).find(
            (notification) => notification.recipientID === recipientID && notification.dedupeKey === dedupeKey,
          )
          if (existing) return existing
        }
        const now = new Date().toISOString()
        const notification: NexumNotification = {
          notificationID: randomUUID(),
          recipientID,
          category: input.category,
          severity: input.severity,
          title: input.title,
          body: input.body,
          ...(input.sessionID !== undefined ? { sessionID: input.sessionID } : {}),
          ...(input.sourceType !== undefined ? { sourceType: input.sourceType } : {}),
          ...(input.sourceID !== undefined ? { sourceID: input.sourceID } : {}),
          ...(dedupeKey !== undefined ? { dedupeKey } : {}),
          createdAt: now,
          updatedAt: now,
        }
        state.notifications.set(notification.notificationID, notification)
        await options.write(state)
        return notification
      })
    },
    async update(notification) {
      return exclusive(async () => {
        const state = await options.read()
        state.notifications.set(notification.notificationID, notification)
        await options.write(state)
        return notification
      })
    },
    async delete(notificationID) {
      return exclusive(async () => {
        const state = await options.read()
        if (!state.notifications.delete(notificationID)) return false
        await options.write(state)
        return true
      })
    },
    async unreadCount(recipientID) {
      return Array.from((await options.read()).notifications.values()).filter(
        (notification) => notification.recipientID === recipientID && notification.readAt === undefined,
      ).length
    },
    async markAllRead(recipientID, markOptions) {
      return exclusive(async () => {
        const state = await options.read()
        const targets = Array.from(state.notifications.values()).filter(
          (notification) =>
            notification.recipientID === recipientID &&
            notification.readAt === undefined &&
            matchesFilter(notification, markOptions.filter),
        )
        if (targets.length === 0) return 0
        targets.forEach((notification) =>
          state.notifications.set(notification.notificationID, {
            ...notification,
            readAt: markOptions.readAt,
            updatedAt: markOptions.readAt,
          }),
        )
        await options.write(state)
        return targets.length
      })
    },
    async getPreference(recipientID) {
      return (await options.read()).preferences.get(recipientID) ?? defaultPreference(recipientID)
    },
    async updatePreference(recipientID, update: NexumNotificationPreferenceUpdate) {
      return exclusive(async () => {
        const state = await options.read()
        const current = state.preferences.get(recipientID) ?? defaultPreference(recipientID)
        const preference: NexumNotificationPreference = {
          recipientID,
          mutedCategories: uniqueCategories(update.mutedCategories ?? current.mutedCategories),
          mutedSeverities: uniqueSeverities(update.mutedSeverities ?? current.mutedSeverities),
          realtimeEnabled: update.realtimeEnabled ?? current.realtimeEnabled,
          updatedAt: new Date().toISOString(),
        }
        state.preferences.set(recipientID, preference)
        await options.write(state)
        return preference
      })
    },
    async deleteBySession(sessionID) {
      await exclusive(async () => {
        const state = await options.read()
        const targets = Array.from(state.notifications.values()).filter((notification) => notification.sessionID === sessionID)
        if (targets.length === 0) return
        targets.forEach((notification) => state.notifications.delete(notification.notificationID))
        await options.write(state)
      })
    },
  }
}

function resolveLimit(limit: number | undefined): number {
  if (limit === undefined) return NEXUM_NOTIFICATION_DEFAULT_LIMIT
  if (!Number.isInteger(limit) || limit <= 0) throw new NexumNotificationStoreError("invalid_input", "通知分页 limit 必须是正整数")
  return Math.min(limit, NEXUM_NOTIFICATION_MAX_LIMIT)
}

function resolveCursorIndex(matched: readonly NexumNotification[], cursor: string | undefined): number {
  if (cursor === undefined) return 0
  const index = matched.findIndex((notification) => notification.notificationID === cursor)
  if (index === -1) throw new NexumNotificationStoreError("invalid_cursor")
  return index + 1
}

function matchesFilter(notification: NexumNotification, filter: NexumNotificationFilter | undefined): boolean {
  if (filter === undefined) return true
  if (filter.status === "unread" && notification.readAt !== undefined) return false
  if (filter.status === "read" && notification.readAt === undefined) return false
  if (filter.category !== undefined && notification.category !== filter.category) return false
  if (filter.severity !== undefined && notification.severity !== filter.severity) return false
  if (filter.sessionID !== undefined && notification.sessionID !== filter.sessionID) return false
  return true
}

function compareNotifications(left: NexumNotification, right: NexumNotification): number {
  if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1
  if (left.notificationID !== right.notificationID) return left.notificationID < right.notificationID ? 1 : -1
  return 0
}

function hasDedupeKey(dedupeKey: string | undefined): dedupeKey is string {
  return dedupeKey !== undefined && dedupeKey !== ""
}

function defaultPreference(recipientID: string): NexumNotificationPreference {
  return {
    recipientID,
    mutedCategories: [],
    mutedSeverities: [],
    realtimeEnabled: true,
    updatedAt: NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
  }
}

function uniqueCategories(values: readonly NexumNotificationCategory[]): readonly NexumNotificationCategory[] {
  return Array.from(new Set(values)).filter((value) => NEXUM_NOTIFICATION_CATEGORIES.includes(value))
}

function uniqueSeverities(values: readonly NexumNotificationSeverity[]): readonly NexumNotificationSeverity[] {
  return Array.from(new Set(values)).filter((value) => NEXUM_NOTIFICATION_SEVERITIES.includes(value))
}

interface StoredNotificationFile {
  readonly version: 1
  readonly notifications: readonly NexumNotification[]
  readonly preferences: readonly NexumNotificationPreference[]
}

async function readNotificationFile(filePath: string): Promise<NotificationState> {
  const text = await readFile(filePath, "utf8").catch((error: unknown) => {
    if (isMissingFile(error)) return undefined
    throw error
  })
  if (text === undefined) return { notifications: new Map(), preferences: new Map() }
  const payload: unknown = JSON.parse(text)
  if (!isStoredNotificationFile(payload)) throw new Error("通知文件格式无效")
  return {
    notifications: new Map(payload.notifications.map((notification) => [notification.notificationID, notification])),
    preferences: new Map(payload.preferences.map((preference) => [preference.recipientID, preference])),
  }
}

async function persistNotificationFile(filePath: string, state: NotificationState): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`
  const payload: StoredNotificationFile = {
    version: 1,
    notifications: Array.from(state.notifications.values()),
    preferences: Array.from(state.preferences.values()),
  }
  await writeFile(temporaryPath, `${JSON.stringify(payload)}\n`, { encoding: "utf8", mode: 0o600 })
  await rename(temporaryPath, filePath)
}

function isStoredNotificationFile(value: unknown): value is StoredNotificationFile {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return record.version === 1 && Array.isArray(record.notifications) && Array.isArray(record.preferences)
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"
}
