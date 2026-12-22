import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount, type JSXElement } from "solid-js"
import { DropdownMenu } from "@kobalte/core/dropdown-menu"
import { Tabs } from "@kobalte/core/tabs"
import { Tooltip } from "@kobalte/core/tooltip"
import { Nexum, NexumClientError } from "@nexum/client"
import { ChatSurface, chatSurfaceText } from "@nexum/chat-surface"
import { listNexumOfficialProviderProfiles } from "@nexum/integrations/model-adapters/provider-profiles"
import { Drawer } from "./drawer"
import { ModelSelect, ModelTextField } from "./model-form-controls"
import { ConfirmDialog } from "./confirm-dialog"
import { mergeSessionSnapshot, mergeSessionStatus } from "./session-state"
import { applyMcpRuntimeList, markMcpRuntimeUnavailable, mergeMcpServers, mcpScopeLabel, mcpStatusLabel, mcpTransportLabel, summarizeMcpServers } from "./mcp-state"
import { WORKBENCH_THEME } from "./theme"
import type {
  NexumMcpServer,
  NexumAgentMode,
  NexumModelDefinition,
  NexumModelProbe,
  NexumRolePrompt,
  NexumSession,
  NexumLocale,
  NexumSkill,
  NexumOrchestrationState,
} from "@nexum/client"
import { localeDisplayName, sessionLocale } from "./locale-state"

type SessionSummary = NexumSession
type ModelProbeResult = NexumModelProbe
type SkillSummary = NexumSkill
type ModelField =
  | "baseUrl"
  | "model"
  | "contextWindow"
  | "maxOutputTokens"
  | "credential"
  | "multimodalID"
  | "multimodalBaseUrl"
  | "multimodalModel"
  | "multimodalContextWindow"
  | "multimodalMaxOutputTokens"
  | "multimodalCredential"
type ModelFieldErrors = Partial<Record<ModelField, string>>
type ActionState = "idle" | "pending" | "success" | "error"
type ActiveChildSession = { readonly parentSessionID: string; readonly childSessionID: string }
type ActiveSessionDeletionTargets = { readonly parentActive: boolean; readonly children: readonly ActiveChildSession[] }

const CHILD_SESSION_STOP_TIMEOUT_MS = 5_000
const CHILD_SESSION_POLL_INTERVAL_MS = 100
const OFFICIAL_PROVIDER_PROFILES = listNexumOfficialProviderProfiles()
const OFFICIAL_MODEL_PRESETS = OFFICIAL_PROVIDER_PROFILES.flatMap((profile) => profile.presets.map((preset) => ({ profile, preset })))

function findOfficialPreset(adapterID: string, presetID: string) {
  return OFFICIAL_MODEL_PRESETS.find((entry) => entry.profile.adapterID === adapterID && entry.preset.id === presetID)
}

function modelMetadata(modelType: "text-generation" | "multimodal-generation", preset?: (typeof OFFICIAL_MODEL_PRESETS)[number]["preset"]) {
  if (preset) {
    return {
      inputModalities: preset.inputModalities,
      outputModalities: preset.outputModalities,
      capabilities: preset.capabilities,
    }
  }
  if (modelType === "multimodal-generation") {
    return {
      inputModalities: ["text", "image"] as const,
      outputModalities: ["text"] as const,
      capabilities: ["text", "vision", "streaming"] as const,
    }
  }
  return {
    inputModalities: ["text"] as const,
    outputModalities: ["text"] as const,
    capabilities: ["text", "streaming"] as const,
  }
}

/**
 * 判断表单文本是否为 JavaScript 安全范围内的正整数。
 */
function isPositiveIntegerText(value: string): boolean {
  return /^\d+$/.test(value.trim()) && Number(value) > 0 && Number.isSafeInteger(Number(value))
}

export type NexumSurfacesProps = {
  /** 宿主注入的 Nexum Server API 基地址；未提供时使用构建配置或当前页面默认地址。 */
  readonly apiBaseUrl?: string
}

