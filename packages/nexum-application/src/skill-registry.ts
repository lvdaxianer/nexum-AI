/** Nexum Skill 注册生命周期、候选聚合和冲突编排。 */

import {
  NexumSkillRegistryError,
  type NexumSkillCandidate,
  type NexumSkillPackage,
  type NexumSkillRegistration,
  type NexumSkillRegistrationStore,
  type NexumSkillMetadataStore,
  type NexumSkillMetadata,
  type NexumSkillOwner,
  type NexumSkillRegistry,
  type NexumSkillSource,
  type NexumSkillSourceKind,
  type NexumSkillSourceInput,
  type NexumSessionSkillSourceInput,
  type NexumBuiltinSkillInput,
  type NexumSkillSummary,
} from "@nexum/core"
import { createFileSkillRegistrationStore } from "@nexum/persistence-file"
import { createInMemorySkillMetadataStore, createInMemorySkillRegistrationStore } from "@nexum/persistence-memory"
import { createLocalSkillSource } from "@nexum/integrations"
import { isAbsolute } from "node:path"

/** Skill Registry 的可替换来源和注册存储配置。 */
export interface NexumSkillRegistryOptions {
  readonly builtins?: readonly NexumBuiltinSkillInput[]
  readonly skillRoot?: string
  readonly maxFileBytes?: number
  readonly filePath?: string
  readonly source?: NexumSkillSource
  readonly registrationStore?: NexumSkillRegistrationStore
  readonly metadataStore?: NexumSkillMetadataStore
}

const localSourceType = "local-directory" as const

