/**
 * 将现有 Nexum 子代理协调器包装为统一 Agent Adapter。
 *
 * 该适配器不复制子代理状态机，父子 Session、权限回传、结果结算和并发控制
 * 继续由 Core coordinator 负责，从而保持旧行为和恢复语义。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */

import {
  NEXUM_AGENT_CAPABILITIES,
  NEXUM_AGENT_PROTOCOL_VERSION,
  NEXUM_AGENT_ROLES,
} from "@nexum/protocol"
import type { AgentAvailabilityStatus, AgentDescriptor } from "@nexum/protocol"
import type {
  NexumAgentAdapter,
  NexumSubagentCoordinator,
} from "@nexum/core"

/** 创建 LocalForkAdapter 时可覆盖的本地 Agent 描述。 */
export interface NexumLocalForkAdapterOptions {
  readonly coordinator: NexumSubagentCoordinator
  readonly id?: string
  readonly displayName?: string
  readonly status?: AgentAvailabilityStatus
}

/** LocalForkAdapter 暴露原 coordinator 的生命周期和权限端口。 */
export interface NexumLocalForkAdapter extends NexumAgentAdapter {
  readonly coordinator: NexumSubagentCoordinator
  readonly spawn: NexumSubagentCoordinator["spawn"]
  readonly fork: NexumSubagentCoordinator["fork"]
  readonly prompt: NexumSubagentCoordinator["prompt"]
  readonly beginRun?: NexumSubagentCoordinator["beginRun"]
  readonly list: NexumSubagentCoordinator["list"]
  readonly isOrchestrating: NexumSubagentCoordinator["isOrchestrating"]
  readonly waitForChildren?: NexumSubagentCoordinator["waitForChildren"]
  readonly get: NexumSubagentCoordinator["get"]
  readonly cancel: NexumSubagentCoordinator["cancel"]
  readonly closeChildren: NexumSubagentCoordinator["closeChildren"]
  readonly flushSettlements: NexumSubagentCoordinator["flushSettlements"]
  readonly close?: NexumSubagentCoordinator["close"]
  readonly collect: NexumSubagentCoordinator["collect"]
  readonly listPermissions: NexumSubagentCoordinator["listPermissions"]
  readonly replyPermission: NexumSubagentCoordinator["replyPermission"]
  readonly recover: NexumSubagentCoordinator["recover"]
}

/**
 * 创建本地 fork Agent Adapter。
 *
 * @param options 现有 coordinator 和可选的目录描述
 * @returns 保持原子代理语义的 LocalForkAdapter
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
export function createNexumLocalForkAdapter(options: NexumLocalForkAdapterOptions): NexumLocalForkAdapter {
  const descriptor: AgentDescriptor = {
    id: options.id ?? "local-fork",
    displayName: options.displayName ?? "Local Fork Agent",
    adapterID: "local-fork",
    protocolVersion: NEXUM_AGENT_PROTOCOL_VERSION,
    roles: NEXUM_AGENT_ROLES,
    capabilities: NEXUM_AGENT_CAPABILITIES,
    status: options.status ?? "available",
    transport: "in_process",
  }
  const adapter: NexumLocalForkAdapter = {
    descriptor,
    coordinator: options.coordinator,
    spawn: options.coordinator.spawn,
    fork: options.coordinator.fork,
    prompt: options.coordinator.prompt,
    list: options.coordinator.list,
    isOrchestrating: options.coordinator.isOrchestrating,
    get: options.coordinator.get,
    cancel: options.coordinator.cancel,
    closeChildren: options.coordinator.closeChildren,
    flushSettlements: options.coordinator.flushSettlements,
    collect: options.coordinator.collect,
    listPermissions: options.coordinator.listPermissions,
    replyPermission: options.coordinator.replyPermission,
    recover: options.coordinator.recover,
    ...(options.coordinator.beginRun ? { beginRun: options.coordinator.beginRun } : {}),
    ...(options.coordinator.waitForChildren ? { waitForChildren: options.coordinator.waitForChildren } : {}),
    ...(options.coordinator.close ? { close: options.coordinator.close } : {}),
  }
  return adapter
}