export function NexumSurfaces(props: NexumSurfacesProps = {}) {
  const apiBaseUrl = props.apiBaseUrl ?? defaultApiBaseUrl()
  const client = Nexum.make({ baseUrl: apiBaseUrl })
  const [baseUrl, setBaseUrl] = createSignal("")
  const [model, setModel] = createSignal("")
  const [contextWindow, setContextWindow] = createSignal("")
  const [maxOutputTokens, setMaxOutputTokens] = createSignal("")
  const [modelSource, setModelSource] = createSignal<"preset" | "custom">("custom")
  const [adapterID, setAdapterID] = createSignal("default")
  const [presetID, setPresetID] = createSignal("default")
  const [protocol, setProtocol] = createSignal("chat-completions")
  const [modelType, setModelType] = createSignal<"text-generation" | "multimodal-generation">("text-generation")
  const [credentialRef, setCredentialRef] = createSignal("")
  const [credential, setCredential] = createSignal("")
  const [modelDefinitions, setModelDefinitions] = createSignal<NexumModelDefinition[]>([])
  const [multimodalID, setMultimodalID] = createSignal("vision-parser")
  const [multimodalBaseUrl, setMultimodalBaseUrl] = createSignal("")
  const [multimodalModel, setMultimodalModel] = createSignal("")
  const [multimodalContextWindow, setMultimodalContextWindow] = createSignal("")
  const [multimodalMaxOutputTokens, setMultimodalMaxOutputTokens] = createSignal("")
  const [multimodalSource, setMultimodalSource] = createSignal<"preset" | "custom">("custom")
  const [multimodalAdapterID, setMultimodalAdapterID] = createSignal("default")
  const [multimodalPresetID, setMultimodalPresetID] = createSignal("default")
  const [multimodalProtocol, setMultimodalProtocol] = createSignal("chat-completions")
  const [multimodalModelType, setMultimodalModelType] = createSignal<"text-generation" | "multimodal-generation">("multimodal-generation")
  const [multimodalCredentialRef, setMultimodalCredentialRef] = createSignal("")
  const [multimodalCredential, setMultimodalCredential] = createSignal("")
  const [sessionCreateName, setSessionCreateName] = createSignal("")
  const [sessionCreateMode, setSessionCreateMode] = createSignal<NexumAgentMode>("build")
  const [directory, setDirectory] = createSignal("")
  const [sessionID, setSessionID] = createSignal("")
  const [sessions, setSessions] = createSignal<SessionSummary[]>([])
  const [orchestrationStates, setOrchestrationStates] = createSignal<readonly NexumOrchestrationState[]>([])
  const [locale, setLocale] = createSignal<NexumLocale>("zh-CN")
  const [localeBusy, setLocaleBusy] = createSignal(false)
  const [localeError, setLocaleError] = createSignal("")
  const [modelSaveBusy, setModelSaveBusy] = createSignal(false)
  const [sessionBusy, setSessionBusy] = createSignal(false)
  const [agentModeBusy, setAgentModeBusy] = createSignal(false)
  const [probeBusy, setProbeBusy] = createSignal(false)
  const [probeResult, setProbeResult] = createSignal<ModelProbeResult | undefined>()
  const [modelErrors, setModelErrors] = createSignal<ModelFieldErrors>({})
  const [modelSaveState, setModelSaveState] = createSignal<ActionState>("idle")
  const [modelSaveMessage, setModelSaveMessage] = createSignal("")
  const [multimodalSaveBusy, setMultimodalSaveBusy] = createSignal(false)
  const [multimodalSaveState, setMultimodalSaveState] = createSignal<ActionState>("idle")
  const [multimodalSaveMessage, setMultimodalSaveMessage] = createSignal("")
  const [directoryError, setDirectoryError] = createSignal("")
  const [sessionNameError, setSessionNameError] = createSignal("")
  const [sessionCreateState, setSessionCreateState] = createSignal<ActionState>("idle")
  const [sessionCreateMessage, setSessionCreateMessage] = createSignal("")
  const [refreshBusy, setRefreshBusy] = createSignal(false)
  const [modelDrawerOpen, setModelDrawerOpen] = createSignal(false)
  const [modelServiceTab, setModelServiceTab] = createSignal("task")
  const [sessionDrawerOpen, setSessionDrawerOpen] = createSignal(false)
  const [sessionEditDrawerOpen, setSessionEditDrawerOpen] = createSignal(false)
  const [rolePromptDrawerOpen, setRolePromptDrawerOpen] = createSignal(false)
  const [sessionEditName, setSessionEditName] = createSignal("")
  const [skillsDrawerOpen, setSkillsDrawerOpen] = createSignal(false)
  const [skills, setSkills] = createSignal<SkillSummary[]>([])
  const [skillLoading, setSkillLoading] = createSignal(false)
  const [skillError, setSkillError] = createSignal("")
  const [skillBusy, setSkillBusy] = createSignal(false)
  const [skillName, setSkillName] = createSignal("")
  const [skillAddress, setSkillAddress] = createSignal("")
  const [skillRegisterState, setSkillRegisterState] = createSignal<ActionState>("idle")
  const [skillRegisterMessage, setSkillRegisterMessage] = createSignal("")
  const [skillValidation, setSkillValidation] = createSignal<Record<string, string>>({})
  const [skillDetailID, setSkillDetailID] = createSignal("")
  const [skillDetail, setSkillDetail] = createSignal<SkillSummary | undefined>()
  const [skillDetailBusy, setSkillDetailBusy] = createSignal(false)
  const [skillDetailError, setSkillDetailError] = createSignal("")
  const [skillUnregisterID, setSkillUnregisterID] = createSignal("")
  const [skillUnregisterBusy, setSkillUnregisterBusy] = createSignal(false)
  const [skillUnregisterConfirmOpen, setSkillUnregisterConfirmOpen] = createSignal(false)
  const [skillRemoveID, setSkillRemoveID] = createSignal("")
  const [skillRemoveBusy, setSkillRemoveBusy] = createSignal(false)
  const [skillRemoveConfirmOpen, setSkillRemoveConfirmOpen] = createSignal(false)
  const [mcpServers, setMcpServers] = createSignal<NexumMcpServer[]>([])
  const [mcpLoading, setMcpLoading] = createSignal(false)
  const [mcpError, setMcpError] = createSignal("")
  const [mcpRuntimeUnavailable, setMcpRuntimeUnavailable] = createSignal(false)
  const [mcpActionID, setMcpActionID] = createSignal("")
  const [mcpDrawerOpen, setMcpDrawerOpen] = createSignal(false)
  const [mcpDisableConfirmOpen, setMcpDisableConfirmOpen] = createSignal(false)
  const [mcpDisableConfirmID, setMcpDisableConfirmID] = createSignal("")
  const [mcpToolCounts, setMcpToolCounts] = createSignal<Record<string, number>>({})
  const mcpSummary = createMemo(() => summarizeMcpServers(mcpServers()))
  /** 页脚 MCP 芯片的聚合健康态，驱动颜色与文案。 */
  const mcpHealth = createMemo(() => {
    if (mcpError()) return "error"
    const summary = mcpSummary()
    if (summary.total === 0) return "empty"
    if (summary.failed > 0 || summary.authFailed > 0) return "failed"
    if (summary.pending > 0 || summary.retrying > 0 || summary.needsAuth > 0 || summary.credentialMissing > 0) return "attention"
    return "ok"
  })
  const mcpTriggerLabel = createMemo(() => {
    const summary = mcpSummary()
    switch (mcpHealth()) {
      case "error": return "MCP 不可用"
      case "empty": return "MCP 未配置"
      default: return `MCP ${summary.connected}/${summary.total}`
    }
  })
  const mcpTriggerTitle = createMemo(() => {
    if (mcpError()) return friendlyMcpError(mcpError())
    const summary = mcpSummary()
    if (summary.total === 0) return "尚未注册 MCP Server"
    return `${summary.connected} 已连接 / ${summary.total} 个 Server`
  })
  const mcpDisableTarget = createMemo(() => mcpServers().find((server) => mcpServerActionKey(server) === mcpDisableConfirmID()))
  const [rolePrompt, setRolePrompt] = createSignal<NexumRolePrompt | undefined>()
  const [rolePromptDraft, setRolePromptDraft] = createSignal("")
  const [rolePromptDirty, setRolePromptDirty] = createSignal(false)
  const [rolePromptBusy, setRolePromptBusy] = createSignal(false)
  const [rolePromptState, setRolePromptState] = createSignal<ActionState>("idle")
  const [rolePromptMessage, setRolePromptMessage] = createSignal("")
  /** 聊天列自定义宽度（CSS 值，空字符串 = 默认全宽），通过中缝拖拽把手调整。 */
  const [chatCol, setChatCol] = createSignal(localStorage.getItem("nexum.chatCol") ?? "")
  const [notice, setNotice] = createSignal("准备开始一次 Nexum 运行")
  const [modelConfigured, setModelConfigured] = createSignal(false)
  // Core 已保存的模型名：与表单草稿解耦，编辑抽屉里的草稿不影响输入栏的禁用与模型展示。
  const [savedModel, setSavedModel] = createSignal("")
  const [renameBusy, setRenameBusy] = createSignal(false)
  const [deleteBusy, setDeleteBusy] = createSignal(false)
  const [deleteState, setDeleteState] = createSignal<ActionState>("idle")
  const [deleteMessage, setDeleteMessage] = createSignal("")
  const [deleteConfirmOpen, setDeleteConfirmOpen] = createSignal(false)
  const [forceDeleteConfirmOpen, setForceDeleteConfirmOpen] = createSignal(false)
  const [forceDeleteCount, setForceDeleteCount] = createSignal(0)
  const [forkingSessionID, setForkingSessionID] = createSignal("")
  let sessionSelectSequence = 0
  let skillLoadSequence = 0
  let skillReloadQueued = false
  let mcpPollingActive = false
  let mcpRefreshTimer: ReturnType<typeof setTimeout> | undefined
  let mcpPollingTimer: ReturnType<typeof setInterval> | undefined

  onMount(() => {
    document.documentElement.dataset.theme = WORKBENCH_THEME
  })

  onMount(async () => {
    await loadLocale()
    const active = await client.experimental.nexum.model.get().catch(() => undefined)
    if (active?.data) {
      setBaseUrl(active.data.baseUrl)
      setModel(active.data.model)
      setContextWindow(active.data.contextWindow?.toString() ?? "")
      setMaxOutputTokens(active.data.maxOutputTokens?.toString() ?? "")
      const activePreset = findOfficialPreset(active.data.adapterID, active.data.presetID)
      setModelSource(activePreset ? "preset" : "custom")
      setAdapterID(active.data.adapterID)
      setPresetID(active.data.presetID)
      setProtocol(active.data.protocol)
      setModelType(active.data.modelType)
      setCredentialRef(active.data.credentialRef ?? "")
      setModelConfigured(true)
      setSavedModel(active.data.model)
      setNotice(active.data.credentialConfigured ? "模型配置已加载" : "模型服务地址已加载")
    }
    await Promise.all([restoreSession().catch(() => undefined), loadSkills(), loadRolePrompt(), loadModelDefinitions()])
    if (!active) setNotice("Nexum API 尚未连接")
  })

  async function loadLocale() {
    if (localeBusy()) return
    setLocaleBusy(true)
    try {
      const result = await client.experimental.nexum.locale.get()
      setLocale(result.data.locale)
      setLocaleError("")
    } catch (error) {
      setLocaleError(messageFrom(error, chatSurfaceText(locale(), "languageChangeFailed")))
    } finally {
      setLocaleBusy(false)
    }
  }

  async function updateLocale(next: NexumLocale) {
    if (next === locale() || localeBusy()) return
    const previous = locale()
    setLocaleBusy(true)
    setLocaleError("")
    try {
      const result = await client.experimental.nexum.locale.update({ locale: next })
      setLocale(result.data.locale)
    } catch (error) {
      setLocale(previous)
      setLocaleError(messageFrom(error, chatSurfaceText(previous, "languageChangeFailed")))
    } finally {
      setLocaleBusy(false)
    }
  }

  onMount(() => {
    mcpPollingActive = true
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        if (mcpRefreshTimer) clearTimeout(mcpRefreshTimer)
        mcpRefreshTimer = undefined
        return
      }
      void refreshMcpServers()
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)
    void refreshMcpServers()
    mcpPollingTimer = setInterval(() => {
      if (document.visibilityState === "visible") void refreshMcpServers()
    }, 3000)
    onCleanup(() => {
      mcpPollingActive = false
      if (mcpRefreshTimer) clearTimeout(mcpRefreshTimer)
      if (mcpPollingTimer) clearInterval(mcpPollingTimer)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    })
  })

  async function loadModelDefinitions() {
    try {
      const result = await client.experimental.nexum.models.list()
      const definitions = [...result.data.models]
      setModelDefinitions(definitions)
      const vision = definitions.find((definition) => definition.kind === "multimodal" && definition.capabilities.includes("vision"))
      if (!vision) return
      setMultimodalID(vision.id)
      setMultimodalBaseUrl(vision.baseUrl)
      setMultimodalModel(vision.model)
      setMultimodalContextWindow(vision.contextWindow?.toString() ?? "")
      setMultimodalMaxOutputTokens(vision.maxOutputTokens?.toString() ?? "")
      const visionPreset = findOfficialPreset(vision.adapterID, vision.presetID)
      setMultimodalSource(visionPreset ? "preset" : "custom")
      setMultimodalAdapterID(vision.adapterID)
      setMultimodalPresetID(vision.presetID)
      setMultimodalProtocol(vision.protocol)
      setMultimodalModelType(vision.modelType)
      setMultimodalCredentialRef(vision.credentialRef ?? "")
    } catch {
      setModelDefinitions([])
    }
  }

  function visionModelDefinition() {
    return modelDefinitions().find((definition) => definition.kind === "multimodal" && definition.capabilities.includes("vision"))
  }

  function selectModelPreset(nextAdapterID: string, nextPresetID: string) {
    const selected = findOfficialPreset(nextAdapterID, nextPresetID)
    if (!selected) return
    setModelSource("preset")
    setAdapterID(selected.profile.adapterID)
    setPresetID(selected.preset.id)
    setProtocol(selected.preset.protocol)
    setModelType(selected.preset.modelType)
    setBaseUrl(selected.preset.baseUrl)
    setModel(selected.preset.model)
    setContextWindow(selected.preset.contextWindow?.toString() ?? "")
    setMaxOutputTokens(selected.preset.maxOutputTokens?.toString() ?? "")
    markModelEdited("model")
  }

  function selectModelSource(nextSource: "preset" | "custom") {
    if (nextSource === "custom") {
      setModelSource("custom")
      setAdapterID("default")
      setPresetID("default")
      setProtocol("chat-completions")
      setModelType("text-generation")
      setContextWindow("")
      setMaxOutputTokens("")
      markModelEdited("model")
      return
    }
    const first = OFFICIAL_MODEL_PRESETS[0]
    if (first) selectModelPreset(first.profile.adapterID, first.preset.id)
  }

  function selectMultimodalPreset(nextAdapterID: string, nextPresetID: string) {
    const selected = OFFICIAL_MODEL_PRESETS.find(
      (entry) => entry.profile.adapterID === nextAdapterID && entry.preset.id === nextPresetID && entry.preset.inputModalities.includes("image"),
    )
    if (!selected) return
    setMultimodalSource("preset")
    setMultimodalAdapterID(selected.profile.adapterID)
    setMultimodalPresetID(selected.preset.id)
    setMultimodalProtocol(selected.preset.protocol)
    setMultimodalModelType(selected.preset.modelType)
    setMultimodalID(selected.preset.id)
    setMultimodalBaseUrl(selected.preset.baseUrl)
    setMultimodalModel(selected.preset.model)
    setMultimodalContextWindow(selected.preset.contextWindow?.toString() ?? "")
    setMultimodalMaxOutputTokens(selected.preset.maxOutputTokens?.toString() ?? "")
    markModelEdited("multimodalModel")
  }

  function selectMultimodalSource(nextSource: "preset" | "custom") {
    if (nextSource === "custom") {
      setMultimodalSource("custom")
      setMultimodalAdapterID("default")
      setMultimodalPresetID("default")
      setMultimodalProtocol("chat-completions")
      setMultimodalModelType("multimodal-generation")
      setMultimodalContextWindow("")
      setMultimodalMaxOutputTokens("")
      markModelEdited("multimodalModel")
      return
    }
    const first = OFFICIAL_MODEL_PRESETS.find((entry) => entry.preset.inputModalities.includes("image"))
    if (first) selectMultimodalPreset(first.profile.adapterID, first.preset.id)
  }


  /**
   * 校验模型配置表单，并返回字段级错误。
   * @returns 模型配置错误集合
   * @author lvdaxianer@yeah.net
   */
  function validateModelInputs(): ModelFieldErrors {
    const errors: ModelFieldErrors = {}
    const candidate = baseUrl().trim()
    try {
      const url = new URL(candidate)
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error()
      if (url.username || url.password || url.search || url.hash) throw new Error()
    } catch {
      errors.baseUrl = candidate ? "请输入有效的 HTTP 或 HTTPS 服务地址" : "请输入模型服务地址"
    }
    if (!model().trim()) errors.model = "请输入模型名称"
    if (modelSource() === "custom") {
      const context = Number(contextWindow().trim())
      const output = Number(maxOutputTokens().trim())
      if (!isPositiveIntegerText(contextWindow())) errors.contextWindow = "请输入正整数的总上下文 token 数"
      if (!isPositiveIntegerText(maxOutputTokens())) errors.maxOutputTokens = "请输入正整数的最大输出 token 数"
      if (isPositiveIntegerText(contextWindow()) && isPositiveIntegerText(maxOutputTokens()) && output > context) {
        errors.maxOutputTokens = "最大输出 token 数不得超过总上下文 token 数"
      }
    }
    if (credential().trim() && credentialRef().trim()) errors.credential = "凭据引用和凭据值只能填写一个"
    return errors
  }

  function validateMultimodalInputs(): ModelFieldErrors {
    const errors: ModelFieldErrors = {}
    if (!multimodalID().trim()) errors.multimodalID = "请输入图片解析模型 ID"
    const candidate = multimodalBaseUrl().trim()
    try {
      const url = new URL(candidate)
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error()
      if (url.username || url.password || url.search || url.hash) throw new Error()
    } catch {
      errors.multimodalBaseUrl = candidate ? "请输入有效的 HTTP 或 HTTPS 图片解析服务地址" : "请输入图片解析服务地址"
    }
    if (!multimodalModel().trim()) errors.multimodalModel = "请输入图片解析模型名称"
    if (multimodalSource() === "custom") {
      const context = Number(multimodalContextWindow().trim())
      const output = Number(multimodalMaxOutputTokens().trim())
      if (!isPositiveIntegerText(multimodalContextWindow())) errors.multimodalContextWindow = "请输入正整数的总上下文 token 数"
      if (!isPositiveIntegerText(multimodalMaxOutputTokens())) errors.multimodalMaxOutputTokens = "请输入正整数的最大输出 token 数"
      if (isPositiveIntegerText(multimodalContextWindow()) && isPositiveIntegerText(multimodalMaxOutputTokens()) && output > context) {
        errors.multimodalMaxOutputTokens = "最大输出 token 数不得超过总上下文 token 数"
      }
    }
    if (multimodalCredential().trim() && multimodalCredentialRef().trim()) {
      errors.multimodalCredential = "凭据引用和凭据值只能填写一个"
    }
    return errors
  }

  /**
   * 校验工作目录的本地格式。
   * @param value - 用户输入的工作目录
   * @returns 可直接展示的错误消息，空字符串表示通过
   * @author lvdaxianer@yeah.net
   */
  function validateDirectoryInput(value: string): string {
    const candidate = value.trim()
    if (!candidate) return "请输入工作目录"
    if (!candidate.startsWith("/")) return "请输入服务器上的绝对路径，例如 /workspace/project"
    return ""
  }

  /**
   * 清理用户正在修正的模型字段错误。
   * @param field - 待清理的字段
   * @author lvdaxianer@yeah.net
   */
  function clearModelError(field: ModelField) {
    if (!modelErrors()[field]) return
    const next = { ...modelErrors() }
    delete next[field]
    setModelErrors(next)
  }

  /**
   * 标记模型配置已被编辑，避免继续显示旧的成功状态。
   * @param field - 正在编辑的模型字段
   * @author lvdaxianer@yeah.net
   */
  function markModelEdited(field: ModelField) {
    setModelConfigured(false)
    setModelSaveState("idle")
    setModelSaveMessage("")
    setProbeResult(undefined)
    clearModelError(field)
  }

  /**
   * 将焦点移动到首个需要修正的输入框。
   * @param id - 输入框 DOM id
   * @author lvdaxianer@yeah.net
   */
  function focusField(id: string) {
    queueMicrotask(() => document.getElementById(id)?.focus())
  }

  /**
   * 将 Core 返回的模型配置错误映射到对应字段。
   * @param message - Core 返回的安全错误消息
   * @author lvdaxianer@yeah.net
   */
  function applyModelError(message: string) {
    const next: ModelFieldErrors = {}
    if (message.includes("Base URL") || message.includes("服务地址")) next.baseUrl = message
    else if (message.includes("模型名称")) next.model = message
    else if (message.includes("上下文")) next.contextWindow = message
    else if (message.includes("最大输出")) next.maxOutputTokens = message
    else if (message.includes("credential") || message.includes("凭据")) next.credential = message
    setModelErrors(next)
  }

  /**
   * 校验模型配置并在失败时聚焦首个错误字段。
   * @returns 配置是否可以提交
   * @author lvdaxianer@yeah.net
   */
  function canSubmitModel(): boolean {
    const errors = validateModelInputs()
    setModelErrors(errors)
    if (Object.keys(errors).length > 0) {
      setModelSaveState("error")
      setModelSaveMessage("请先修正标记的配置项")
      setNotice("模型配置未提交，请先修正输入")
      focusField(errors.baseUrl ? "model-base-url" : errors.model ? "model-name" : errors.contextWindow ? "model-context-window" : errors.maxOutputTokens ? "model-max-output-tokens" : "model-credential")
      return false
    }
    return true
  }

  /**
   * 保存当前模型配置到 Nexum Core。
   * @author lvdaxianer@yeah.net
   */
  async function saveModel() {
    if (modelSaveBusy() || !canSubmitModel()) return
    setModelSaveBusy(true)
    setModelSaveState("pending")
    setModelSaveMessage("正在保存模型配置…")
    try {
      await persistModelConfiguration()
    } catch (error) {
      handleModelSaveFailure(error)
    } finally {
      setModelSaveBusy(false)
    }
  }

  /**
   * 调用 Core 保存模型配置并更新成功状态。
   * @author lvdaxianer@yeah.net
   */
  async function persistModelConfiguration() {
    const metadata = modelMetadata(
      modelType(),
      modelSource() === "preset" ? findOfficialPreset(adapterID(), presetID())?.preset : undefined,
    )
    const id = taskModelDefinitionID(metadata)
    const saved = await client.experimental.nexum.models.upsert({
      id,
      adapterID: modelSource() === "preset" ? adapterID() : "default",
      presetID: modelSource() === "preset" ? presetID() : "default",
      kind: "llm",
      protocol: protocol(),
      modelType: modelType(),
      ...metadata,
      baseUrl: baseUrl().trim(),
      model: model().trim(),
      ...(contextWindow().trim() ? { contextWindow: Number(contextWindow()) } : {}),
      ...(maxOutputTokens().trim() ? { maxOutputTokens: Number(maxOutputTokens()) } : {}),
      credential: credential().trim() || undefined,
      credentialRef: credentialRef().trim() || undefined,
    })
    await client.experimental.nexum.models.setDefault({ id: saved.data.id })
    setCredential("")
    setModelConfigured(true)
    setSavedModel(saved.data.model)
    setModelDefinitions((current) => [...current.filter((definition) => definition.id !== saved.data.id), saved.data])
    setProbeResult(undefined)
    setModelSaveState("success")
    setModelSaveMessage("模型已保存并设为当前任务模型，可以继续探测能力")
    setNotice(`模型 ${saved.data.model} 已就绪：${saved.data.baseUrl}`)
  }

  /**
   * 为任务模型配置选择稳定注册 ID；配置变化时创建新条目，避免改写旧快照。
   *
   * @param metadata - 当前任务模型的能力元数据
   * @returns 可用于模型注册表的模型 ID
   * @author lvdaxianer@yeah.net
   */
  function taskModelDefinitionID(metadata: ReturnType<typeof modelMetadata>): string {
    const adapter = modelSource() === "preset" ? adapterID() : "default"
    const preset = modelSource() === "preset" ? presetID() : "default"
    const contextWindowValue = contextWindow().trim() ? Number(contextWindow()) : undefined
    const maxOutputTokensValue = maxOutputTokens().trim() ? Number(maxOutputTokens()) : undefined
    const existing = modelDefinitions().find((definition) =>
      definition.kind === "llm"
      && definition.adapterID === adapter
      && definition.presetID === preset
      && definition.protocol === protocol()
      && definition.modelType === modelType()
      && definition.inputModalities.join(",") === metadata.inputModalities.join(",")
      && definition.outputModalities.join(",") === metadata.outputModalities.join(",")
      && definition.capabilities.join(",") === metadata.capabilities.join(",")
      && definition.baseUrl === baseUrl().trim()
      && definition.model === model().trim()
      && definition.contextWindow === contextWindowValue
      && definition.maxOutputTokens === maxOutputTokensValue,
    )
    if (existing) return existing.id

    const baseID = `${adapter}-${preset}-${model().trim()}`
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
    const candidate = baseID || "llm-model"
    if (!modelDefinitions().some((definition) => definition.id === candidate)) return candidate
    return `${candidate}-${crypto.randomUUID().slice(0, 8)}`
  }

  async function saveMultimodalModel() {
    if (multimodalSaveBusy()) return
    const errors = validateMultimodalInputs()
    setModelErrors(errors)
    if (Object.keys(errors).length > 0) {
      setMultimodalSaveState("error")
      setMultimodalSaveMessage("请先修正图片解析模型配置")
      setNotice("图片解析模型配置未提交，请先修正输入")
      focusField(
        errors.multimodalID
          ? "multimodal-id"
          : errors.multimodalBaseUrl
            ? "multimodal-base-url"
            : errors.multimodalModel
              ? "multimodal-model-name"
              : errors.multimodalContextWindow
                ? "multimodal-context-window"
                : errors.multimodalMaxOutputTokens
                  ? "multimodal-max-output-tokens"
                  : "multimodal-credential",
      )
      return
    }
    setMultimodalSaveBusy(true)
    setMultimodalSaveState("pending")
    setMultimodalSaveMessage("正在保存图片解析模型…")
    try {
      const metadata = modelMetadata(
        multimodalModelType(),
        multimodalSource() === "preset" ? findOfficialPreset(multimodalAdapterID(), multimodalPresetID())?.preset : undefined,
      )
      const saved = await client.experimental.nexum.models.upsert({
        id: multimodalID().trim(),
        adapterID: multimodalSource() === "preset" ? multimodalAdapterID() : "default",
        presetID: multimodalSource() === "preset" ? multimodalPresetID() : "default",
        kind: "multimodal",
        protocol: multimodalProtocol(),
        modelType: multimodalModelType(),
        ...metadata,
        baseUrl: multimodalBaseUrl().trim(),
        model: multimodalModel().trim(),
        ...(multimodalContextWindow().trim() ? { contextWindow: Number(multimodalContextWindow()) } : {}),
        ...(multimodalMaxOutputTokens().trim() ? { maxOutputTokens: Number(multimodalMaxOutputTokens()) } : {}),
        ...(multimodalCredential().trim() ? { credential: multimodalCredential().trim() } : {}),
        ...(multimodalCredentialRef().trim() ? { credentialRef: multimodalCredentialRef().trim() } : {}),
      })
      setMultimodalCredential("")
      setMultimodalSaveState("success")
      setMultimodalSaveMessage("图片解析模型已保存")
      setNotice(`图片解析模型 ${saved.data.model} 已就绪`)
      await loadModelDefinitions()
    } catch (error) {
      const message = messageFrom(error, "图片解析模型保存失败，请检查配置")
      setMultimodalSaveState("error")
      setMultimodalSaveMessage(message)
      setNotice(message)
    } finally {
      setMultimodalSaveBusy(false)
    }
  }

  /**
   * 展示模型配置保存失败，并保留用户输入用于重试。
   * @param error - 保存失败原因
   * @author lvdaxianer@yeah.net
   */
  function handleModelSaveFailure(error: unknown) {
    const message = messageFrom(error, "模型配置未通过，请检查地址和凭据")
    applyModelError(message)
    setModelSaveState("error")
    setModelSaveMessage(message)
    setNotice(message)
  }

  async function probeModel() {
    if (probeBusy()) return
    const errors = validateModelInputs()
    setModelErrors(errors)
    if (Object.keys(errors).length > 0) {
      setNotice("模型能力探测未开始，请先修正输入")
      focusField(errors.baseUrl ? "model-base-url" : errors.model ? "model-name" : "model-credential")
      return
    }
    setProbeBusy(true)
    try {
      const result = await client.experimental.nexum.model.probe({ mode: "both" })
      setProbeResult(result.data)
      setNotice("模型能力探测完成")
    } catch (error) {
      setProbeResult(undefined)
      setNotice(messageFrom(error, "模型能力探测失败，请稍后重试"))
    } finally {
      setProbeBusy(false)
    }
  }

  async function restoreSession() {
    const savedID = sessionStorage.getItem("nexum.sessionID")
    const available = (await client.experimental.nexum.session.list()).data
      setSessions([...available])
    const saved = savedID ? available.find((item) => item.id === savedID) : undefined
    const initial = saved ?? available[0]
    if (!initial) {
      if (savedID) sessionStorage.removeItem("nexum.sessionID")
      return
    }
    await selectSession(initial, false)
    setNotice(saved ? `已恢复 Session：${saved.name}` : `已选择最近的 Session：${initial.name}`)
  }

  async function refreshRuntime() {
    if (refreshBusy()) return
    setRefreshBusy(true)
    try {
      const available = (await client.experimental.nexum.session.list()).data
      setSessions([...available])
      const current = available.find((item) => item.id === sessionID())
      if (current) {
        const snapshot = await client.experimental.nexum.session.state({ sessionID: current.id })
        setSessions((items) => mergeSessionSnapshot(items, snapshot.data.session))
        setOrchestrationStates(snapshot.data.orchestrations ?? [])
      }
      await loadSkills()
      setNotice("运行状态已刷新")
    } catch (error) {
      setNotice(messageFrom(error, "运行状态刷新失败，请稍后重试"))
    } finally {
      setRefreshBusy(false)
    }
  }

  /**
   * 读取当前受控 Skill root 的安全摘要。
   * @author lvdaxianer@yeah.net
   * @date 2026-11-20
   */
  async function loadSkills() {
    const loadSequence = ++skillLoadSequence
    setSkillLoading(true)
    setSkillError("")
    try {
      const nextSkills = [...(await client.experimental.nexum.skill.list()).data]
      if (loadSequence === skillLoadSequence) setSkills(nextSkills)
    } catch (error) {
      if (loadSequence === skillLoadSequence) {
        const message = messageFrom(error, "Skill 目录暂时不可用")
        setSkillError(message)
        setNotice(message)
      }
    } finally {
      if (loadSequence === skillLoadSequence) setSkillLoading(false)
    }
  }

  /**
   * 合并 Skill registry 事件触发的刷新，避免同一批事件重复发起请求。
   */
  function scheduleSkillReload() {
    if (skillReloadQueued) return
    skillReloadQueued = true
    queueMicrotask(() => {
      skillReloadQueued = false
      void loadSkills()
    })
  }

  async function loadMcpServers() {
    if (mcpLoading()) return
    setMcpLoading(true)
    try {
      const result = await client.experimental.nexum.mcp.list()
      const nextSnapshot = applyMcpRuntimeList({ servers: mcpServers(), available: !mcpRuntimeUnavailable() }, result.data)
      setMcpServers(nextSnapshot.servers)
      void loadMcpToolCounts(nextSnapshot.servers)
      setMcpError("")
      setMcpRuntimeUnavailable(!nextSnapshot.available)
    } catch (error) {
      const nextSnapshot = markMcpRuntimeUnavailable({ servers: mcpServers(), available: !mcpRuntimeUnavailable() })
      setMcpServers(nextSnapshot.servers)
      setMcpError(messageFrom(error, "MCP 状态暂时不可用"))
      setMcpRuntimeUnavailable(!nextSnapshot.available)
    } finally {
      setMcpLoading(false)
    }
  }

  async function loadMcpToolCounts(servers: readonly NexumMcpServer[]) {
    const candidates = servers.filter((server) => server.status === "connected" && mcpToolCounts()[mcpServerActionKey(server)] === undefined)
    if (candidates.length === 0) return
    const counts = await Promise.all(candidates.map(async (server) => {
      try {
        const result = await client.experimental.nexum.mcp.tools({ id: server.id, ...(server.scope ? { scope: server.scope } : {}) })
        return [mcpServerActionKey(server), result.data.length] as const
      } catch {
        return undefined
      }
    }))
    setMcpToolCounts((current) => Object.fromEntries([
      ...Object.entries(current),
      ...counts.filter((entry): entry is readonly [string, number] => entry !== undefined),
    ]))
  }

  async function refreshMcpServers() {
    await loadMcpServers()
    if (mcpPollingActive && mcpServers().some((server) => server.status === "pending" || server.status === "retrying")) {
      scheduleMcpRefresh()
    }
  }

  function scheduleMcpRefresh() {
    if (!mcpPollingActive || document.visibilityState === "hidden") return
    if (mcpRefreshTimer) clearTimeout(mcpRefreshTimer)
    mcpRefreshTimer = setTimeout(() => void refreshMcpServers(), 1000)
  }

  async function retryMcp(server: NexumMcpServer) {
    const actionID = mcpServerActionKey(server)
    if (mcpActionID()) return
    setMcpActionID(actionID)
    try {
      const result = await client.experimental.nexum.mcp.connect({ id: server.id, ...(server.scope ? { scope: server.scope } : {}) })
      setMcpServers((current) => mergeMcpServers(current, [result.data]))
      void loadMcpToolCounts([result.data])
      setMcpError("")
      setNotice(`MCP ${server.id} 已重新发起连接`)
      if (result.data.status === "pending" || result.data.status === "retrying") scheduleMcpRefresh()
    } catch (error) {
      const message = messageFrom(error, "MCP 重试失败，请稍后再试")
      setMcpError(message)
      setNotice(message)
    } finally {
      setMcpActionID("")
    }
  }

  async function authorizeMcp(server: NexumMcpServer) {
    const actionID = mcpServerActionKey(server)
    if (mcpActionID()) return
    setMcpActionID(actionID)
    try {
      const attempt = await client.experimental.nexum.mcp.authorize({ id: server.id, ...(server.scope ? { scope: server.scope } : {}) })
      if (attempt.data.authorizationUrl) window.open(attempt.data.authorizationUrl, "_blank", "noopener,noreferrer")
      setNotice(`MCP ${server.id} 等待 OAuth 授权`)
      await loadMcpServers()
    } catch (error) {
      const message = messageFrom(error, "MCP 授权失败，请稍后再试")
      setMcpError(message)
      setNotice(message)
    } finally {
      setMcpActionID("")
    }
  }

  async function setMcpDisabled(server: NexumMcpServer, disabled: boolean) {
    const actionID = mcpServerActionKey(server)
    if (mcpActionID()) return
    setMcpActionID(actionID)
    try {
      const result = await client.experimental.nexum.mcp.update({ id: server.id, disabled, ...(server.scope ? { scope: server.scope } : {}) })
      setMcpServers((current) => mergeMcpServers(current, [result.data]))
      if (!disabled) void loadMcpToolCounts([result.data])
      setMcpError("")
      setNotice(`MCP ${server.id} 已${disabled ? "禁用" : "启用"}`)
      if (!disabled && (result.data.status === "pending" || result.data.status === "retrying")) scheduleMcpRefresh()
    } catch (error) {
      const message = messageFrom(error, `MCP ${disabled ? "禁用" : "启用"}失败，请稍后再试`)
      setMcpError(message)
      setNotice(message)
    } finally {
      setMcpActionID("")
    }
  }

  function toggleMcpDisabled(server: NexumMcpServer) {
    if (mcpActionID()) return
    const disabled = server.status !== "disabled"
    if (disabled && server.scope?.kind !== "session") {
      setMcpDisableConfirmID(mcpServerActionKey(server))
      setMcpDisableConfirmOpen(true)
      return
    }
    void setMcpDisabled(server, disabled)
  }

  async function confirmMcpGlobalDisable() {
    const server = mcpDisableTarget()
    if (!server) {
      setMcpDisableConfirmOpen(false)
      return
    }
    await setMcpDisabled(server, true)
    if (!mcpActionID()) setMcpDisableConfirmOpen(false)
  }

  async function loadRolePrompt() {
    try {
      const current = await client.experimental.nexum.rolePrompt.get()
      setRolePrompt(current.data)
      if (!rolePromptDirty()) setRolePromptDraft(current.data.prompt)
    } catch (error) {
      setRolePromptMessage(messageFrom(error, "默认角色提示词暂时不可用"))
      setRolePromptState("error")
    }
  }

  async function registerSkill() {
    if (skillBusy() || !skillName().trim() || !skillAddress().trim()) {
      if (!skillName().trim() || !skillAddress().trim()) {
        setSkillRegisterState("error")
        setSkillRegisterMessage("请输入 Skill name 和目录地址")
      }
      return
    }
    setSkillBusy(true)
    setSkillRegisterState("pending")
    setSkillRegisterMessage("正在注册 Skill…")
    try {
      const registered = await client.experimental.nexum.skill.register({ name: skillName().trim(), path: skillAddress().trim() })
      setSkills((current) => {
        const withoutSameID = current.filter((skill) => skill.id !== registered.data.id)
        return [...withoutSameID, registered.data]
      })
      setSkillName("")
      setSkillAddress("")
      setSkillError("")
      setSkillRegisterState("success")
      setSkillRegisterMessage(`已注册 ${registered.data.id}，状态：${registered.data.status}`)
      setNotice(`Skill ${registered.data.id} 已注册`)
    } catch (error) {
      const message = messageFrom(error, "Skill 注册失败，请检查目录地址")
      setSkillRegisterState("error")
      setSkillRegisterMessage(message)
      setNotice(message)
    } finally {
      setSkillBusy(false)
    }
  }

  /**
   * 重新扫描 Skill root 并清理旧校验状态。
   * @author lvdaxianer@yeah.net
   * @date 2026-11-20
   */
  async function refreshSkills() {
    if (skillBusy()) return
    setSkillBusy(true)
    try {
      setSkills([...(await client.experimental.nexum.skill.refresh()).data])
      setSkillValidation({})
      setSkillError("")
      setNotice("Skill 目录已刷新")
    } catch (error) {
      const message = messageFrom(error, "Skill 刷新失败，请稍后重试")
      setSkillError(message)
      setNotice(message)
    } finally {
      setSkillBusy(false)
    }
  }

  async function showSkillDetail(skillID: string) {
    if (skillDetailID() === skillID) {
      setSkillDetailID("")
      setSkillDetail(undefined)
      setSkillDetailError("")
      return
    }
    setSkillDetailID(skillID)
    setSkillDetail(undefined)
    setSkillDetailError("")
    setSkillDetailBusy(true)
    try {
      setSkillDetail((await client.experimental.nexum.skill.detail({ name: skillID })).data)
    } catch (error) {
      setSkillDetailError(messageFrom(error, "Skill 详情暂时不可用"))
    } finally {
      setSkillDetailBusy(false)
    }
  }

  /**
   * 请求 Core 校验单个 Skill，并把结果绑定到对应卡片。
   * @param skillID - 目标 Skill ID
   * @author lvdaxianer@yeah.net
   * @date 2026-11-20
   */
  async function validateSkill(skillID: string) {
    if (skillBusy()) return
    setSkillBusy(true)
    try {
      const result = await client.experimental.nexum.skill.validate({ name: skillID })
      const skill = result.data.data.find((item) => item.id === skillID)
      if (skill) setSkills((current) => current.map((item) => (item.id === skillID ? skill : item)))
      setSkillValidation({
        ...skillValidation(),
        [skillID]: skill?.status === "ready" ? "validated / ready" : "needs attention",
      })
    } catch (error) {
      setSkillValidation({ ...skillValidation(), [skillID]: messageFrom(error, "validation failed") })
    } finally {
      setSkillBusy(false)
    }
  }

  function requestUnregisterSkill(skillID: string) {
    if (skillBusy() || skillUnregisterBusy()) return
    setSkillUnregisterID(skillID)
    setSkillUnregisterConfirmOpen(true)
  }

  /**
   * 打开内置 Skill 源目录删除确认框。
   *
   * @param skillID - Skill ID
   * @author lvdaxianer@yeah.net
   * @date 2026-11-28
   */
  function requestRemoveSkill(skillID: string) {
    if (skillBusy() || skillUnregisterBusy() || skillRemoveBusy()) return
    setSkillRemoveID(skillID)
    setSkillRemoveConfirmOpen(true)
  }

  async function confirmUnregisterSkill() {
    const skillID = skillUnregisterID()
    if (!skillID || skillUnregisterBusy()) return
    setSkillUnregisterBusy(true)
    try {
      await client.experimental.nexum.skill.unregister({ name: skillID })
      setSkills((current) => current.filter((skill) => skill.id !== skillID))
      setSkillValidation((current) => {
        const next = { ...current }
        delete next[skillID]
        return next
      })
      setSkillUnregisterConfirmOpen(false)
      setNotice(`Skill ${skillID} 已取消注册，源目录未删除`)
    } catch (error) {
      const message = messageFrom(error, "Skill 取消注册失败，请重试")
      setNotice(message)
    } finally {
      setSkillUnregisterBusy(false)
    }
  }

  /**
   * 执行内置 Skill 源目录删除并在成功后更新列表。
   *
   * @author lvdaxianer@yeah.net
   * @date 2026-11-28
   */
  async function confirmRemoveSkill() {
    const skillID = skillRemoveID()
    if (!skillID || skillRemoveBusy()) return
    setSkillRemoveBusy(true)
    try {
      await client.experimental.nexum.skill.remove({ name: skillID })
      setSkills((current) => current.filter((skill) => skill.id !== skillID))
      setSkillValidation((current) => {
        const next = { ...current }
        delete next[skillID]
        return next
      })
      setSkillRemoveConfirmOpen(false)
      setNotice(`内置 Skill ${skillID} 已删除，源目录已移除`)
    } catch (error) {
      setNotice(messageFrom(error, "内置 Skill 删除失败，请重试"))
    } finally {
      setSkillRemoveBusy(false)
    }
  }

  async function saveRolePrompt() {
    if (rolePromptBusy()) return
    if (!rolePromptDraft().trim()) {
      setRolePromptState("error")
      setRolePromptMessage("默认角色提示词不能为空")
      return
    }
    setRolePromptBusy(true)
    setRolePromptState("pending")
    setRolePromptMessage("正在保存默认角色提示词…")
    try {
      const saved = await client.experimental.nexum.rolePrompt.update({ prompt: rolePromptDraft() })
      setRolePrompt(saved.data)
      setRolePromptDraft(saved.data.prompt)
      setRolePromptDirty(false)
      setRolePromptState("success")
      setRolePromptMessage("默认角色提示词已保存；下一次模型调用会使用最新内容")
      setNotice("默认角色提示词已保存")
    } catch (error) {
      const message = messageFrom(error, "默认角色提示词保存失败，请重试")
      setRolePromptState("error")
      setRolePromptMessage(message)
      setNotice(message)
    } finally {
      setRolePromptBusy(false)
    }
  }

  async function resetRolePrompt() {
    if (rolePromptBusy()) return
    setRolePromptBusy(true)
    setRolePromptState("pending")
    setRolePromptMessage("正在恢复内置默认…")
    try {
      const reset = await client.experimental.nexum.rolePrompt.reset()
      setRolePrompt(reset.data)
      setRolePromptDraft(reset.data.prompt)
      setRolePromptDirty(false)
      setRolePromptState("success")
      setRolePromptMessage("已恢复内置默认角色提示词")
      setNotice("默认角色提示词已恢复")
    } catch (error) {
      const message = messageFrom(error, "默认角色提示词恢复失败，请重试")
      setRolePromptState("error")
      setRolePromptMessage(message)
      setNotice(message)
    } finally {
      setRolePromptBusy(false)
    }
  }

  createEffect(() => {
    const col = chatCol()
    localStorage.setItem("nexum.chatCol", col)
    document.documentElement.style.setProperty("--chat-col-px", col || "100vw")
  })

  /** 聊天区测试宽度预设：点击中缝按钮在 390/520/720/全宽 间循环，便于验证自适应。 */
  const chatWidthPresets = ["390px", "520px", "720px", ""] as const
  const chatWidthLabel = (value: string) => (value ? `${Number.parseInt(value, 10)}` : "全宽")
  function cycleChatWidth() {
    const index = (chatWidthPresets as readonly string[]).indexOf(chatCol())
    setChatCol(chatWidthPresets[(index + 1) % chatWidthPresets.length] ?? "")
  }

  /**
   * 中缝拖拽把手：把聊天列宽度设为指针到侧栏右缘的距离（最小 360px），
   * 双击把手恢复默认全宽。
   */
  function startChatColDrag(event: PointerEvent & { currentTarget: HTMLDivElement }) {
    const shell = event.currentTarget.closest(".app-shell")
    const sidebar = shell?.querySelector(".app-sidebar")
    if (!shell || !sidebar) return
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.classList.add("is-dragging")
    const onMove = (move: PointerEvent) => {
      const sideRight = sidebar.getBoundingClientRect().right
      const shellRight = shell.getBoundingClientRect().right
      const min = 360
      const width = Math.min(Math.max(move.clientX - sideRight, min), Math.max(min, shellRight - sideRight - 48))
      setChatCol(`${Math.round(width)}px`)
    }
    const onUp = () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      event.currentTarget.classList.remove("is-dragging")
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
  }

  async function selectSession(session: SessionSummary, announce = true) {
    const sequence = ++sessionSelectSequence
    const snapshot = await client.experimental.nexum.session.state({ sessionID: session.id })
    if (sequence !== sessionSelectSequence) return
    setDeleteState("idle")
    setDeleteMessage("")
    setSessions((current) => mergeSessionSnapshot(current, snapshot.data.session))
    setOrchestrationStates(snapshot.data.orchestrations ?? [])
    setSessionID(session.id)
    setDirectory(snapshot.data.session.directory)
    sessionStorage.setItem("nexum.sessionID", session.id)
    if (announce) setNotice(`已选择 Session：${snapshot.data.session.name}`)
  }

  async function forkSession(sourceSessionID: string) {
    if (forkingSessionID() === sourceSessionID) return
    setForkingSessionID(sourceSessionID)
    try {
      const forked = await client.experimental.nexum.session.fork({ sessionID: sourceSessionID })
      ++sessionSelectSequence
      setSessions((current) => [...current, forked.data])
      setSessionID(forked.data.id)
      setDirectory(forked.data.directory)
      setDeleteState("idle")
      setDeleteMessage("")
      sessionStorage.setItem("nexum.sessionID", forked.data.id)
      setNotice(`Session「${forked.data.name}」已 Fork`)
    } catch (error) {
      setNotice(messageFrom(error, "Session Fork 失败，请重试"))
    } finally {
      setForkingSessionID("")
    }
  }

  function currentSession(): SessionSummary | undefined {
    return sessions().find((session) => session.id === sessionID())
  }

  async function refreshOrchestrationState(id: string) {
    const snapshot = await client.experimental.nexum.session.state({ sessionID: id }).catch(() => undefined)
    if (id === sessionID()) setOrchestrationStates(snapshot?.data.orchestrations ?? [])
  }

  function orchestrationLabel(state: NexumOrchestrationState): string {
    const status = state.state === "waiting_children" ? "等待子任务" : state.state === "recovering" ? "恢复中" : state.state === "cancelling" ? "取消中" : state.state === "blocked" ? "阻塞" : state.state
    return `${status} · ${state.verifiedTasks}/${state.totalTasks} · 子任务 ${state.activeChildren} 运行中`
  }

  function currentAgentMode(): NexumAgentMode {
    return currentSession()?.mode ?? "build"
  }

  /**
   * 将 Agent 模式转换为页面可扫描的标签。
   *
   * @param mode - 当前 Agent 模式
   * @returns 页面展示标签
   * @author lvdaxianer@yeah.net
   * @date 2026-11-27
   */
  function agentModeLabel(mode: NexumAgentMode): string {
    return mode === "plan" ? "PLAN" : "BUILD"
  }

  /**
   * 组合 ChatSurface 标题和当前 Agent 模式。
   *
   * @returns 当前 Session 标题；没有选中 Session 时返回空字符串
   * @author lvdaxianer@yeah.net
   * @date 2026-11-27
   */
  function currentSessionTitle(): string {
    const current = currentSession()
    return current ? `${current.name} · ${agentModeLabel(current.mode)}` : ""
  }

  async function setAgentMode(mode: NexumAgentMode) {
    const current = currentSession()
    if (!current || agentModeBusy() || current.status === "running" || currentAgentMode() === mode) return
    setAgentModeBusy(true)
    try {
      const updated = await client.experimental.nexum.session.setMode({ sessionID: current.id, mode })
      setSessions((items) => mergeSessionSnapshot(items, updated.data))
      setNotice(`Agent 模式已切换为 ${mode === "plan" ? "Plan" : "Build"}`)
    } catch (error) {
      setNotice(messageFrom(error, "Agent 模式切换失败，请稍后重试"))
    } finally {
      setAgentModeBusy(false)
    }
  }

  /**
   * 校验工作目录并在失败时保留输入。
   * @returns 目录是否可以提交
   * @author lvdaxianer@yeah.net
   */
  function canCreateSession(): boolean {
    const error = validateDirectoryInput(directory())
    setDirectoryError(error)
    if (error) {
      setNotice("Session 未创建，请先修正工作目录")
      focusField("session-directory")
      return false
    }
    setSessionNameError("")
    return true
  }

  /**
   * 校验目录并请求 Core 创建 Session。
   * @author lvdaxianer@yeah.net
   */
  async function createSession() {
    if (sessionBusy() || !canCreateSession()) return
    setSessionBusy(true)
    setSessionCreateState("pending")
    setSessionCreateMessage("正在检查目录并创建 Session…")
    try {
      const created = await client.experimental.nexum.session.create({
        directory: directory().trim(),
        mode: sessionCreateMode(),
        ...(sessionCreateName().trim() ? { name: sessionCreateName().trim() } : {}),
      })
      applyCreatedSession(created.data)
    } catch (error) {
      handleSessionCreateFailure(error)
    } finally {
      setSessionBusy(false)
    }
  }

  /**
   * 将新建 Session 的数据同步到页面状态。
   * @param created - Core 返回的 Session 摘要
   * @author lvdaxianer@yeah.net
   */
  function applyCreatedSession(created: SessionSummary) {
    ++sessionSelectSequence
    setOrchestrationStates([])
    setSessionID(created.id)
    setDirectory(created.directory)
    sessionStorage.setItem("nexum.sessionID", created.id)
    setSessions((current) => [...current.filter((item) => item.id !== created.id), created])
    setSessionDrawerOpen(false)
    setSessionNameError("")
    setSessionCreateState("success")
    setSessionCreateMessage("目录已校验，Session 创建成功")
    setNotice(`Session「${created.name}」已创建，等待 Prompt`)
  }

  /**
   * 展示 Session 创建失败，并保留目录用于重试。
   * @param error - 创建失败原因
   * @author lvdaxianer@yeah.net
   */
  function handleSessionCreateFailure(error: unknown) {
    const message = messageFrom(error, "Session 创建失败，请检查工作目录")
    if (message.includes("名称")) setSessionNameError(message)
    else setDirectoryError(message)
    setSessionCreateState("error")
    setSessionCreateMessage(message)
    setNotice(message)
  }

  function openRenameSession() {
    const current = sessions().find((session) => session.id === sessionID())
    if (!current) return
    setSessionEditName(current.name)
    setSessionEditDrawerOpen(true)
  }

  function openCreateSession() {
    setSessionCreateName("")
    setSessionCreateMode("build")
    setDirectory("")
    setDirectoryError("")
    setSessionNameError("")
    setSessionCreateState("idle")
    setSessionCreateMessage("")
    setSessionDrawerOpen(true)
  }

  async function renameSession() {
    const name = sessionEditName().trim()
    if (renameBusy() || !sessionID() || !name) {
      setSessionNameError("请输入 Session 名称")
      return
    }
    setRenameBusy(true)
    try {
      const updated = await client.experimental.nexum.session.update({ sessionID: sessionID(), name })
      setSessions((current) => current.map((session) => (session.id === updated.data.id ? updated.data : session)))
      setSessionEditDrawerOpen(false)
      setSessionNameError("")
      setNotice(`Session 已重命名为「${updated.data.name}」`)
    } catch (error) {
      setSessionNameError(messageFrom(error, "Session 名称更新失败，请重试"))
    } finally {
      setRenameBusy(false)
    }
  }

  function requestDeleteSession() {
    if (!sessionID() || deleteBusy()) return
    setDeleteState("idle")
    setDeleteMessage("")
    setDeleteConfirmOpen(true)
  }

  async function confirmDeleteSession() {
    const deletingID = sessionID()
    if (!deletingID || deleteBusy()) return
    setDeleteBusy(true)
    setDeleteState("pending")
    setDeleteMessage("正在删除 Session…")
    try {
      await client.experimental.nexum.session.delete({ sessionID: deletingID })
    } catch (error) {
      if (error instanceof NexumClientError && error.code === "NEXUM_SESSION_RUN_CONFLICT") {
        try {
          const targets = await loadActiveSessionDeletionTargets(deletingID)
          if (targets.parentActive || targets.children.length > 0) {
            setForceDeleteCount(targets.children.length + (targets.parentActive ? 1 : 0))
            setDeleteMessage("")
            setDeleteState("idle")
            setDeleteConfirmOpen(false)
            setDeleteBusy(false)
            setForceDeleteConfirmOpen(true)
            return
          }
        } catch (childError) {
          error = childError
        }
      }
      const message = messageFrom(error, "Session 删除失败，请重试")
      setDeleteState("error")
      setDeleteMessage(message)
      setNotice(message)
      setDeleteConfirmOpen(false)
      setDeleteBusy(false)
      return
    }

    await finishSessionDeletion(deletingID)
  }

  /**
   * 停止当前 Session 的活动子 Session，并在全部进入终态后重试删除。
   *
   * @author lvdaxianer@yeah.net
   * @date 2026-12-07
   */
  async function confirmForceDeleteSession() {
    const deletingID = sessionID()
    if (!deletingID || deleteBusy()) return
    setDeleteBusy(true)
    setDeleteState("pending")
    setDeleteMessage(`正在停止 ${forceDeleteCount()} 个父子 Session…`)
    try {
      const targets = await loadActiveSessionDeletionTargets(deletingID)
      const cancelResults = await Promise.allSettled(
        [
          ...(targets.parentActive ? [client.experimental.nexum.session.cancel({ sessionID: deletingID })] : []),
          ...targets.children.map((childSession) => client.experimental.nexum.subagent.cancel({
            parentSessionID: childSession.parentSessionID,
            childSessionID: childSession.childSessionID,
          })),
        ],
      )
      if (cancelResults.some((result) => result.status === "rejected")) {
        throw new Error("部分父子 Session 停止失败，请重试")
      }
      await waitForSessionTreeToStop(deletingID, targets)
      setDeleteMessage("父子 Session 已停止，正在删除全部记录…")
      await client.experimental.nexum.session.delete({ sessionID: deletingID })
    } catch (error) {
      const message = messageFrom(error, "停止父子 Session 或删除失败，请重试")
      setDeleteState("error")
      setDeleteMessage(message)
      setNotice(message)
      setForceDeleteConfirmOpen(false)
      setDeleteBusy(false)
      return
    }

    await finishSessionDeletion(deletingID)
  }

  /**
   * 递归读取当前 Session 树中仍处于运行态的子 Session，并保留直接父子关系。
   *
   * @param parentSessionID - 要检查的父 Session ID
   * @param visitedSessionIDs - 已读取过的 Session ID，避免异常环路重复请求
   * @returns 活动子 Session 的直接父子关系
   * @author lvdaxianer@yeah.net
   * @date 2026-12-07
   */
  async function loadActiveSessionDeletionTargets(parentSessionID: string): Promise<ActiveSessionDeletionTargets> {
    const [sessionState, children] = await Promise.all([
      client.experimental.nexum.session.state({ sessionID: parentSessionID }),
      loadActiveChildSessions(parentSessionID),
    ])
    return { parentActive: sessionState.data.session.status === "running", children }
  }

  async function loadActiveChildSessions(parentSessionID: string, visitedSessionIDs = new Set<string>()): Promise<readonly ActiveChildSession[]> {
    if (visitedSessionIDs.has(parentSessionID)) return []
    visitedSessionIDs.add(parentSessionID)
    const response = await client.experimental.nexum.subagent.list({ parentSessionID })
    const activeChildSessions = response.data.subagents
      .filter((subagent) => subagent.status === "starting" || subagent.status === "running")
      .map((subagent) => ({ parentSessionID: subagent.parentSessionID, childSessionID: subagent.childSessionID }))
    const nestedChildSessions = await Promise.all(
      response.data.subagents.map((subagent) => loadActiveChildSessions(subagent.childSessionID, visitedSessionIDs)),
    )
    return [...new Map([...activeChildSessions, ...nestedChildSessions.flat()].map((childSession) => [childSession.childSessionID, childSession])).values()]
  }

  /**
   * 在有限时间内等待目标子 Session 不再处于运行态。
   *
   * @param parentSessionID - 根父 Session ID
   * @param childSessionIDs - 需要等待的子 Session ID
   * @returns 所有目标子 Session 均已停止时完成
   * @author lvdaxianer@yeah.net
   * @date 2026-12-07
   */
  async function waitForSessionTreeToStop(parentSessionID: string, targets: ActiveSessionDeletionTargets): Promise<void> {
    const targetIDs = new Set(targets.children.map((childSession) => childSession.childSessionID))
    const deadline = Date.now() + CHILD_SESSION_STOP_TIMEOUT_MS
    while (true) {
      const sessionState = await client.experimental.nexum.session.state({ sessionID: parentSessionID })
      const activeChildSessions = await loadActiveChildSessions(parentSessionID)
      const parentStillActive = targets.parentActive && sessionState.data.session.status === "running"
      if (!parentStillActive && !activeChildSessions.some((childSession) => targetIDs.has(childSession.childSessionID))) return
      if (Date.now() >= deadline) throw new Error("等待父子 Session 停止超时，请重试")
      await new Promise((resolve) => setTimeout(resolve, CHILD_SESSION_POLL_INTERVAL_MS))
    }
  }

  /**
   * 删除成功后清理当前 Session 的本地选择状态，并切换到相邻 Session。
   *
   * @param deletingID - 已删除的 Session ID
   * @returns 状态清理完成时完成
   * @author lvdaxianer@yeah.net
   * @date 2026-12-07
   */
  async function finishSessionDeletion(deletingID: string) {
    const currentSessions = sessions()
    const deletingIndex = currentSessions.findIndex((session) => session.id === deletingID)
    const remaining = currentSessions.filter((session) => session.id !== deletingID)
    setSessions(remaining)
    setSessionEditDrawerOpen(false)
    setDeleteConfirmOpen(false)
    sessionStorage.removeItem("nexum.sessionID")

    const nextSession = remaining[deletingIndex] ?? remaining[deletingIndex - 1] ?? remaining[0]
    if (nextSession) {
      await selectSession(nextSession, false).catch(clearSelectedSession)
    } else {
      clearSelectedSession()
    }
    setNotice("Session 已删除")
    setForceDeleteConfirmOpen(false)
    setDeleteBusy(false)
  }

  function clearSelectedSession() {
    setSessionID("")
    setDirectory("")
    setDeleteState("idle")
    setDeleteMessage("")
    sessionStorage.removeItem("nexum.sessionID")
  }

  return (
      <main class="app-shell" style={{ "--chat-col": chatCol() || "1fr" }}>
      <aside class="app-sidebar">
        <div class="nav-rail">
          <span class="brand-mark" title="Nexum 内部演示工作台">H</span>
          <nav class="side-nav" aria-label="主导航">
            <RailTooltip label="工作台">
              <a class="nav-item rail-item is-active" href="#workspace" aria-label="工作台">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1v-9.5Z" />
                </svg>
                <span class="rail-label">工作台</span>
              </a>
            </RailTooltip>
            <RailTooltip label="Skills">
              <Drawer
                title="Skills"
                description="Skill 先注册、校验，再进入模型上下文。"
                open={skillsDrawerOpen()}
                onOpenChange={(open) => {
                  setSkillsDrawerOpen(open)
                  if (open) void loadSkills()
                }}
                triggerClass="nav-item rail-item"
                trigger={
                  <>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
                      <path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Z" />
                    </svg>
                    <span class="rail-label">Skills</span>
                    <Show when={skills().length > 0}>
                      <span class="rail-dot" aria-hidden="true" />
                    </Show>
                  </>
                }
          >
            <div class="drawer-toolbar">
              <p class="helper-text">在 Prompt 中输入 @ 可以引用 ready 状态的 Skill。</p>
              <button class="text-button" disabled={skillBusy()} onClick={refreshSkills}>
                {skillBusy() ? "刷新中…" : "刷新"}
              </button>
            </div>
            <Show when={skillLoading()}>
              <p class="loading-copy" role="status" aria-live="polite">
                正在加载 Skills…
              </p>
            </Show>
            <Show when={skillError()}>
              <p class="field-error" role="alert">
                {skillError()}
              </p>
            </Show>
            <div class="skill-register-form">
              <label class="form-field">
                <span>Skill name <span class="required-mark">必填</span></span>
                <input
                  aria-label="Skill name"
                  value={skillName()}
                  onInput={(event) => {
                    setSkillName(event.currentTarget.value)
                    setSkillRegisterState("idle")
                    setSkillRegisterMessage("")
                  }}
                  placeholder="code-review"
                />
              </label>
              <label class="form-field">
                <span>Skill 目录地址 <span class="required-mark">必填</span></span>
                <input
                  aria-label="Skill 目录地址"
                  value={skillAddress()}
                  onInput={(event) => {
                    setSkillAddress(event.currentTarget.value)
                    setSkillRegisterState("idle")
                    setSkillRegisterMessage("")
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void registerSkill()
                  }}
                  placeholder="/Users/…/skills/metric-view-lifecycle"
                />
                <span class="field-help">只填写本地 Skill 目录；注册不会复制、修改或删除源目录。</span>
              </label>
              <button class="button button-primary" disabled={skillBusy()} onClick={() => void registerSkill()}>
                {skillBusy() ? "处理中…" : "注册 Skill"}
              </button>
              <Show when={skillRegisterMessage()}>
                <p class={`form-feedback form-feedback-${skillRegisterState()}`} role="status" aria-live="polite">
                  {skillRegisterMessage()}
                </p>
              </Show>
            </div>
            <div class="skill-list" aria-live="polite">
              <Show when={!skillLoading() && !skillError() && skills().length > 0} fallback={<Show when={!skillLoading() && !skillError()}><p class="empty-copy">暂无已发现的项目 Skill</p></Show>}>
                <For each={skills()}>
                  {(skill) => (
                    <article class={`skill-row skill-row-${skill.status}`}>
                      <div class="skill-row-copy">
                        <div class="skill-row-title">
                          <strong>{skill.id}</strong>
                          <span class="skill-status">{skill.status}</span>
                          <span class="skill-source-kind">
                            {skill.sourceKind === "builtin" ? "内置" : skill.sourceKind === "registered" ? "外部" : "来源未知"}
                          </span>
                        </div>
                        <p>{skill.description || "暂无描述"}</p>
                        <small>
                          {skill.fileCount} 个文件 · {skill.digest.slice(0, 10)}
                        </small>
                      </div>
                      <button class="skill-detail" onClick={() => void showSkillDetail(skill.id)} disabled={skillDetailBusy() && skillDetailID() === skill.id}>
                        {skillDetailBusy() && skillDetailID() === skill.id ? "加载中…" : skillDetailID() === skill.id ? "收起详情" : "详情"}
                      </button>
                      <button class="skill-validate" onClick={() => validateSkill(skill.id)} disabled={skillBusy()}>
                        校验
                      </button>
                      <Show when={skillValidation()[skill.id]}>
                        <span class="skill-validation">{skillValidation()[skill.id]}</span>
                      </Show>
                      <Show
                        when={skill.sourceKind === "builtin"}
                        fallback={
                          <Show
                            when={skill.sourceKind === "registered"}
                            fallback={<span class="skill-source-kind">来源未知，暂不可操作</span>}
                          >
                            <button
                              class="skill-unregister"
                              disabled={skillBusy() || skillUnregisterBusy() || skillRemoveBusy()}
                              onClick={() => requestUnregisterSkill(skill.id)}
                            >
                              取消注册
                            </button>
                          </Show>
                        }
                      >
                        <button
                          class="skill-remove"
                          disabled={skillBusy() || skillUnregisterBusy() || skillRemoveBusy()}
                          onClick={() => requestRemoveSkill(skill.id)}
                        >
                          删除 Skill
                        </button>
                      </Show>
                      <Show when={skillDetailID() === skill.id}>
                        <div class="skill-detail-panel" aria-live="polite">
                          <Show when={skillDetailError()}>
                            <p class="field-error" role="alert">{skillDetailError()}</p>
                          </Show>
                          <Show when={skillDetail()}>
                            {(detail) => (
                              <>
                                <p>{detail().description || "暂无描述"}</p>
                                <small>{detail().files.length} 个文件：{detail().files.join(", ")}</small>
                                <Show when={detail().diagnostics.length > 0}>
                                  <ul>
                                    <For each={detail().diagnostics}>{(diagnostic) => <li>{diagnostic}</li>}</For>
                                  </ul>
                                </Show>
                              </>
                            )}
                          </Show>
                        </div>
                      </Show>
                    </article>
                  )}
                </For>
              </Show>
            </div>
              </Drawer>
            </RailTooltip>
            <RailTooltip label={rolePrompt()?.source === "custom" ? "角色提示词 · 已配置" : "角色提示词 · 内置默认"}>
              <Drawer
                title="默认角色提示词"
                description="只注入模型上下文，不改写模型的思考或输出。"
                open={rolePromptDrawerOpen()}
                onOpenChange={(open) => {
                  setRolePromptDrawerOpen(open)
                  if (open) void loadRolePrompt()
                }}
                triggerClass="nav-item rail-item"
                trigger={
                  <>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
                      <path d="M6 3h9l4 4v14H6V3Z" />
                      <path d="M9 12h7M9 16h5" stroke-linecap="round" />
                    </svg>
                    <span class="rail-label">角色提示词{rolePrompt()?.source === "custom" ? "（已配置）" : ""}</span>
                    <Show when={rolePrompt()?.source === "custom"}>
                      <span class="rail-dot" aria-hidden="true" />
                    </Show>
                  </>
                }
          >
            <label class="form-field">
              <span>提示词内容</span>
              <textarea
                aria-label="默认角色提示词"
                value={rolePromptDraft()}
                onInput={(event) => {
                  setRolePromptDraft(event.currentTarget.value)
                  setRolePromptDirty(true)
                  setRolePromptState("idle")
                  setRolePromptMessage("")
                }}
                placeholder="例如：思考和回答都使用中文。"
              />
              <span class="field-help">Nexum 会把这段原文作为 system context 传给模型；不会翻译、过滤或后处理模型响应。</span>
            </label>
            <div class="button-stack">
              <button class="button button-primary" disabled={rolePromptBusy()} onClick={() => void saveRolePrompt()}>
                {rolePromptBusy() ? "保存中…" : "保存角色提示词"}
              </button>
              <button class="button button-secondary" disabled={rolePromptBusy()} onClick={() => void resetRolePrompt()}>
                {rolePromptBusy() ? "处理中…" : "恢复内置默认"}
              </button>
            </div>
                <Show when={rolePromptMessage()}>
                  <p class={`form-feedback form-feedback-${rolePromptState()}`} role="status" aria-live="polite">
                    {rolePromptMessage()}
                  </p>
                </Show>
              </Drawer>
            </RailTooltip>
            <RailTooltip label="权限策略">
              <button type="button" class="nav-item rail-item" aria-label="权限策略" onClick={() => document.querySelector<HTMLButtonElement>(".nexum-chat-perm-chip")?.click()}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 3 5 6v5c0 4.6 3 8.4 7 10 4-1.6 7-5.4 7-10V6l-7-3Z" />
                  <path d="m9 12 2 2 4-4" stroke-linecap="round" />
                </svg>
                <span class="rail-label">权限策略</span>
              </button>
            </RailTooltip>
            <RailTooltip label={modelConfigured() ? "模型配置 · 已配置" : "模型配置 · 待配置"}>
              <Drawer
                title="模型服务"
                description="在左侧切换任务模型、图片解析与已注册模型；保存任务模型会保留已有注册项。"
                open={modelDrawerOpen()}
                onOpenChange={setModelDrawerOpen}
                triggerClass="nav-item rail-item"
                contentClass="model-service-drawer"
                trigger={
                  <>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
                      <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
                      <path d="M12 12 4 7.5M12 12l8-4.5M12 12v9" />
                    </svg>
                    <span class="rail-label">模型配置{modelConfigured() ? "（已配置）" : "（待配置）"}</span>
                    <Show when={!modelConfigured()}>
                      <span class="rail-dot is-warning" aria-hidden="true" />
                    </Show>
                  </>
                }
            >
              <Tabs value={modelServiceTab()} onChange={setModelServiceTab} orientation="vertical" class="model-drawer-layout">
                <Tabs.List class="model-tab-list" aria-label="模型服务分类">
                  <Tabs.Trigger value="task" class="model-tab-trigger">
                    <span>任务模型</span>
                    <span class={`tab-status-dot ${modelConfigured() ? "is-ready" : ""}`} aria-hidden="true" />
                  </Tabs.Trigger>
                  <Tabs.Trigger value="vision" class="model-tab-trigger">
                    <span>图片解析</span>
                    <span class="tab-meta-note">{visionModelDefinition() || multimodalSource() === "preset" ? "已配置" : "可选"}</span>
                  </Tabs.Trigger>
                  <Tabs.Trigger value="registry" class="model-tab-trigger">
                    <span>已注册模型</span>
                    <span class="tab-count-badge">{modelDefinitions().length}</span>
                  </Tabs.Trigger>
                </Tabs.List>

                <Tabs.Content value="task" class="model-tab-panel">
                  <section class="model-adapter-selector" aria-labelledby="task-model-adapter-title">
                    <div class="model-section-heading">
                      <div>
                        <span class="section-kicker">任务模型</span>
                        <h3 id="task-model-adapter-title">模型适配器</h3>
                      </div>
                      <span class="label-note">Provider → Adapter → Preset</span>
                    </div>
                    <div class="form-field">
                      <span id="task-source-label">模型来源</span>
                      <div class="source-segmented" role="radiogroup" aria-labelledby="task-source-label">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={modelSource() === "preset"}
                          aria-label="官方适配器 / 内置 preset"
                          classList={{ "is-active": modelSource() === "preset" }}
                          onClick={() => selectModelSource("preset")}
                        >
                          <strong>官方适配器</strong>
                          <small>内置 preset</small>
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={modelSource() === "custom"}
                          aria-label="自定义适配器 / 兼容端点"
                          classList={{ "is-active": modelSource() === "custom" }}
                          onClick={() => selectModelSource("custom")}
                        >
                          <strong>自定义适配器</strong>
                          <small>兼容端点</small>
                        </button>
                      </div>
                    </div>
              <Show when={modelSource() === "preset"}>
                <label class="form-field">
                  <span>Provider / Adapter</span>
                  <ModelSelect
                    ariaLabel="Provider 适配器"
                    value={adapterID()}
                    options={OFFICIAL_PROVIDER_PROFILES.map((profile) => ({ value: profile.adapterID, label: `${profile.displayName} · ${profile.adapterID}` }))}
                    onChange={(value) => {
                      const provider = OFFICIAL_PROVIDER_PROFILES.find((profile) => profile.adapterID === value)
                      const first = provider?.presets[0]
                      if (first) selectModelPreset(value, first.id)
                    }}
                  />
                </label>
                <label class="form-field">
                  <span>模型 Preset</span>
                  <ModelSelect
                    ariaLabel="模型 Preset"
                    value={presetID()}
                    options={(OFFICIAL_PROVIDER_PROFILES.find((profile) => profile.adapterID === adapterID())?.presets ?? []).map((preset) => ({ value: preset.id, label: `${preset.displayName} · ${preset.model}` }))}
                    onChange={(value) => selectModelPreset(adapterID(), value)}
                  />
                </label>
                <p class="field-help">地址、模型名称、协议和能力来自 preset；只需要填写凭据引用或运行时凭据。</p>
              </Show>
              <Show when={modelSource() === "custom"}>
                <label class="form-field">
                  <span>线协议</span>
                  <ModelSelect
                    ariaLabel="模型线协议"
                    value={protocol()}
                    options={[
                      { value: "chat-completions", label: "Chat Completions" },
                      { value: "messages", label: "Messages" },
                      { value: "responses", label: "Responses" },
                    ]}
                    onChange={setProtocol}
                  />
                </label>
                <label class="form-field">
                  <span>模型类型</span>
                  <ModelSelect
                    ariaLabel="模型类型"
                    value={modelType()}
                    options={[
                      { value: "text-generation", label: "文本生成" },
                      { value: "multimodal-generation", label: "多模态生成" },
                    ]}
                    onChange={(value) => setModelType(value as "text-generation" | "multimodal-generation")}
                  />
                </label>
              </Show>
            </section>
            <div class={`form-field ${modelErrors().baseUrl ? "field-invalid" : ""}`}>
              <span>
                服务地址 <span class="required-mark">必填</span>
              </span>
              <ModelTextField
                id="model-base-url"
                ariaLabel="服务地址"
                value={baseUrl()}
                readOnly={modelSource() === "preset"}
                invalid={Boolean(modelErrors().baseUrl)}
                error={modelErrors().baseUrl}
                onChange={(value) => {
                  setBaseUrl(value)
                  markModelEdited("baseUrl")
                }}
                placeholder="https://…/v1"
              />
            </div>
            <div class={`form-field ${modelErrors().model ? "field-invalid" : ""}`}>
              <span>
                模型名称 <span class="required-mark">必填</span>
              </span>
              <ModelTextField
                id="model-name"
                ariaLabel="模型名称"
                value={model()}
                readOnly={modelSource() === "preset"}
                invalid={Boolean(modelErrors().model)}
                error={modelErrors().model}
                onChange={(value) => {
                  setModel(value)
                  markModelEdited("model")
                }}
                placeholder="coding-model"
              />
            </div>
            <div class={`form-field ${modelErrors().contextWindow ? "field-invalid" : ""}`}>
              <span>总上下文长度 <span class="required-mark">{modelSource() === "custom" ? "必填" : "官方"}</span></span>
              <ModelTextField
                id="model-context-window"
                ariaLabel="总上下文长度"
                type="number"
                value={contextWindow()}
                readOnly={modelSource() === "preset"}
                invalid={Boolean(modelErrors().contextWindow)}
                error={modelErrors().contextWindow}
                onChange={(value) => {
                  setContextWindow(value)
                  markModelEdited("contextWindow")
                }}
                placeholder="例如 128000"
              />
            </div>
            <div class={`form-field ${modelErrors().maxOutputTokens ? "field-invalid" : ""}`}>
              <span>最大输出 token <span class="required-mark">{modelSource() === "custom" ? "必填" : "官方可选"}</span></span>
              <ModelTextField
                id="model-max-output-tokens"
                ariaLabel="最大输出 token 数"
                type="number"
                value={maxOutputTokens()}
                readOnly={modelSource() === "preset"}
                invalid={Boolean(modelErrors().maxOutputTokens)}
                error={modelErrors().maxOutputTokens}
                onChange={(value) => {
                  setMaxOutputTokens(value)
                  markModelEdited("maxOutputTokens")
                }}
                placeholder="例如 32768"
              />
            </div>
            <div class={`form-field ${modelErrors().credential ? "field-invalid" : ""}`}>
              <span>凭据引用 <span class="label-note">可选</span></span>
              <ModelTextField
                value={credentialRef()}
                ariaLabel="凭据引用"
                id="model-credential-ref"
                onChange={(value) => {
                  setCredentialRef(value)
                  markModelEdited("credential")
                }}
                placeholder="MODEL_API_KEY"
              />
            </div>
            <div class={`form-field ${modelErrors().credential ? "field-invalid" : ""}`}>
              <span>凭据值 <span class="label-note">可选，仅写入运行时</span></span>
              <ModelTextField
                id="model-credential"
                ariaLabel="凭据值"
                type="password"
                value={credential()}
                invalid={Boolean(modelErrors().credential)}
                error={modelErrors().credential}
                onChange={(value) => {
                  setCredential(value)
                  markModelEdited("credential")
                }}
                placeholder="输入后不会回显"
              />
              <span class="field-help">凭据引用和凭据值最多填写一项；本地匿名模型可以都不填。</span>
            </div>
            <div class="button-stack">
              <button class="button button-primary" disabled={modelSaveBusy()} onClick={saveModel}>
                {modelSaveBusy() ? "保存中…" : "保存模型配置"}
              </button>
              <button class="button button-secondary" disabled={probeBusy()} onClick={probeModel}>
                {probeBusy() ? "探测中…" : "探测模型能力"}
                <span>↗</span>
              </button>
            </div>
            <Show when={probeResult()}>
              {(result) => (
                <div class="probe-result" aria-live="polite">
                  <span>文本响应：{result().text}</span>
                  <span>Function Calling：{result().functionCalling}</span>
                </div>
              )}
            </Show>
            <Show when={modelSaveMessage()}>
              <p class={`form-feedback form-feedback-${modelSaveState()}`} role="status" aria-live="polite">
                {modelSaveMessage()}
              </p>
            </Show>
                </Tabs.Content>

                <Tabs.Content value="vision" class="model-tab-panel">
                  <section class="model-config-section" aria-labelledby="multimodal-model-title">
                    <div class="model-section-heading">
                      <div>
                        <span class="section-kicker">图片输入</span>
                        <h3 id="multimodal-model-title">多模态解析模型</h3>
                      </div>
                      <span class={`status-badge ${visionModelDefinition() || multimodalSource() === "preset" ? "success" : "muted"}`}>
                        {visionModelDefinition() || multimodalSource() === "preset" ? "已配置" : "可选"}
                      </span>
                    </div>
                    <p class="field-help">
                      需要支持视觉输入的模型。图片会先由它解析成文字，再交给任务模型；普通文本不会调用它。
                    </p>
                    <div class="form-field">
                      <span id="vision-source-label">图片模型来源</span>
                      <div class="source-segmented" role="radiogroup" aria-labelledby="vision-source-label">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={multimodalSource() === "preset"}
                          aria-label="官方适配器 / 视觉 preset"
                          classList={{ "is-active": multimodalSource() === "preset" }}
                          onClick={() => selectMultimodalSource("preset")}
                        >
                          <strong>官方适配器</strong>
                          <small>视觉 preset</small>
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={multimodalSource() === "custom"}
                          aria-label="自定义多模态适配器"
                          classList={{ "is-active": multimodalSource() === "custom" }}
                          onClick={() => selectMultimodalSource("custom")}
                        >
                          <strong>自定义适配器</strong>
                          <small>多模态端点</small>
                        </button>
                      </div>
                    </div>
              <Show when={multimodalSource() === "preset"}>
                <label class="form-field">
                  <span>Provider / Adapter</span>
                  <ModelSelect
                    ariaLabel="图片 Provider 适配器"
                    value={multimodalAdapterID()}
                    options={OFFICIAL_PROVIDER_PROFILES.filter((profile) => profile.presets.some((preset) => preset.inputModalities.includes("image"))).map((profile) => ({ value: profile.adapterID, label: `${profile.displayName} · ${profile.adapterID}` }))}
                    onChange={(value) => {
                      const provider = OFFICIAL_PROVIDER_PROFILES.find((profile) => profile.adapterID === value)
                      const first = provider?.presets.find((preset) => preset.inputModalities.includes("image"))
                      if (first) selectMultimodalPreset(value, first.id)
                    }}
                  />
                </label>
                <label class="form-field">
                  <span>图片模型 Preset</span>
                  <ModelSelect
                    ariaLabel="图片模型 Preset"
                    value={multimodalPresetID()}
                    options={(OFFICIAL_PROVIDER_PROFILES.find((profile) => profile.adapterID === multimodalAdapterID())?.presets.filter((preset) => preset.inputModalities.includes("image")) ?? []).map((preset) => ({ value: preset.id, label: `${preset.displayName} · ${preset.model}` }))}
                    onChange={(value) => selectMultimodalPreset(multimodalAdapterID(), value)}
                  />
                </label>
                <p class="field-help">视觉 preset 自带协议、地址和模型名称；这里仍只需要凭据。</p>
              </Show>
              <Show when={multimodalSource() === "custom"}>
                <div class={`form-field ${modelErrors().multimodalID ? "field-invalid" : ""}`}>
                  <span>
                    图片解析模型 ID <span class="required-mark">必填</span>
                  </span>
                  <ModelTextField
                    id="multimodal-id"
                    ariaLabel="视觉模型 ID"
                    value={multimodalID()}
                    invalid={Boolean(modelErrors().multimodalID)}
                    error={modelErrors().multimodalID}
                    onChange={(value) => {
                      setMultimodalID(value)
                      markModelEdited("multimodalID")
                    }}
                    placeholder="vision-parser"
                  />
                </div>
                <div class="form-field">
                  <span>图片线协议</span>
                  <ModelSelect
                    ariaLabel="图片模型线协议"
                    value={multimodalProtocol()}
                    options={[
                      { value: "chat-completions", label: "Chat Completions" },
                      { value: "messages", label: "Messages" },
                      { value: "responses", label: "Responses" },
                    ]}
                    onChange={setMultimodalProtocol}
                  />
                </div>
              </Show>
              <div class={`form-field ${modelErrors().multimodalBaseUrl ? "field-invalid" : ""}`}>
                <span>
                  图片解析服务地址 <span class="required-mark">必填</span>
                </span>
                <ModelTextField
                  id="multimodal-base-url"
                  ariaLabel="视觉 Endpoint"
                  value={multimodalBaseUrl()}
                  readOnly={multimodalSource() === "preset"}
                  invalid={Boolean(modelErrors().multimodalBaseUrl)}
                  error={modelErrors().multimodalBaseUrl}
                  onChange={(value) => {
                    setMultimodalBaseUrl(value)
                    markModelEdited("multimodalBaseUrl")
                  }}
                  placeholder="https://vision.example.com/v1"
                />
              </div>
              <div class={`form-field ${modelErrors().multimodalModel ? "field-invalid" : ""}`}>
                <span>
                  图片解析模型名称 <span class="required-mark">必填</span>
                </span>
                <ModelTextField
                  id="multimodal-model-name"
                  ariaLabel="Vision Model"
                  value={multimodalModel()}
                  readOnly={multimodalSource() === "preset"}
                  invalid={Boolean(modelErrors().multimodalModel)}
                  error={modelErrors().multimodalModel}
                  onChange={(value) => {
                    setMultimodalModel(value)
                    markModelEdited("multimodalModel")
                  }}
                  placeholder="vision-model"
                />
              </div>
              <div class={`form-field ${modelErrors().multimodalContextWindow ? "field-invalid" : ""}`}>
                <span>图片模型总上下文长度 <span class="required-mark">{multimodalSource() === "custom" ? "必填" : "官方"}</span></span>
                <ModelTextField
                  id="multimodal-context-window"
                  ariaLabel="图片模型总上下文长度"
                  type="number"
                  value={multimodalContextWindow()}
                  readOnly={multimodalSource() === "preset"}
                  invalid={Boolean(modelErrors().multimodalContextWindow)}
                  error={modelErrors().multimodalContextWindow}
                  onChange={(value) => {
                    setMultimodalContextWindow(value)
                    markModelEdited("multimodalContextWindow")
                  }}
                  placeholder="例如 128000"
                />
              </div>
              <div class={`form-field ${modelErrors().multimodalMaxOutputTokens ? "field-invalid" : ""}`}>
                <span>图片模型最大输出 token <span class="required-mark">{multimodalSource() === "custom" ? "必填" : "官方可选"}</span></span>
                <ModelTextField
                  id="multimodal-max-output-tokens"
                  ariaLabel="图片模型最大输出 token 数"
                  type="number"
                  value={multimodalMaxOutputTokens()}
                  readOnly={multimodalSource() === "preset"}
                  invalid={Boolean(modelErrors().multimodalMaxOutputTokens)}
                  error={modelErrors().multimodalMaxOutputTokens}
                  onChange={(value) => {
                    setMultimodalMaxOutputTokens(value)
                    markModelEdited("multimodalMaxOutputTokens")
                  }}
                  placeholder="例如 32768"
                />
              </div>
              <div class={`form-field ${modelErrors().multimodalCredential ? "field-invalid" : ""}`}>
                <span>凭据引用 <span class="label-note">可选</span></span>
                <ModelTextField
                  id="multimodal-credential-ref"
                  ariaLabel="Vision API Key 引用"
                  value={multimodalCredentialRef()}
                  invalid={Boolean(modelErrors().multimodalCredential)}
                  onChange={(value) => {
                    setMultimodalCredentialRef(value)
                    markModelEdited("multimodalCredential")
                  }}
                  placeholder="VISION_MODEL_API_KEY"
                />
              </div>
              <div class={`form-field ${modelErrors().multimodalCredential ? "field-invalid" : ""}`}>
                <span>凭据值 <span class="label-note">可选，仅写入运行时</span></span>
                <ModelTextField
                  id="multimodal-credential"
                  ariaLabel="Vision API Key 值"
                  type="password"
                  value={multimodalCredential()}
                  invalid={Boolean(modelErrors().multimodalCredential)}
                  error={modelErrors().multimodalCredential}
                  onChange={(value) => {
                    setMultimodalCredential(value)
                    markModelEdited("multimodalCredential")
                  }}
                  placeholder="输入后不会回显"
                />
                <span class="field-help">凭据引用和凭据值最多填写一项；本地匿名模型可以都不填。</span>
              </div>
              <button class="button button-secondary" disabled={multimodalSaveBusy()} onClick={() => void saveMultimodalModel()}>
                {multimodalSaveBusy() ? "保存中…" : "保存图片解析模型"}
              </button>
                    <Show when={multimodalSaveMessage()}>
                      <p class={`form-feedback form-feedback-${multimodalSaveState()}`} role="status" aria-live="polite">
                        {multimodalSaveMessage()}
                      </p>
                    </Show>
                  </section>
                </Tabs.Content>

                <Tabs.Content value="registry" class="model-tab-panel">
                  <div class="model-registry-list">
                    <div class="model-section-heading">
                      <div>
                        <span class="section-kicker">模型注册表</span>
                        <h3>已注册模型</h3>
                      </div>
                      <span class="label-note">{modelDefinitions().length} 个</span>
                    </div>
                    <Show
                      when={modelDefinitions().length > 0}
                      fallback={<p class="empty-copy">保存模型配置后，会在这里显示已注册的模型定义。</p>}
                    >
                      <For each={modelDefinitions()}>
                        {(definition) => (
                          <div class="model-registry-item">
                            <span>{definition.id}</span>
                            <span class="label-note">{definition.kind === "multimodal" ? "多模态 / vision" : "普通 LLM"}</span>
                          </div>
                        )}
                      </For>
                    </Show>
                  </div>
                </Tabs.Content>
              </Tabs>
              </Drawer>
            </RailTooltip>
          </nav>
          <div class="nav-rail-bottom">
            <RailTooltip label={chatSurfaceText(locale(), "language")}>
              <label class="rail-locale">
                <span class="rail-locale-current" aria-hidden="true">
                  {locale() === "zh-CN" ? "中" : locale() === "ja-JP" ? "日" : "EN"}
                </span>
                <select
                  aria-label={chatSurfaceText(locale(), "language")}
                  value={locale()}
                  disabled={localeBusy()}
                  onChange={(event) => {
                    const next = event.currentTarget.value
                    if (next === "zh-CN" || next === "en-US" || next === "ja-JP") void updateLocale(next)
                  }}
                >
                  <option value="zh-CN">{localeDisplayName("zh-CN", locale())}</option>
                  <option value="en-US">{localeDisplayName("en-US", locale())}</option>
                  <option value="ja-JP">{localeDisplayName("ja-JP", locale())}</option>
                </select>
              </label>
            </RailTooltip>
            <Show when={localeBusy()}>
              <span class="sr-only" role="status" aria-live="polite">{chatSurfaceText(locale(), "languageUpdating")}</span>
            </Show>
            <Show when={localeError()}>
              <span class="sr-only field-error" role="status" aria-live="polite">
                {localeError()}
                <button class="text-button" type="button" disabled={localeBusy()} onClick={() => void loadLocale()}>{chatSurfaceText(locale(), "retry")}</button>
              </span>
            </Show>
          </div>
        </div>

        <div class="session-panel">
          <header class="session-panel-header">
            <p class="eyebrow">NEXUM / RUNTIME</p>
            <h2>内部演示工作台</h2>
            <Drawer
              title="新建 Session"
              description="为一个独立的工作目录创建可恢复的 Session。模型配置是全局的，不需要在这里重复填写。"
              open={sessionDrawerOpen()}
              onOpenChange={(open) => (open ? openCreateSession() : setSessionDrawerOpen(false))}
              triggerClass="nav-item session-create-button"
              trigger={
                <>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                  新建 Session
                </>
              }
            >
              <label class={`form-field ${sessionNameError() ? "field-invalid" : ""}`}>
                <span>
                  Session 名称 <span class="label-note">可选</span>
                </span>
                <input
                  id="session-create-name"
                  aria-label="Session 名称"
                  aria-invalid={Boolean(sessionNameError())}
                  value={sessionCreateName()}
                  onInput={(event) => {
                    setSessionCreateName(event.currentTarget.value)
                    setSessionNameError("")
                  }}
                  placeholder="默认使用目录名称"
                />
                <span class="field-help">名称只用于识别 Session，不会改变工作目录。</span>
                <Show when={sessionNameError()}>
                  <span class="field-error" role="alert">
                    {sessionNameError()}
                  </span>
                </Show>
              </label>
              <fieldset class="form-field session-mode-field">
                <legend>Agent 模式</legend>
                <div class="session-mode-options" role="radiogroup" aria-label="新建 Session 的 Agent 模式">
                  <label class="session-mode-option" classList={{ "is-selected": sessionCreateMode() === "plan" }}>
                    <input
                      type="radio"
                      name="session-create-mode"
                      value="plan"
                      aria-label="Plan 模式"
                      checked={sessionCreateMode() === "plan"}
                      onChange={() => setSessionCreateMode("plan")}
                    />
                    <span>
                      <strong>Plan</strong>
                      <small>分析、读取并维护计划文件</small>
                    </span>
                  </label>
                  <label class="session-mode-option" classList={{ "is-selected": sessionCreateMode() === "build" }}>
                    <input
                      type="radio"
                      name="session-create-mode"
                      value="build"
                      aria-label="Build 模式"
                      checked={sessionCreateMode() === "build"}
                      onChange={() => setSessionCreateMode("build")}
                    />
                    <span>
                      <strong>Build</strong>
                      <small>按权限策略执行完整任务</small>
                    </span>
                  </label>
                </div>
                <span class="field-help">模式会在创建时写入 Session；运行中不能切换。</span>
              </fieldset>
              <label class={`form-field ${directoryError() ? "field-invalid" : ""}`}>
                <span>
                  工作目录 <span class="required-mark">必填</span>
                </span>
                <input
                  id="session-directory"
                  aria-label="工作目录"
                  aria-invalid={Boolean(directoryError())}
                  aria-describedby={directoryError() ? "session-directory-error" : "session-directory-help"}
                  value={directory()}
                  onInput={(event) => {
                    setDirectory(event.currentTarget.value)
                    setDirectoryError("")
                    setSessionCreateState("idle")
                    setSessionCreateMessage("")
                  }}
                  placeholder="/workspace/project"
                />
                <span id="session-directory-help" class="field-help">
                  填写运行服务器上的绝对路径，目录必须已存在且可读写。
                </span>
                <Show when={directoryError()}>
                  <span id="session-directory-error" class="field-error" role="alert">
                    {directoryError()}
                  </span>
                </Show>
              </label>
              <button class="button button-primary" disabled={sessionBusy()} onClick={createSession}>
                {sessionBusy() ? "创建中…" : "保存并创建 Session"} <span>→</span>
              </button>
              <Show when={sessionCreateMessage()}>
                <p class={`form-feedback form-feedback-${sessionCreateState()}`} role="status" aria-live="polite">
                  {sessionCreateMessage()}
                </p>
              </Show>
            </Drawer>
          </header>

          <section class="sidebar-card" id="session">
            <div class="card-heading">
              <div class="session-heading-copy">
                <span class="section-kicker">可恢复工作区</span>
                <h2>Session</h2>
              </div>
            <div class="card-heading-actions">
              <span class="status-badge">{sessions().length} 个</span>
              <Drawer
                title="会话操作"
                description="重命名、恢复当前 Session，或删除不再需要的运行记录。"
                open={sessionEditDrawerOpen()}
                onOpenChange={(open) => (open ? openRenameSession() : setSessionEditDrawerOpen(false))}
                triggerClass="session-ops-button"
                trigger={
                  <>
                    <span aria-hidden="true">⋯</span>
                    <span class="sr-only">会话操作</span>
                  </>
                }
              >
                <label class={`form-field ${sessionNameError() ? "field-invalid" : ""}`}>
                  <span>
                    Session 名称 <span class="required-mark">必填</span>
                  </span>
                  <input
                    id="session-edit-name"
                    aria-label="Session 名称"
                    aria-invalid={Boolean(sessionNameError())}
                    value={sessionEditName()}
                    onInput={(event) => {
                      setSessionEditName(event.currentTarget.value)
                      setSessionNameError("")
                    }}
                  />
                  <Show when={sessionNameError()}>
                    <span class="field-error" role="alert">
                      {sessionNameError()}
                    </span>
                  </Show>
                </label>
                <button
                  class="button button-primary"
                  disabled={!sessionID() || renameBusy()}
                  onClick={() => void renameSession()}
                >
                  {renameBusy() ? "保存中…" : "保存名称"}
                </button>
                <div class="drawer-toolbar">
                  <p class="helper-text">Session 状态和聊天事件由 ChatSurface 管理。</p>
                </div>
                <div class="button-stack">
                  <button
                    class="button button-secondary"
                    disabled={!sessionID() || refreshBusy()}
                    onClick={refreshRuntime}
                  >
                    {refreshBusy() ? "刷新中…" : "刷新状态"}
                  </button>
                </div>
                <button
                  class="button button-danger session-delete-button"
                  disabled={!sessionID() || deleteBusy()}
                  onClick={requestDeleteSession}
                >
                  {deleteBusy() ? "删除中…" : "删除 Session"}
                </button>
                <Show when={deleteMessage()}>
                  <p class={`form-feedback form-feedback-${deleteState()}`} role="status" aria-live="polite">
                    {deleteMessage()}
                  </p>
                </Show>
              </Drawer>
            </div>
          </div>
          <Show
            when={sessions().length > 0}
            fallback={<p class="empty-copy session-empty">还没有 Session，点击上方“新建 Session”开始。</p>}
          >
            <div class="session-list" aria-label="可用 Session">
              <For each={sessions()}>
                {(session) => (
                  <article
                    class={`session-item ${session.id === sessionID() ? "is-active" : ""}`}
                    aria-pressed={session.id === sessionID()}
                    aria-label={`选择 Session：${session.name}`}
                    role="button"
                    tabIndex={0}
                    title={session.directory}
                    onClick={() => void selectSession(session)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" && event.key !== " ") return
                      event.preventDefault()
                      void selectSession(session)
                    }}
                  >
                    <span class="session-item-top">
                      <strong class="session-item-name">{session.name}</strong>
                      <span class={`session-mode-pill session-mode-${session.mode}`}>{agentModeLabel(session.mode)}</span>
                    </span>
                    <small class="session-item-directory">{session.directory}</small>
                    <span class="session-item-meta">
                      <span class={`session-status-pill session-status-${session.status}`}>{session.status}</span>
                      <span class="session-locale-label">{localeDisplayName(sessionLocale(session), locale())}</span>
                    </span>
                    <span class="session-item-actions" onClick={(event) => event.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenu.Trigger
                          class="session-menu-trigger"
                          aria-label={`会话操作：${session.name}`}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <span aria-hidden="true">⋯</span>
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Portal>
                          <DropdownMenu.Content class="session-menu-content">
                            <DropdownMenu.Item
                              class="session-menu-item"
                              disabled={forkingSessionID() === session.id}
                              onSelect={() => void forkSession(session.id)}
                            >
                              {forkingSessionID() === session.id ? "Fork 中…" : "Fork 会话"}
                            </DropdownMenu.Item>
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu>
                    </span>
                  </article>
                )}
              </For>
            </div>
            </Show>
          </section>

          <footer class="session-panel-footer">
            <div class="notice" aria-live="polite">
              <span class="notice-light" />
              <span class="notice-copy">{notice()}</span>
            </div>
            <div class="rail-model-summary">
              <div class="rail-model-row">
                <span>任务模型</span>
                <strong>{model() || "未配置"}</strong>
              </div>
              <Show when={visionModelDefinition()}>
                {(definition) => (
                  <div class="rail-model-row">
                    <span>图片解析</span>
                    <strong>{definition().model}</strong>
                  </div>
                )}
              </Show>
            </div>
          </footer>
        </div>
      </aside>

      <section class="app-main" id="workspace">
        <div
          class="chat-col-resizer"
          title="拖动调整聊天区宽度，双击恢复全宽"
          onDblClick={() => setChatCol("")}
          onPointerDown={startChatColDrag}
        >
          <button
            type="button"
            class="chat-width-preset"
            title="点击循环切换聊天区测试宽度（390 / 520 / 720 / 全宽）"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={cycleChatWidth}
          >
            {chatWidthLabel(chatCol())}
          </button>
        </div>
        <section class="main-grid chat-surface-host">
          <ChatSurface
            sessionID={sessionID()}
            client={{ baseUrl: apiBaseUrl }}
            title={currentSessionTitle()}
            theme={WORKBENCH_THEME}
            locale={locale()}
            model={savedModel() || undefined}
            composerDisabledHint={savedModel() ? undefined : "尚未配置全局模型，请先在左侧「模型配置」保存模型服务"}
            showSessionSkills={false}
            onSessionStatusChange={(id, status) => {
              setSessions((current) => mergeSessionStatus(current, id, status))
              void refreshOrchestrationState(id)
            }}
            onSessionNameChange={(id, name, updatedAt) => setSessions((current) => current.map((session) => session.id === id ? { ...session, name, updatedAt } : session))}
            onSkillUpdated={scheduleSkillReload}
            footerExtras={
              <>
                <Show when={orchestrationStates().length > 0}>
                  <span class="status-badge orchestration-status" title="回合结束不等于目标完成">
                    编排：{orchestrationLabel(orchestrationStates()[0]!)}
                  </span>
                </Show>
                <Drawer
                scoped
                title="MCP Servers"
                description="Runtime 统一管理当前可用的 MCP 连接；禁用 Global MCP 会影响全部 Session。"
                open={mcpDrawerOpen()}
                onOpenChange={(open) => {
                  setMcpDrawerOpen(open)
                  if (open) void refreshMcpServers()
                }}
                triggerClass={`mcp-footer-trigger is-${mcpHealth()}`}
                triggerTitle={mcpTriggerTitle()}
                trigger={<><span class="mcp-footer-dot" aria-hidden="true" />{mcpTriggerLabel()}</>}
              >
                <div class="drawer-toolbar">
                  <span class="helper-text">{mcpRuntimeUnavailable() ? "Runtime 当前不可用" : `${mcpSummary().connected} 已连接 / ${mcpSummary().total} 个 Server`}</span>
                  <button class="button button-secondary" type="button" disabled={mcpLoading()} onClick={() => void refreshMcpServers()}>
                    {mcpLoading() ? "刷新中…" : "刷新"}
                  </button>
                </div>
                <Show when={mcpError()}>
                  <div class="mcp-error-banner" role="alert">
                    <span>{friendlyMcpError(mcpError())}</span>
                    <button class="mcp-action-button" type="button" disabled={mcpLoading()} onClick={() => void refreshMcpServers()}>
                      {mcpLoading() ? "重试中…" : "重试"}
                    </button>
                  </div>
                </Show>
                <Show when={mcpRuntimeUnavailable() && mcpServers().length > 0}>
                  <div class="mcp-stale-banner" role="status">以下是上次成功读取的快照，不代表 Runtime 当前连接事实；请先恢复 Runtime 后刷新。</div>
                </Show>
                <Show
                  when={mcpServers().length > 0}
                  fallback={mcpError() ? undefined : (
                    <div class="mcp-empty-state">
                      <span class="mcp-empty-icon" aria-hidden="true">🔌</span>
                      <p class="empty-copy">{mcpLoading() ? "正在读取 MCP 状态…" : "暂无已注册 MCP Server"}</p>
                      <small class="helper-text">注册 MCP Server 后点击「刷新」获取最新状态</small>
                    </div>
                  )}
                >
                  <div class="mcp-list" aria-live="polite" aria-label="MCP Server 状态">
                    <For each={mcpServers()}>
                      {(server) => (
                        <article class={`mcp-row mcp-row-${server.status}`}>
                          <div class="mcp-row-main">
                            <div class="mcp-row-head">
                              <strong title={server.url ?? server.name}>{server.name}</strong>
                              <span class="mcp-row-meta">
                                <span>{mcpScopeLabel(server)}</span>
                                <span>{mcpTransportLabel(server)}</span>
                                <Show when={!mcpRuntimeUnavailable() && server.status === "connected"}>
                                  <span>工具 {mcpToolCounts()[mcpServerActionKey(server)] ?? "…"}</span>
                                </Show>
                              </span>
                            </div>
                            <div class="mcp-row-side">
                              <Show when={!mcpRuntimeUnavailable() && server.status === "needs_auth"}>
                                <button class="mcp-action-button" type="button" disabled={Boolean(mcpActionID())} onClick={() => void authorizeMcp(server)}>
                                  {mcpActionID() === mcpServerActionKey(server) ? "打开授权…" : "授权"}
                                </button>
                              </Show>
                              <Show when={!mcpRuntimeUnavailable() && server.status === "failed"}>
                                <button class="mcp-action-button" type="button" disabled={Boolean(mcpActionID())} onClick={() => void retryMcp(server)}>
                                  {mcpActionID() === mcpServerActionKey(server) ? "重试中…" : "重试"}
                                </button>
                              </Show>
                              <span class="mcp-status">{mcpRuntimeUnavailable() ? "Runtime 不可用" : mcpStatusLabel(server.status)}</span>
                              <Show when={!mcpRuntimeUnavailable()}>
                                <button class="mcp-action-button" type="button" disabled={Boolean(mcpActionID())} onClick={() => void toggleMcpDisabled(server)}>
                                  {mcpActionID() === mcpServerActionKey(server) ? "处理中…" : server.status === "disabled" ? "启用" : "禁用"}
                                </button>
                              </Show>
                            </div>
                          </div>
                          <Show when={!mcpRuntimeUnavailable() && server.status === "retrying"}>
                            <small class="mcp-row-detail">第 {server.retryAttempt ?? 0} 次重试，Runtime 将自动恢复</small>
                          </Show>
                          <Show when={!mcpRuntimeUnavailable() && server.status === "failed" && server.error?.message}>
                            <small class="mcp-row-detail">{server.error?.message}</small>
                          </Show>
                        </article>
                      )}
                    </For>
                  </div>
                </Show>
                </Drawer>
              </>
            }
          />
        </section>

        <footer>
          <span>NEXUM CORE / INTERNAL DEMO</span>
          <span>UI 是控制面，Runtime 在 Core</span>
        </footer>

        <ConfirmDialog
          title="删除当前 Session？"
          description="删除会清理消息、交互和事件记录，但不会删除工作目录或全局模型配置。此操作不可恢复，确认要继续吗？"
          confirmLabel="确认删除 Session"
          open={deleteConfirmOpen()}
          onOpenChange={setDeleteConfirmOpen}
          busy={deleteBusy()}
          onConfirm={confirmDeleteSession}
        />
        <ConfirmDialog
          title="禁用全局 MCP？"
          description={`禁用 ${mcpDisableTarget()?.name ?? "这个 MCP Server"} 会关闭 Runtime 连接，并影响所有 Session。之后可以在此处重新启用。确认继续吗？`}
          confirmLabel="确认禁用 Global MCP"
          open={mcpDisableConfirmOpen()}
          onOpenChange={setMcpDisableConfirmOpen}
          busy={Boolean(mcpActionID())}
          onConfirm={() => void confirmMcpGlobalDisable()}
        />
        <ConfirmDialog
          title="停止父子 Session 并删除全部？"
          description={`当前 Session 树有 ${forceDeleteCount()} 个活动 Session。确认后会先停止父 Session 及全部子 Session，再删除整棵 Session 树；工作目录不会删除。`}
          confirmLabel="停止并删除全部"
          open={forceDeleteConfirmOpen()}
          onOpenChange={setForceDeleteConfirmOpen}
          busy={deleteBusy()}
          onConfirm={confirmForceDeleteSession}
        />
        <ConfirmDialog
          title="取消注册这个 Skill？"
          description={`只会移除 Nexum 注册记录，不会删除或修改源目录。确认取消注册 ${skillUnregisterID()} 吗？`}
          confirmLabel="确认取消注册"
          open={skillUnregisterConfirmOpen()}
          onOpenChange={setSkillUnregisterConfirmOpen}
          busy={skillUnregisterBusy()}
          onConfirm={confirmUnregisterSkill}
        />
        <ConfirmDialog
          title="删除这个内置 Skill？"
          description={`将删除受控 Global Skill 目录中的 ${skillRemoveID()} 及其文件，操作不可恢复。确认继续吗？`}
          confirmLabel="确认删除 Skill"
          open={skillRemoveConfirmOpen()}
          onOpenChange={setSkillRemoveConfirmOpen}
          busy={skillRemoveBusy()}
          onConfirm={confirmRemoveSkill}
        />
      </section>
      </main>
  )
}

