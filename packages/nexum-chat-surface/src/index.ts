export {
  CHAT_PROTOCOL_METHODS,
  ChatProtocolError,
  createChatProtocolAdapter,
  normalizeChatProtocolError,
} from "@nexum/surface-adapter"
export type {
  ChatAgentMode,
  ChatAttachmentLimits,
  ChatEventSubscription,
  ChatHistoryPage,
  ChatHistoryRequest,
  ChatMessageInput,
  ChatPermissionMode,
  ChatPermissionModeSnapshot,
  ChatPermissionReplyInput,
  ChatProtocolAdapter,
  ChatProtocolMethod,
  ChatQuestionCancelInput,
  ChatQuestionReplyInput,
  ChatSessionID,
  ChatStateSnapshot,
  ChatSubagentCatalogItem,
  ChatSubagentDetail,
  ChatSubagentPermission,
  ChatSubagentResult,
  ChatSubagentPromptInput,
  ChatSubagentStartInput,
  NexumEvent,
  NexumModelCatalog,
  NexumImageAttachment,
  NexumGoal,
  NexumPermission,
  NexumQuestion,
  NexumSession,
  NexumSessionModelUpdateInput,
  NexumSessionMessages,
  NexumSkillMention,
  NexumSkillReference,
  NexumSkill,
  NexumSessionSkill,
  NexumLocale,
  NexumLocaleResponse,
  NexumOrchestrationState,
  NexumOrchestrationTaskState,
  NexumOrchestrationTaskStatus,
} from "@nexum/surface-adapter"

export { ChatSurface, mergeSkillSuggestions } from "./chat-surface"
export { projectBrowserChatEvent } from "./chat-surface"
export type { ChatItem, ChatSubagentActivityEntry, ChatSurfaceProps, ChatSurfaceTheme } from "./chat-surface"
export { CHAT_PLUGIN_MODEL_EVENT_TYPES, chatPluginModelItemID, readChatPluginModelEvent } from "./plugin-model-protocol"
export type { ChatPluginModelEvent, ChatPluginModelEventData, ChatPluginModelEventType } from "./plugin-model-protocol"
export { ATTACHMENT_ACCEPT, ATTACHMENT_LIMITS, ATTACHMENT_MAX_BYTES, ATTACHMENT_MAX_COUNT, DEFAULT_ATTACHMENT_LIMITS, createClipboardFiles, parseAttachmentFile, validateAttachmentFile, validateAttachmentBatch } from "./attachment-context"
export type { AttachmentContext, ImageMime } from "./attachment-context"
export const CHAT_SURFACE_TAG = "nexum-chat" as const
export { defineChatSurfaceElement } from "./web-component"
export type { ChatSurfaceLocaleChangeDetail } from "./web-component"
export type { ChatSurfaceSessionNameChangeDetail } from "./web-component"
export { CHAT_SURFACE_LOCALES, chatSurfaceCatalog, chatSurfaceText, normalizeChatSurfaceLocale } from "./i18n"
export type { ChatSurfaceCopyKey, ChatSurfaceLocale } from "./i18n"