/** 创建只负责 Skill 应用生命周期的 Registry。 */
export function createNexumSkillRegistry(options: NexumSkillRegistryOptions = {}): NexumSkillRegistry {
  const source = options.source ?? createLocalSkillSource({ skillRoot: options.skillRoot, maxFileBytes: options.maxFileBytes })
  const registrationsStore = options.registrationStore ?? (options.filePath
    ? createFileSkillRegistrationStore({ filePath: options.filePath })
    : createInMemorySkillRegistrationStore())
  const metadataStore = options.metadataStore ?? createInMemorySkillMetadataStore()
  let candidates = new Map<string, NexumSkillCandidate>()
  let registrations = new Map<string, NexumSkillRegistration>()
  let loaded: Promise<void> | undefined
  let lifecycle = Promise.resolve()
  const builtins = options.builtins ?? []

  return {
    register: (input) => runExclusive(() => typeof input === "string" ? registerSource(input) : registerSource(input.path, input.name)),
    registerMany: (inputs) => runExclusive(() => registerMany(inputs)),
    refresh: (id) => runExclusive(() => refreshSkills(id)),
    list: async () => listSkills(),
    get: async (id) => getSkill(id),
    unregister: (id) => runExclusive(() => unregisterSkill(id)),
    remove: (id) => runExclusive(() => removeSkill(id)),
    listFor: (owner) => listOwned(owner),
    getFor: (owner, id) => getOwned(owner, id),
    refreshFor: (owner, id) => runExclusive(() => refreshOwned(owner, id)),
    registerFor: (owner, input, skillID) => runExclusive(() => typeof input === "string"
      ? registerLegacyOwned(owner, input, skillID)
      : registerOwned(owner, input)),
    update: (input, path) => runExclusive(() => typeof input === "string"
      ? updateSkill({ name: input, path: path ?? "" })
      : updateSkill(input)),
    updateFor: (owner, id, input, path) => runExclusive(() => updateOwned(owner, id, typeof input === "string"
      ? { name: input, path: path ?? "" }
      : input)),
    copySession: (sourceSessionID, targetSessionID) => runExclusive(() => copySession(sourceSessionID, targetSessionID)),
    unregisterFor: (owner, id) => runExclusive(() => unregisterOwned(owner, id)),
    removeFor: (owner, id) => runExclusive(() => removeOwned(owner, id)),
    copyFor: (owner, id) => runExclusive(() => copyOwned(owner, id)),
  }

  async function registerOwned(owner: NexumSkillOwner, input: NexumSessionSkillSourceInput): Promise<NexumSkillSummary> {
    if (owner.namespace === "global") {
      if (!input.path) throw new Error("Global Skill 注册需要 path")
      return registerSource(input.path, input.name)
    }
    if (!input.path) return copyOwned(owner, input.name)
    const managed = source.managed
    if (!managed || !metadataStore) throw new Error("Session Skill managed root 未配置")
    const now = new Date().toISOString()
    const inspected = await source.scan({ address: source.normalizeAddress(input.path), sourceType: localSourceType, sourceKind: "registered", skillID: input.name, registeredAt: now, updatedAt: now })
    if (inspected.status !== "ready") throw new Error("Session Skill 源目录无效")
    if (inspected.id !== input.name) throw new Error("Skill name 与源目录不匹配")
    const targetID = input.name
    const existing = await metadataStore.get(owner, targetID)
    if (existing?.digest === inspected.digest && existing.status === "ready") return copyMetadataSummary(existing)
    let target: string | undefined
    try {
      target = await managed.copyToManaged(owner, input.path, targetID)
      const candidate = await source.scan({ address: target, sourceType: localSourceType, sourceKind: "registered", skillID: targetID, registeredAt: existing?.registeredAt ?? now, updatedAt: now })
      const summary = copyOwnedSummary(candidate, owner)
      await metadataStore.upsert(toMetadata(summary, target))
      return summary
    } catch (error) {
      if (!existing && target) {
        await managed.removeOwned(owner, targetID).catch(() => {})
        await metadataStore.remove(owner, targetID).catch(() => {})
      }
      throw error
    }
  }

  /**
   * 原子注册一批 Global Skill，保留同 digest 的幂等项并拒绝内容冲突。
   *
   * @param inputs - 批量注册输入
   * @returns 按输入顺序返回的 Skill 摘要
   * @author lvdaxianer@yeah.net
   * @date 2026-12-13
   */
  async function registerMany(inputs: readonly NexumSkillSourceInput[]): Promise<readonly NexumSkillSummary[]> {
    const batch = validateSkillBatch(inputs)
    await ensureLoaded()
    const plans = await Promise.all(batch.map(async (input) => {
      const inspected = await source.scan({ address: source.normalizeAddress(input.path), sourceType: localSourceType, sourceKind: "registered", skillID: input.name, registeredAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
      if (inspected.id !== input.name) throw new NexumSkillRegistryError("batch_invalid", "Skill name 与源目录不匹配")
      const current = candidates.get(input.name)
      if (current && (current.sourceKind !== "registered" || current.status !== "ready" || current.digest !== inspected.digest)) throw new NexumSkillRegistryError("batch_conflict", `Skill 已存在且内容不同: ${input.name}`)
      return { input, current }
    }))
    const created: string[] = []
    try {
      return await plans.reduce(async (pending, plan) => {
        const summaries = await pending
        if (plan.current) return [...summaries, copySummary(plan.current)]
        const summary = await registerSource(plan.input.path, plan.input.name)
        created.push(summary.id)
        return [...summaries, summary]
      }, Promise.resolve([] as NexumSkillSummary[]))
    } catch (error) {
      await Promise.allSettled(created.map((id) => removeSkill(id)))
      throw error
    }
  }

  async function registerLegacyOwned(owner: NexumSkillOwner, address: string, skillID?: string): Promise<NexumSkillSummary> {
    if (owner.namespace === "global") return registerSource(address, skillID)
    const candidate = await source.scan({ address: source.normalizeAddress(address), sourceType: localSourceType, sourceKind: "registered", ...(skillID ? { skillID } : {}), registeredAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
    return registerOwned(owner, { name: skillID ?? candidate.id, path: address })
  }

  async function listOwned(owner: NexumSkillOwner): Promise<readonly NexumSkillSummary[]> {
    if (owner.namespace === "global") return listSkills()
    if (!metadataStore) return []
    return (await metadataStore.list(owner)).map(copyMetadataSummary).sort(compareSummary)
  }

  async function getOwned(owner: NexumSkillOwner, id: string): Promise<NexumSkillPackage | undefined> {
    if (owner.namespace === "global") return getSkill(id)
    if (!metadataStore) return undefined
    const metadata = await metadataStore.get(owner, id)
    if (!metadata || metadata.status !== "ready") return undefined
    const candidate = await source.scan({
      address: metadata.path,
      sourceType: localSourceType,
      ...(metadata.sourceKind ? { sourceKind: metadata.sourceKind } : {}),
      skillID: metadata.id,
      registeredAt: metadata.registeredAt ?? metadata.updatedAt,
      updatedAt: metadata.updatedAt,
    })
    if (candidate.status !== "ready") return undefined
    return { ...copyOwnedSummary(candidate, owner), read: candidate.read }
  }

  async function refreshOwned(owner: NexumSkillOwner, id?: string): Promise<void> {
    if (owner.namespace === "global") {
      await refreshSkills(id)
      return
    }
    if (!metadataStore) throw new Error("Session Skill managed root 未配置")
    const managed = source.managed
    if (!managed) throw new Error("Session Skill managed root 未配置")
    const discovered = new Set((await managed.discoverOwned(owner)).map((candidate) => candidate.address))
    const entries = (await metadataStore.list(owner)).filter((metadata) => id === undefined || metadata.id === id)
    await Promise.all(entries.map(async (metadata) => {
      if (!discovered.has(metadata.path)) {
        await metadataStore.remove(owner, metadata.id)
        return
      }
      const candidate = await source.scan({
        address: metadata.path,
        sourceType: localSourceType,
        sourceKind: metadata.sourceKind,
        skillID: metadata.id,
        registeredAt: metadata.registeredAt,
        updatedAt: new Date().toISOString(),
      })
      const reconciled = candidate.id === metadata.id
        ? candidate
        : { ...candidate, id: metadata.id, status: "invalid" as const, diagnostics: [...candidate.diagnostics, "Skill ID 不能在注册后变更"] }
      await metadataStore.upsert(toMetadata(copyOwnedSummary(reconciled, owner), metadata.path))
    }))
  }

  async function unregisterOwned(owner: NexumSkillOwner, id: string): Promise<void> {
    if (owner.namespace === "global") return unregisterSkill(id)
    if (!metadataStore) throw new Error("Session Skill managed root 未配置")
    await metadataStore.remove(owner, id)
  }

  async function removeOwned(owner: NexumSkillOwner, id: string): Promise<void> {
    if (owner.namespace === "global") return removeSkill(id)
    const managed = source.managed
    if (!managed || !metadataStore) throw new Error("Session Skill managed root 未配置")
    const metadata = await metadataStore.get(owner, id)
    await metadataStore.remove(owner, id)
    try {
      await managed.removeOwned(owner, id)
    } catch (error) {
      if (metadata) await metadataStore.upsert(metadata).catch(() => {})
      throw error
    }
  }

  async function copyOwned(owner: NexumSkillOwner, id: string): Promise<NexumSkillSummary> {
    if (owner.namespace === "global") return getSummaryOrThrow(id)
    const managed = source.managed
    if (!managed || !metadataStore) throw new Error("Session Skill managed root 未配置")
    await ensureLoaded()
    const candidate = candidates.get(id)
    if (!candidate) throw new Error("Skill 不存在")
    if (candidate.status !== "ready") throw new Error("Skill 不可复制")
    const existing = await metadataStore.get(owner, id)
    if (existing?.digest === candidate.digest && existing.status === "ready") return copyMetadataSummary(existing)
    const now = new Date().toISOString()
    let target: string | undefined
    try {
      target = await managed.copyToManaged(owner, candidate.address, id)
      const copied = await source.scan({ address: target, sourceType: localSourceType, sourceKind: "registered", skillID: id, registeredAt: existing?.registeredAt ?? now, updatedAt: now })
      const summary = copyOwnedSummary(copied, owner)
      await metadataStore.upsert(toMetadata(summary, target))
      return summary
    } catch (error) {
      if (!existing && target) {
        await managed.removeOwned(owner, id).catch(() => {})
        await metadataStore.remove(owner, id).catch(() => {})
      }
      throw error
    }
  }

  async function updateSkill(input: NexumSkillSourceInput): Promise<NexumSkillSummary> {
    await ensureLoaded()
    const current = candidates.get(input.name)
    if (!current) throw new Error("Skill 不存在")
    if (current.sourceKind === "builtin") throw new NexumSkillRegistryError("builtin", "内置 Skill 不能通过注册接口更新")
    const normalizedAddress = source.normalizeAddress(input.path)
    const inspected = await source.scan({
      address: normalizedAddress,
      sourceType: localSourceType,
      sourceKind: "registered",
      registeredAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    if (inspected.id !== input.name) throw new Error("更新后的 Skill name 必须保持不变")
    if (current.address === normalizedAddress) return registerSource(normalizedAddress)

    const previous = registrations.get(current.address)
    if (!previous) throw new Error("Skill 注册记录不存在")
    await removeRegistrations([current.address])
    registrations.delete(current.address)
    try {
      return await registerSource(normalizedAddress)
    } catch (error) {
      registrations.delete(normalizedAddress)
      await registrationsStore.remove(normalizedAddress).catch(() => {})
      registrations.set(previous.address, previous)
      await restoreRegistrations([previous])
      await refreshSkills().catch(() => {})
      throw error
    }
  }

  async function updateOwned(owner: NexumSkillOwner, id: string, input: NexumSkillSourceInput): Promise<NexumSkillSummary> {
    if (input.name !== id) throw new Error("更新前后的 Skill name 必须一致")
    if (owner.namespace === "global") return updateSkill(input)
    return registerOwned(owner, input)
  }

  async function copySession(sourceSessionID: string, targetSessionID: string): Promise<void> {
    if (!metadataStore || !source.managed) return
    const sourceOwner = { namespace: "session" as const, sessionID: sourceSessionID }
    const targetOwner = { namespace: "session" as const, sessionID: targetSessionID }
    const entries = await metadataStore.list(sourceOwner)
    const existingTarget = await source.managed.discoverOwned(targetOwner)
    await Promise.all(existingTarget.map((candidate) => source.managed!.removeOwned(targetOwner, candidate.id)))
    await metadataStore.deleteSession(targetSessionID)
    const copied: string[] = []
    try {
      await entries.reduce(async (pending, metadata) => {
        await pending
        const target = await source.managed!.copyToManaged(targetOwner, metadata.path, metadata.id)
        copied.push(metadata.id)
        const candidate = await source.scan({
          address: target,
          sourceType: localSourceType,
          sourceKind: "registered",
          skillID: metadata.id,
          registeredAt: metadata.registeredAt,
          updatedAt: new Date().toISOString(),
        })
        await metadataStore.upsert(toMetadata(copyOwnedSummary(candidate, targetOwner), target))
      }, Promise.resolve())
    } catch (error) {
      await Promise.all(copied.map((id) => source.managed!.removeOwned(targetOwner, id)))
      await metadataStore.deleteSession(targetSessionID)
      throw error
    }
  }

  async function getSummaryOrThrow(id: string): Promise<NexumSkillSummary> {
    const summary = (await listSkills()).find((item) => item.id === id)
    if (!summary) throw new Error("Skill 不存在")
    return summary
  }

  async function registerSource(address: string, expectedID?: string): Promise<NexumSkillSummary> {
    await ensureLoaded()
    const normalizedAddress = source.normalizeAddress(address)
    const managed = requireManagedSource()
    const now = new Date().toISOString()
    const inspected = await source.scan({
      address: normalizedAddress,
      sourceType: localSourceType,
      sourceKind: "registered",
      ...(expectedID ? { skillID: expectedID } : {}),
      registeredAt: now,
      updatedAt: now,
    })
    const skillID = expectedID ?? inspected.id
    if (expectedID && inspected.id !== expectedID) throw new Error("Skill name 与源目录不匹配")
    const target = await managed.copyToManaged({ namespace: "global" }, normalizedAddress, skillID)
    const obsolete = [...registrations.entries()]
      .filter(([entryAddress, registration]) => entryAddress !== target && (registration.skillID === skillID || candidates.get(skillID)?.address === entryAddress))
      .map(([entryAddress]) => entryAddress)
    await removeRegistrations(obsolete)
    const previous = registrations.get(target) ?? (obsolete.length > 0 ? registrations.get(obsolete[0]!) : undefined)
    obsolete.forEach((entryAddress) => registrations.delete(entryAddress))
    registrations.set(target, { ...createRegistration(target, previous, "registered", now), skillID })
    await registrationsStore.save(registrations.get(target)!)
    await refreshSkills(skillID)
    const candidate = candidates.get(skillID)
    if (!candidate) throw new Error("Skill 注册失败")
    return copySummary(candidate)
  }

  function requireManagedSource() {
    const managed = source.managed
    if (!managed) throw new NexumSkillRegistryError("managed_root_not_configured", "Skill managed root 未配置")
    if (!managed.managedRoot || !isAbsolute(managed.managedRoot)) {
      throw new NexumSkillRegistryError("managed_root_invalid", "Skill managed root 必须是绝对路径")
    }
    return managed
  }

  async function refreshSkills(id?: string): Promise<void> {
    await ensureLoaded()
    const discovered = registrations.size === 0
      ? (await source.discover()).map((candidate) => withSourceKind(candidate, candidate.sourceKind ?? sourceKindForAddress(candidate.address)))
      : []
    const sources = selectSources(id)
    const registered = await Promise.all(
      sources.map(async (registration) => withSourceKind(await source.scan(registration), registration.sourceKind ?? sourceKindForAddress(registration.address))),
    )
    const byAddress = new Map([...discovered, ...registered].map((candidate) => [candidate.address, candidate]))
    const refreshedAddresses = new Set(registered.map((candidate) => candidate.address))
    const untouched = id
      ? [...candidates.values()].filter((candidate) => !refreshedAddresses.has(candidate.address))
      : []
    candidates = groupCandidates([...untouched, ...byAddress.values()])
    await persistGlobalMetadata([...candidates.values()])
    const updated = updateRegistrations(registrations, [...byAddress.values()])
    registrations = updated
    await Promise.all(
      [...updated.values()]
        .filter((registration) => byAddress.has(registration.address))
        .map((registration) => registrationsStore.save(registration)),
    )
  }

  async function listSkills(): Promise<readonly NexumSkillSummary[]> {
    await ensureLoaded()
    return [...candidates.values()].map(copySummary).sort(compareSummary)
  }

  async function getSkill(id: string): Promise<NexumSkillPackage | undefined> {
    await ensureLoaded()
    const candidate = candidates.get(id)
    if (!candidate || candidate.status !== "ready") return undefined
    return { ...copySummary(candidate), read: candidate.read }
  }

  async function unregisterSkill(id: string): Promise<void> {
    await ensureLoaded()
    const addresses = findRegisteredAddresses(id)
    if (addresses.length === 0) {
      await metadataStore?.remove({ namespace: "global" }, id)
      candidates.delete(id)
      return
    }
    if (addresses.some((address) => registrations.get(address)?.sourceKind === "builtin")) {
      throw new NexumSkillRegistryError("builtin", "内置 Skill 不能取消注册，请使用删除操作移除受控副本")
    }
    const managed = requireManagedSource()
    const registrationsToRestore = addresses.map((address) => registrations.get(address)!)
    await removeRegistrations(addresses)
    try {
      await managed.removeOwned({ namespace: "global" }, id)
    } catch {
      await restoreRegistrations(registrationsToRestore)
      throw new NexumSkillRegistryError("source_remove_failed", "受控 Global Skill 删除失败，注册记录已保留")
    }
    addresses.forEach((address) => registrations.delete(address))
    candidates.delete(id)
    await metadataStore?.remove({ namespace: "global" }, id)
    await refreshSkills()
  }

  /**
   * 删除受控全局目录中的内置 Skill 副本并清理 Registry 状态。
   *
   * @param id - Skill ID
   * @author lvdaxianer@yeah.net
   * @date 2026-11-28
   */
  async function removeSkill(id: string): Promise<void> {
    await ensureLoaded()
    const addresses = findRegisteredAddresses(id)
    if (addresses.length === 0) {
      await metadataStore?.remove({ namespace: "global" }, id)
      candidates.delete(id)
      return
    }
    const current = candidates.get(id)
    if (current?.status === "conflict") throw new NexumSkillRegistryError("source_not_removable", "冲突 Skill 不能按 ID 删除源目录")
    const registered = addresses.every((address) => registrations.get(address)?.sourceKind === "registered")
    if (registered) {
      const managed = requireManagedSource()
      const registrationsToRestore = addresses.map((address) => registrations.get(address)!)
      await removeRegistrations(addresses)
      try {
        await managed.removeOwned({ namespace: "global" }, id)
      } catch {
        await restoreRegistrations(registrationsToRestore)
        throw new NexumSkillRegistryError("source_remove_failed", "受控 Global Skill 删除失败，注册记录已保留")
      }
      addresses.forEach((address) => registrations.delete(address))
      candidates.delete(id)
      await metadataStore?.remove({ namespace: "global" }, id)
      await refreshSkills()
      return
    }
    const remove = source.remove
    if (addresses.some((address) => registrations.get(address)?.sourceKind !== "builtin") || !remove) {
      throw new NexumSkillRegistryError("source_not_removable", "只有内置 Skill 支持删除源目录")
    }
    const registrationsToRestore = addresses.map((address) => registrations.get(address)!)
    await Promise.all(addresses.map(async (address) => verifySkillIdentity(id, registrations.get(address)!)))
    await removeRegistrations(addresses)
    try {
      await Promise.all(addresses.map((address) => remove(address)))
    } catch {
      await restoreRegistrations(registrationsToRestore)
      throw new NexumSkillRegistryError("source_remove_failed", "Skill 源目录删除失败，注册记录已保留")
    }
    addresses.forEach((address) => registrations.delete(address))
    candidates.delete(id)
    await metadataStore?.remove({ namespace: "global" }, id)
    await refreshSkills()
  }

  async function ensureLoaded(): Promise<void> {
    if (loaded) return loaded
    loaded = (async () => {
      await installBuiltins()
      const items = await registrationsStore.list()
      registrations = new Map(items.map((registration) => [registration.address, normalizeRegistration(registration, sourceKindForAddress(registration.address, registration))]))
      const discoveredBuiltins = await source.discover()
        .then((items) => items.filter((candidate) => candidate.sourceKind === "builtin"))
      await discoveredBuiltins.reduce(async (pending, candidate) => {
        await pending
        if (registrations.has(candidate.address)) return
        const registration = createRegistration(candidate.address, undefined, "builtin")
        registrations.set(candidate.address, registration)
        await registrationsStore.save(registration)
      }, Promise.resolve())
      const activeBuiltinCandidates = discoveredBuiltins.filter((candidate) => registrations.get(candidate.address)?.sourceKind === "builtin")
      if (registrations.size > 0) {
        const metadata = await metadataStore?.list({ namespace: "global" }) ?? []
        if (metadata.length > 0) {
          const builtinAddresses = new Set(activeBuiltinCandidates.map((candidate) => candidate.address))
          const metadataCandidates = metadata
            .filter((item) => !builtinAddresses.has(item.path))
            .map(candidateFromMetadata)
          candidates = groupCandidates([...metadataCandidates, ...activeBuiltinCandidates])
          await persistGlobalMetadata([...candidates.values()])
          return
        }
        const discovered = await Promise.all(
          [...registrations.values()].map(async (registration) => withSourceKind(
            await source.scan(registration),
            registration.sourceKind ?? sourceKindForAddress(registration.address),
          )),
        )
        candidates = groupCandidates(discovered)
        await persistGlobalMetadata([...candidates.values()])
        return
      }
      const discovered = (await source.discover()).map((candidate) => withSourceKind(candidate, candidate.sourceKind ?? sourceKindForAddress(candidate.address)))
      registrations = new Map(discovered.map((candidate) => [candidate.address, createRegistration(candidate.address, undefined, candidate.sourceKind ?? sourceKindForAddress(candidate.address))]))
      await Promise.all([...registrations.values()].map((registration) => registrationsStore.save(registration)))
      candidates = groupCandidates(discovered)
      await persistGlobalMetadata([...candidates.values()])
    })()
    return loaded
  }

  async function installBuiltins(): Promise<void> {
    if (builtins.length === 0) return
    const managed = requireManagedSource()
    await builtins.reduce(async (pending, builtin) => {
      await pending
      if (!isAbsolute(builtin.path)) throw new NexumSkillRegistryError("managed_root_invalid", "内置 Skill path 必须是绝对路径")
      await managed.installBuiltin(builtin.path, builtin.name)
    }, Promise.resolve())
  }

  function selectSources(id: string | undefined): NexumSkillRegistration[] {
    if (!id) return [...registrations.values()]
    const current = candidates.get(id)
    return [...registrations.values()].filter((registration) => registration.skillID === id || registration.address === current?.address)
  }

  function findRegisteredAddresses(id: string): string[] {
    const current = candidates.get(id)
    return [...registrations.values()]
      .filter((registration) => registration.skillID === id || registration.address === current?.address)
      .map((registration) => registration.address)
  }

  /**
   * 根据持久化记录或受控 Global 目录判断地址的来源归属。
   *
   * @param address - 规范化后的 Skill 地址
   * @param previous - 可选的旧注册记录
   * @returns 来源归属
   * @author lvdaxianer@yeah.net
   * @date 2026-11-28
   */
  function sourceKindForAddress(address: string, previous?: NexumSkillRegistration): NexumSkillSourceKind {
    if (previous?.sourceKind) return previous.sourceKind
    if (source.isConfiguredAddress?.(address)) return "builtin"
    return "registered"
  }

  /**
   * 串行执行会改变 Registry 状态的生命周期操作。
   *
   * @param operation - 待执行的生命周期操作
   * @returns 操作结果
   * @author lvdaxianer@yeah.net
   * @date 2026-11-28
   */
  function runExclusive<T>(operation: () => Promise<T>): Promise<T> {
    const next = lifecycle.then(operation, operation)
    lifecycle = next.then(() => undefined, () => undefined)
    return next
  }

  /**
   * 删除注册记录并在部分失败时恢复已删除记录。
   *
   * @param addresses - 待删除的规范化地址
   * @author lvdaxianer@yeah.net
   * @date 2026-11-28
   */
  async function removeRegistrations(addresses: readonly string[]): Promise<void> {
    const removed: NexumSkillRegistration[] = []
    try {
      await addresses.reduce(async (pending, address) => {
        await pending
        const registration = registrations.get(address)!
        await registrationsStore.remove(address)
        removed.push(registration)
      }, Promise.resolve())
    } catch {
      await restoreRegistrations(removed)
      throw new NexumSkillRegistryError("persistence_failed", "Skill 注册状态保存失败，源目录未改动")
    }
  }

  /**
   * 恢复已删除的注册记录并等待所有恢复结果。
   *
   * @param registrationsToRestore - 要恢复的注册记录
   * @author lvdaxianer@yeah.net
   * @date 2026-11-28
   */
  async function restoreRegistrations(registrationsToRestore: readonly NexumSkillRegistration[]): Promise<void> {
    const restored = await Promise.allSettled(registrationsToRestore.map((registration) => registrationsStore.save(registration)))
    if (restored.some((result) => result.status === "rejected")) {
      throw new NexumSkillRegistryError("persistence_failed", "Skill 注册状态恢复失败，请刷新 Registry")
    }
  }

  /**
   * 删除前重新扫描并确认源目录仍对应请求中的 Skill。
   *
   * @param id - 请求中的 Skill ID
   * @param registration - 当前注册记录
   * @returns 完成校验的 Promise
   * @author lvdaxianer@yeah.net
   * @date 2026-11-28
   */
  async function verifySkillIdentity(id: string, registration: NexumSkillRegistration): Promise<void> {
    const current = await source.scan(registration)
    if (current.id !== id) throw new NexumSkillRegistryError("source_not_removable", "Skill 源目录与当前 ID 不匹配")
  }

  async function persistGlobalMetadata(values: readonly NexumSkillCandidate[]): Promise<void> {
    if (!metadataStore) return
    await Promise.all(values.map((candidate) => metadataStore.upsert(toMetadata(copySummary(candidate), candidate.address))))
    const currentIDs = new Set(values.map((candidate) => candidate.id))
    await Promise.all((await metadataStore.list({ namespace: "global" }))
      .filter((metadata) => !currentIDs.has(metadata.id))
      .map((metadata) => metadataStore.remove({ namespace: "global" }, metadata.id)))
  }

  function candidateFromMetadata(metadata: NexumSkillMetadata): NexumSkillCandidate {
    const registration: NexumSkillRegistration = {
      address: metadata.path,
      sourceType: localSourceType,
      sourceKind: metadata.sourceKind,
      skillID: metadata.id,
      registeredAt: metadata.registeredAt,
      updatedAt: metadata.updatedAt,
    }
    return {
      ...copyMetadataSummary(metadata),
      address: metadata.path,
      read: async (relativePath) => (await source.scan(registration)).read(relativePath),
    }
  }
}

function createRegistration(
  address: string,
  previous?: NexumSkillRegistration,
  sourceKind: NexumSkillSourceKind = previous?.sourceKind ?? "registered",
  now = new Date().toISOString(),
): NexumSkillRegistration {
  return {
    address,
    sourceType: localSourceType,
    sourceKind,
    ...(previous?.skillID ? { skillID: previous.skillID } : {}),
    registeredAt: previous?.registeredAt ?? now,
    updatedAt: now,
    ...(previous?.digest ? { digest: previous.digest } : {}),
    ...(previous?.status ? { status: previous.status } : {}),
    ...(previous?.diagnostics ? { diagnostics: previous.diagnostics } : {}),
  }
}

/**
 * 校验批量注册的数量和稳定名称约束。
 *
 * @param inputs - 待校验的批量输入
 * @returns 通过边界校验的输入
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function validateSkillBatch(inputs: readonly NexumSkillSourceInput[]): readonly NexumSkillSourceInput[] {
  if (inputs.length === 0 || inputs.length > 64) throw new NexumSkillRegistryError("batch_invalid", "Skill 批次必须包含 1 到 64 项")
  if (new Set(inputs.map((input) => input.name)).size !== inputs.length) throw new NexumSkillRegistryError("batch_invalid", "Skill 批次不能包含重复 name")
  return inputs
}

/**
 * 为旧注册记录补齐来源归属。
 *
 * @param registration - 旧注册记录
 * @param sourceKind - 推断出的来源归属
 * @returns 兼容当前模型的注册记录
 * @author lvdaxianer@yeah.net
 * @date 2026-11-28
 */
function normalizeRegistration(registration: NexumSkillRegistration, sourceKind: NexumSkillSourceKind): NexumSkillRegistration {
  return registration.sourceKind === sourceKind ? registration : { ...registration, sourceKind }
}

function updateRegistrations(
  sources: ReadonlyMap<string, NexumSkillRegistration>,
  refreshed: readonly NexumSkillCandidate[],
): Map<string, NexumSkillRegistration> {
  const byAddress = new Map(refreshed.map((candidate) => [candidate.address, candidate]))
  const now = new Date().toISOString()
  return new Map(
    [...sources.entries()].map(([address, registration]) => {
      const candidate = byAddress.get(address)
      if (!candidate) return [address, registration]
      return [
        address,
        {
          ...registration,
          sourceKind: candidate.sourceKind ?? registration.sourceKind ?? "registered",
          skillID: candidate.id,
          updatedAt: now,
          digest: candidate.digest,
          status: candidate.status,
          diagnostics: candidate.diagnostics,
        },
      ]
    }),
  )
}

/**
 * 为来源扫描候选绑定来源归属。
 *
 * @param candidate - 来源扫描候选
 * @param sourceKind - 来源归属
 * @returns 带来源归属的候选
 * @author lvdaxianer@yeah.net
 * @date 2026-11-28
 */
function withSourceKind(candidate: NexumSkillCandidate, sourceKind: NexumSkillSourceKind): NexumSkillCandidate {
  return candidate.sourceKind === sourceKind ? candidate : { ...candidate, sourceKind }
}

function groupCandidates(discovered: readonly NexumSkillCandidate[]): Map<string, NexumSkillCandidate> {
  const grouped = new Map<string, NexumSkillCandidate[]>()
  discovered.forEach((candidate) => {
    const items = grouped.get(candidate.id) ?? []
    items.push(candidate)
    grouped.set(candidate.id, items)
  })
  return new Map([...grouped.entries()].map(([id, items]) => [id, resolveCandidates(id, items)]))
}

function resolveCandidates(id: string, candidates: readonly NexumSkillCandidate[]): NexumSkillCandidate {
  const first = candidates[0]!
  if (candidates.length === 1) return first
  return { ...first, id, status: "conflict", diagnostics: ["duplicate skill id"] }
}

function copySummary(candidate: NexumSkillCandidate): NexumSkillSummary {
  return {
    id: candidate.id,
    name: candidate.name,
    description: candidate.description,
    ...(candidate.version ? { version: candidate.version } : {}),
    digest: candidate.digest,
    fileCount: candidate.fileCount,
    files: [...candidate.files],
    status: candidate.status,
    diagnostics: [...candidate.diagnostics],
    ...(candidate.toolDeclarations
      ? {
          toolDeclarations: candidate.toolDeclarations.map((declaration) => ({
            providerID: declaration.providerID,
            names: [...declaration.names],
          })),
        }
      : {}),
    ...(candidate.sourceType ? { sourceType: candidate.sourceType } : {}),
    sourceKind: candidate.sourceKind ?? "registered",
    ...(candidate.namespace ? { namespace: candidate.namespace } : {}),
    ...(candidate.sessionID ? { sessionID: candidate.sessionID } : {}),
    ...(candidate.registeredAt ? { registeredAt: candidate.registeredAt } : {}),
    ...(candidate.updatedAt ? { updatedAt: candidate.updatedAt } : {}),
  }
}

function copyOwnedSummary(candidate: NexumSkillCandidate, owner: NexumSkillOwner): NexumSkillSummary {
  return { ...copySummary(candidate), namespace: owner.namespace, ...(owner.namespace === "session" ? { sessionID: owner.sessionID } : {}) }
}

function toMetadata(summary: NexumSkillSummary, path: string): NexumSkillMetadata {
  const now = new Date().toISOString()
  return {
    ...summary,
    path,
    namespace: summary.namespace ?? "global",
    sourceKind: summary.sourceKind ?? "registered",
    registeredAt: summary.registeredAt ?? now,
    updatedAt: summary.updatedAt ?? now,
    ...(summary.namespace === "session" ? { sessionID: summary.sessionID } : {}),
  }
}

function copyMetadataSummary(metadata: NexumSkillMetadata): NexumSkillSummary {
  const { path: _path, ...summary } = metadata
  return { ...summary, files: [...summary.files], diagnostics: [...summary.diagnostics], ...(summary.toolDeclarations ? { toolDeclarations: summary.toolDeclarations.map((item) => ({ providerID: item.providerID, names: [...item.names] })) } : {}) }
}

function compareSummary(left: NexumSkillSummary, right: NexumSkillSummary): number {
  return left.id.localeCompare(right.id)
}