function RailTooltip(props: { readonly label: string; readonly children: JSXElement }) {
  return (
    <Tooltip openDelay={100} closeDelay={60} skipDelayDuration={200} placement="right" gutter={10}>
      <Tooltip.Trigger as="div" class="rail-tip-anchor">
        {props.children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content class="rail-tooltip">
          {props.label}
          <Tooltip.Arrow class="rail-tooltip-arrow" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip>
  )
}

/**
 * 调用 Nexum Server 的权限策略接口。
 *
 * 策略路由属于 Nexum Server 的接口，不进入生成的 SDK，因此页面直接用 fetch，
 * 并把服务端返回的稳定错误消息原样交给调用方展示。
 *
 * @param apiBaseUrl - Nexum Server API 基地址
 * @param path - 以 /api 开头的策略路径
 * @param init - 可选的 fetch 配置
 * @returns 响应中的 data 字段
 * @author lvdaxianer@yeah.net
 * @date 2026-11-22
 */
function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

/** 把底层网络错误翻译成用户可理解的文案，避免页脚直接暴露 "Failed to fetch"。 */
function friendlyMcpError(message: string): string {
  if (/failed to fetch|network\s?error|load failed|timeout/i.test(message)) return "无法连接 Runtime，MCP 状态不可用"
  return message
}

function defaultApiBaseUrl() {
  const configured = import.meta.env?.VITE_NEXUM_API_URL
  if (configured) return configured
  if (typeof window === "undefined") return "http://127.0.0.1:4097"
  return `${window.location.protocol}//${window.location.hostname}:4097`
}

function mcpServerActionKey(server: NexumMcpServer): string {
  return server.scope?.kind === "session" ? `session:${server.scope.sessionID}:${server.id}` : `global:${server.id}`
}
