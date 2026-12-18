export type ApiError = { code: string; message: string; details?: Record<string, string> }
export type ApiEnvelope<T> = { data: T | null; error: ApiError | null; traceId?: string }

const TOKEN_KEY = 'workos.token'
const ORG_KEY = 'workos.organizationId'

export const session = {
  get token() {
    return localStorage.getItem(TOKEN_KEY)
  },
  set token(value: string | null) {
    if (value) localStorage.setItem(TOKEN_KEY, value)
    else localStorage.removeItem(TOKEN_KEY)
  },
  get organizationId() {
    return localStorage.getItem(ORG_KEY)
  },
  set organizationId(value: string | null) {
    if (value) localStorage.setItem(ORG_KEY, value)
    else localStorage.removeItem(ORG_KEY)
  },
}

export class RequestError extends Error {
  status: number
  code: string
  details: Record<string, string>
  constructor(status: number, error: ApiError) {
    super(error.message)
    this.status = status
    this.code = error.code
    this.details = error.details ?? {}
  }
}

let unauthorizedHandler: (() => void) | null = null
export function onUnauthorized(handler: () => void) {
  unauthorizedHandler = handler
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body) headers.set('Content-Type', 'application/json')
  const token = session.token
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const response = await fetch(`/api${path}`, { ...init, headers })
  const text = await response.text()
  const payload = text ? (JSON.parse(text) as ApiEnvelope<T>) : ({ data: null, error: null } as ApiEnvelope<T>)

  if (response.status === 401) {
    session.token = null
    unauthorizedHandler?.()
    throw new RequestError(401, payload.error ?? { code: 'UNAUTHORIZED', message: '登录已失效' })
  }
  if (!response.ok || payload.error) {
    throw new RequestError(response.status, payload.error ?? { code: 'UNKNOWN', message: `请求失败（${response.status}）` })
  }
  return payload.data as T
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined }),
  // 幂等 POST：服务端按 Idempotency-Key 去重，重复提交只会产生一条数据
  postIdempotent: <T>(path: string, body?: unknown, key: string = crypto.randomUUID()) =>
    request<T>(path, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
      headers: { 'Idempotency-Key': key },
    }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body: body ? JSON.stringify(body) : undefined }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
}

export type CurrentUser = {
  id: string
  username: string
  nickname: string
  platformAdmin: boolean
  orgPermissions: Record<string, string[]>
}

export type Organization = { id: string; name: string; code: string; industry?: string; plan: string; status: string; memberCount: number }
export type Workspace = { id: string; name: string; code: string; description?: string; status: string; isDefault: boolean }
export type Project = {
  id: string
  organizationId: string
  workspaceId: string
  name: string
  code: string
  description?: string
  color?: string
  status: string
  progress: number
  taskCount: number
  doneCount: number
  startDate?: string
  endDate?: string
}
export type Task = {
  id: string
  number: string
  projectId: string
  title: string
  description?: string
  type: string
  status: string
  priority: string
  assigneeId?: string
  assigneeName?: string
  parentId?: string
  dueAt?: string
  completedAt?: string
  estimateMinutes?: number
  progress: number
  isFavorite: boolean
  overdue: boolean
  subtaskTotal: number
  subtaskDone: number
  createdAt: string
  updatedAt?: string
}
export type WorkflowState = { code: string; name: string; color: string; category: string; sortOrder: number; isInitial: boolean; isFinal: boolean }
export type Member = { userId: string; username: string; nickname: string; email?: string; roleCode: string; status?: string }
export type Comment = { id: string; taskId: string; authorId: string; authorName: string; content: string; isPinned: boolean; mentions: string[]; createdAt: string }
export type Notification = { id: string; type: string; title: string; content?: string; resourceType?: string; resourceId?: string; isRead: boolean; createdAt: string }
export type PageResult<T> = { items: T[]; total: number; page: number; size: number }
export type LoginResult = { token: string; expiresAt: string; user: { id: string; username: string; nickname: string; platformAdmin: boolean } }

export const priorityLabel: Record<string, string> = { low: '低', medium: '中', high: '高', urgent: '紧急' }
export const statusLabel: Record<string, string> = {
  backlog: '待规划',
  todo: '待处理',
  in_progress: '进行中',
  reviewing: '待审核',
  blocked: '被阻塞',
  done: '已完成',
  cancelled: '已取消',
  archived: '已归档',
}
export const projectStatusLabel: Record<string, string> = {
  planning: '规划中',
  active: '进行中',
  paused: '暂停',
  completed: '已完成',
  archived: '已归档',
  cancelled: '已取消',
}

export function formatTime(value?: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export function formatDate(value?: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('zh-CN')
}

/* =====================================================================================
 * 企业域工作台（服务台 / 风险合规 / 资产配置 / 集成平台）
 * 仅追加：四个页面的类型与请求函数，不改动既有实现。
 * ===================================================================================== */

export type ErrorInfo = { status: number; code: string; message: string; permissionDenied: boolean; requestId: string }
export type StatPoint = { key: string; value: number }

/** 把错误统一成可展示结构；403 单独标记为权限不足 */
export function describeError(cause: unknown): ErrorInfo {
  if (cause instanceof RequestError) {
    return {
      status: cause.status,
      code: cause.code,
      message: cause.message,
      permissionDenied: cause.status === 403 || cause.code === 'FORBIDDEN' || cause.code === 'PERMISSION_DENIED',
      requestId: '',
    }
  }
  return {
    status: 0,
    code: 'NETWORK_ERROR',
    message: cause instanceof Error ? cause.message : '请求失败',
    permissionDenied: false,
    requestId: '',
  }
}

/** 过滤空值后拼 query string */
export function queryString(params: Record<string, string | number | boolean | undefined | null>) {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    search.set(key, String(value))
  })
  const text = search.toString()
  return text ? `?${text}` : ''
}

/* ============================ 服务台 ============================ */

export type DeskCustomer = {
  id: string
  name: string
  code: string
  industry?: string
  healthScore?: number
  status: string
  ownerName?: string
  ticketCount: number
}
export type DeskContact = { id: string; name: string; email?: string; phone?: string; title?: string; primary?: boolean }
export type SlaPolicy = {
  id: string
  name: string
  priority: string
  responseMinutes: number
  resolveMinutes: number
  enabled: boolean
}
export type Ticket = {
  id: string
  number: string
  title: string
  description?: string
  priority: string
  status: string
  type?: string
  source?: string
  queue?: string
  customerId?: string
  customerName?: string
  assigneeId?: string
  assigneeName?: string
  satisfactionScore?: number
  satisfactionComment?: string
  createdAt: string
  nextDueAt?: string
}
export type TicketSlaEvent = { id: string; kind: string; state: string; dueAt?: string; happenedAt?: string; detail?: string }
export type TicketDetail = Ticket & { nextStatuses: string[]; slaEvents: TicketSlaEvent[] }
export type TicketTimelineEntry = {
  kind: string
  action?: string
  state?: string
  actorName?: string
  at?: string
  dueAt?: string
  detail?: string
}
export type DeskStatistics = {
  total: number
  open: number
  resolved: number
  closed: number
  waiting: number
  pausedSeconds: number
  avgFirstResponseMinutes: number | null
  avgResolveMinutes: number | null
  avgSatisfactionScore: number | null
  customers: number
  activeContracts: number
  slaPolicies: number
  sla: { pending?: number; atRisk?: number; met?: number; breached?: number }
  byStatus: { key: string; count: number }[]
  byPriority: { key: string; count: number }[]
}

export const ticketStatusLabel: Record<string, string> = {
  new: '新建',
  assigned: '已分配',
  in_progress: '处理中',
  waiting_customer: '等待客户',
  waiting_internal: '等待内部',
  resolved: '已解决',
  closed: '已关闭',
  reopened: '已重开',
}
export const ticketPriorityLabel: Record<string, string> = { low: '低', medium: '中', high: '高', urgent: '紧急' }

export const serviceDeskApi = {
  statistics: (orgId: string) => api.get<DeskStatistics>(`/service-desk/statistics${queryString({ organizationId: orgId })}`),
  customers: (orgId: string, page = 0, size = 20, keyword?: string) =>
    api.get<PageResult<DeskCustomer>>(`/customers${queryString({ organizationId: orgId, page, size, keyword })}`),
  createCustomer: (orgId: string, body: Record<string, unknown>) =>
    api.post<DeskCustomer>(`/customers${queryString({ organizationId: orgId })}`, body),
  updateCustomer: (orgId: string, id: string, body: Record<string, unknown>) =>
    api.patch<DeskCustomer>(`/customers/${id}${queryString({ organizationId: orgId })}`, body),
  contacts: (orgId: string, customerId: string) =>
    api.get<DeskContact[]>(`/customers/${customerId}/contacts${queryString({ organizationId: orgId })}`),
  addContact: (orgId: string, customerId: string, body: Record<string, unknown>) =>
    api.post<DeskContact>(`/customers/${customerId}/contacts${queryString({ organizationId: orgId })}`, body),
  slaPolicies: (orgId: string) => api.get<SlaPolicy[]>(`/sla-policies${queryString({ organizationId: orgId })}`),
  createSlaPolicy: (orgId: string, body: Record<string, unknown>) =>
    api.post<SlaPolicy>(`/sla-policies${queryString({ organizationId: orgId })}`, body),
  tickets: (
    orgId: string,
    filters: { status?: string; priority?: string; page?: number; size?: number } = {},
  ) =>
    api.get<PageResult<Ticket>>(
      `/tickets${queryString({ organizationId: orgId, status: filters.status, priority: filters.priority, page: filters.page ?? 0, size: filters.size ?? 20 })}`,
    ),
  createTicket: (orgId: string, body: Record<string, unknown>) =>
    api.post<Ticket>(`/tickets${queryString({ organizationId: orgId })}`, body),
  ticketDetail: (orgId: string, id: string) =>
    api.get<TicketDetail>(`/tickets/${id}${queryString({ organizationId: orgId })}`),
  updateTicket: (orgId: string, id: string, body: Record<string, unknown>) =>
    api.patch<TicketDetail>(`/tickets/${id}${queryString({ organizationId: orgId })}`, body),
  assignTicket: (orgId: string, id: string, body: { assigneeId: string; comment?: string }) =>
    api.post<TicketDetail>(`/tickets/${id}/assign${queryString({ organizationId: orgId })}`, body),
  changeTicketStatus: (orgId: string, id: string, body: { status: string; comment?: string }) =>
    api.post<TicketDetail>(`/tickets/${id}/status${queryString({ organizationId: orgId })}`, body),
  closeTicket: (orgId: string, id: string, body: { satisfactionScore: number; satisfactionComment?: string }) =>
    api.post<TicketDetail>(`/tickets/${id}/close${queryString({ organizationId: orgId })}`, body),
  timeline: (orgId: string, id: string) =>
    api.get<TicketTimelineEntry[]>(`/tickets/${id}/timeline${queryString({ organizationId: orgId })}`),
}

/* ============================ 风险合规 ============================ */

export type Risk = {
  id: string
  code: string
  title: string
  description?: string
  category?: string
  probability: number
  impact: number
  inherentLevel: string
  inherentScore: number
  residualProbability?: number
  residualImpact?: number
  residualLevel?: string
  residualScore?: number
  ownerName?: string
  status: string
  dueDate?: string
  overdue?: boolean
  mitigation?: string
  contingency?: string
  controlCount: number
  evidenceCount: number
}
export type RiskControl = {
  id: string
  code: string
  title: string
  objective?: string
  frequency?: string
  evidenceType?: string
  status: string
  effectiveFrom?: string
  effectiveTo?: string
  evidenceCount: number
  lockedEvidenceCount?: number
}
export type RiskDetail = Risk & {
  controls: RiskControl[]
  statusHistory: { id: string; fromStatus?: string; toStatus: string; comment?: string; createdAt: string; actorName?: string }[]
}
export type ComplianceEvidence = {
  id: string
  controlId: string
  title: string
  source?: string
  fileRef?: string
  sha256?: string
  collectedAt?: string
  collectedByName?: string
  retentionUntil?: string
  locked: boolean
  lockedAt?: string
  lockedByName?: string
}
export type AccessReview = {
  id: string
  name: string
  scope?: string
  status: string
  dueDate?: string
  reviewerName?: string
  itemCount: number
  pendingCount: number
  keepCount: number
  revokeCount: number
}
export type AccessReviewItem = {
  id: string
  subjectUserId: string
  subjectName?: string
  permissionCode: string
  permissionName?: string
  decision: string
  reason?: string
  grantSource?: string
}
export type AccessReviewDetail = AccessReview & { items: AccessReviewItem[] }
export type ComplianceStatistics = {
  organizationId: string
  risks: { total: number; overdue: number; byLevel: Record<string, number>; byStatus: Record<string, number> }
  controls: { total: number; active: number; retired: number; coveredRisks: number; coverageRate: number }
  evidence: { total: number; locked: number; unlocked: number }
  accessReviews: { total: number; completed: number; pendingItems: number; keepItems: number; revokeItems: number }
}

export const riskLevelLabel: Record<string, string> = { critical: '严重', high: '高', medium: '中', low: '低' }
export const riskStatusLabel: Record<string, string> = {
  identified: '已识别',
  assessing: '评估中',
  treating: '处置中',
  accepted: '已接受',
  transferred: '已转移',
  mitigated: '已缓解',
  expired: '已过期',
  closed: '已关闭',
}
export const riskTransitions: Record<string, string[]> = {
  identified: ['assessing', 'expired'],
  assessing: ['treating', 'expired'],
  treating: ['accepted', 'transferred', 'mitigated', 'expired'],
  accepted: ['closed', 'expired'],
  transferred: ['closed', 'expired'],
  mitigated: ['closed', 'expired'],
  closed: [],
  expired: [],
}
export const reviewStatusLabel: Record<string, string> = {
  draft: '草稿',
  in_progress: '进行中',
  completed: '已完成',
  cancelled: '已取消',
}

export const riskApi = {
  statistics: (orgId: string) =>
    api.get<ComplianceStatistics>(`/compliance/statistics${queryString({ organizationId: orgId })}`),
  risks: (
    orgId: string,
    filters: { status?: string; level?: string; page?: number; size?: number } = {},
  ) =>
    api.get<PageResult<Risk>>(
      `/risks${queryString({ organizationId: orgId, status: filters.status, level: filters.level, page: filters.page ?? 0, size: filters.size ?? 20 })}`,
    ),
  createRisk: (orgId: string, body: Record<string, unknown>) =>
    api.post<Risk>(`/risks${queryString({ organizationId: orgId })}`, body),
  riskDetail: (orgId: string, id: string) => api.get<RiskDetail>(`/risks/${id}${queryString({ organizationId: orgId })}`),
  updateRisk: (orgId: string, id: string, body: Record<string, unknown>) =>
    api.patch<RiskDetail>(`/risks/${id}${queryString({ organizationId: orgId })}`, body),
  changeStatus: (orgId: string, id: string, body: { status: string; comment?: string }) =>
    api.post<RiskDetail>(`/risks/${id}/status${queryString({ organizationId: orgId })}`, body),
  controls: (orgId: string, riskId: string) =>
    api.get<RiskControl[]>(`/risks/${riskId}/controls${queryString({ organizationId: orgId })}`),
  createControl: (orgId: string, riskId: string, body: Record<string, unknown>) =>
    api.post<RiskControl>(`/risks/${riskId}/controls${queryString({ organizationId: orgId })}`, body),
  evidence: (orgId: string, controlId: string) =>
    api.get<ComplianceEvidence[]>(`/controls/${controlId}/evidence${queryString({ organizationId: orgId })}`),
  createEvidence: (orgId: string, controlId: string, body: Record<string, unknown>) =>
    api.post<ComplianceEvidence>(`/controls/${controlId}/evidence${queryString({ organizationId: orgId })}`, body),
  lockEvidence: (orgId: string, evidenceId: string) =>
    api.post<ComplianceEvidence>(`/evidence/${evidenceId}/lock${queryString({ organizationId: orgId })}`),
  accessReviews: (orgId: string, status?: string) =>
    api.get<AccessReview[]>(`/access-reviews${queryString({ organizationId: orgId, status })}`),
  createAccessReview: (orgId: string, body: Record<string, unknown>) =>
    api.post<AccessReview>(`/access-reviews${queryString({ organizationId: orgId })}`, body),
  accessReviewDetail: (orgId: string, id: string) =>
    api.get<AccessReviewDetail>(`/access-reviews/${id}${queryString({ organizationId: orgId })}`),
  addReviewItem: (orgId: string, reviewId: string, body: { subjectUserId: string; permissionCode: string }) =>
    api.post<AccessReviewItem>(`/access-reviews/${reviewId}/items${queryString({ organizationId: orgId })}`, body),
  decideItem: (orgId: string, itemId: string, body: { decision: string; reason?: string }) =>
    api.post<AccessReviewItem>(`/access-review-items/${itemId}/decide${queryString({ organizationId: orgId })}`, body),
}

/* ============================ 资产配置 ============================ */

export type Asset = {
  id: string
  code: string
  name: string
  type: string
  ownerId?: string
  userId?: string
  location?: string
  vendor?: string
  purchasedAt?: string
  cost?: number
  warrantyUntil?: string
  confidentiality?: string
  status: string
  tags?: string
  createdAt: string
}
export type License = {
  id: string
  name: string
  vendor?: string
  totalSeats: number
  usedSeats: number
  renewAt?: string
  status: string
}
export type Certificate = {
  id: string
  domain: string
  issuer?: string
  serialNo: string
  issuedAt?: string
  expiresAt: string
  autoRenew: boolean
  status: string
}
export type AssetStatistics = {
  total: number
  inUse: number
  active: number
  retired: number
  warrantyExpired: number
  byType: { type: string; count: number }[]
  byStatus: { status: string; count: number }[]
  licenseSeats: { totalSeats: number; usedSeats: number }
  certificatesExpiring: { in30Days: number; in14Days: number; in7Days: number }
}

export const assetTypeLabel: Record<string, string> = {
  hardware: '硬件',
  software: '软件',
  cloud: '云资源',
  domain: '域名',
  certificate: '证书',
  database: '数据库',
  service_account: '服务账号',
  third_party: '第三方',
  contract: '合同',
  knowledge: '知识资产',
}
export const assetStatusLabel: Record<string, string> = {
  procurement: '采购中',
  registered: '已登记',
  pending_assignment: '待分配',
  in_use: '使用中',
  maintenance: '维护中',
  frozen: '已冻结',
  transferred: '已转移',
  lost: '已丢失',
  retired: '已退役',
  archived: '已归档',
}
export const assetTransitions: Record<string, string[]> = {
  procurement: ['registered', 'archived'],
  registered: ['pending_assignment', 'in_use', 'archived'],
  pending_assignment: ['in_use', 'registered', 'archived'],
  in_use: ['maintenance', 'frozen', 'transferred', 'lost', 'retired', 'archived'],
  maintenance: ['in_use', 'frozen', 'retired', 'archived'],
  frozen: ['in_use', 'maintenance', 'retired', 'archived'],
  transferred: ['archived'],
  lost: ['retired', 'archived'],
  retired: ['archived'],
  archived: [],
}

export const assetApi = {
  statistics: (orgId: string) => api.get<AssetStatistics>(`/assets/statistics${queryString({ organizationId: orgId })}`),
  assets: (orgId: string, filters: { type?: string; status?: string; page?: number; size?: number } = {}) =>
    api.get<PageResult<Asset>>(
      `/assets${queryString({ organizationId: orgId, type: filters.type, status: filters.status, page: filters.page ?? 0, size: filters.size ?? 20 })}`,
    ),
  createAsset: (orgId: string, body: Record<string, unknown>) =>
    api.post<Asset>(`/assets${queryString({ organizationId: orgId })}`, body),
  assetDetail: (orgId: string, id: string) => api.get<Asset>(`/assets/${id}${queryString({ organizationId: orgId })}`),
  updateAsset: (orgId: string, id: string, body: Record<string, unknown>) =>
    api.patch<Asset>(`/assets/${id}${queryString({ organizationId: orgId })}`, body),
  changeAssetStatus: (orgId: string, id: string, body: { status: string; note?: string }) =>
    api.post<Asset>(`/assets/${id}/status${queryString({ organizationId: orgId })}`, body),
  licenses: (orgId: string, status?: string) =>
    api.get<License[]>(`/licenses${queryString({ organizationId: orgId, status })}`),
  createLicense: (orgId: string, body: Record<string, unknown>) =>
    api.post<License>(`/licenses${queryString({ organizationId: orgId })}`, body),
  assignLicense: (orgId: string, id: string, body: { userId: string }) =>
    api.post<License & { userId: string }>(`/licenses/${id}/assign${queryString({ organizationId: orgId })}`, body),
  certificates: (orgId: string, expiringInDays?: number) =>
    api.get<Certificate[]>(`/certificates${queryString({ organizationId: orgId, expiringInDays })}`),
  createCertificate: (orgId: string, body: Record<string, unknown>) =>
    api.post<Certificate>(`/certificates${queryString({ organizationId: orgId })}`, body),
}

/* ============================ 集成平台 ============================ */

export type OAuthApplication = {
  id: string
  name: string
  clientId: string
  scopes: string[]
  redirectUris: string[]
  status: string
  lastRotatedAt?: string
  createdAt: string
  clientSecret?: string
}
export type ApiKey = {
  id: string
  name: string
  keyPrefix: string
  scopes: string[]
  expiresAt?: string
  lastUsedAt?: string
  revokedAt?: string
  createdAt: string
  key?: string
}
export type WebhookSubscription = {
  id: string
  name: string
  targetUrl: string
  eventTypes: string[]
  status: string
  timeoutMs: number
  maxAttempts: number
  consecutiveFailures: number
  deliveryCount: number
  createdAt: string
  secret?: string
}
export type WebhookDelivery = {
  id: string
  subscriptionId: string
  subscriptionName?: string
  eventId: string
  eventType: string
  status: string
  attempts: number
  responseStatus?: number
  durationMs?: number
  lastError?: string
  nextAttemptAt?: string
  deliveredAt?: string
  createdAt: string
}
export type DeadLetterEvent = {
  id: string
  deliveryId: string
  subscriptionId?: string
  subscriptionName?: string
  eventId: string
  eventType: string
  reason?: string
  replayedAt?: string
  replayDeliveryId?: string
  createdAt: string
}
export type IntegrationStatistics = {
  subscriptions: number
  activeSubscriptions: number
  deliveries7d: number
  successes7d: number
  openDeadLetters: number
  pendingRetries: number
  activeApiKeys: number
  applications: number
  successRate7d: number
}

export const deliveryStatusLabel: Record<string, string> = {
  pending: '待投递',
  retrying: '重试中',
  success: '成功',
  failed: '失败',
  dead_letter: '死信',
}

export const integrationApi = {
  statistics: (orgId: string) =>
    api.get<IntegrationStatistics>(`/integration/statistics${queryString({ organizationId: orgId })}`),
  applications: (orgId: string) =>
    api.get<OAuthApplication[]>(`/oauth-applications${queryString({ organizationId: orgId })}`),
  createApplication: (orgId: string, body: { name: string; scopes: string[]; redirectUris: string[] }) =>
    api.post<OAuthApplication>(`/oauth-applications${queryString({ organizationId: orgId })}`, body),
  rotateSecret: (orgId: string, id: string) =>
    api.post<OAuthApplication>(`/oauth-applications/${id}/rotate-secret${queryString({ organizationId: orgId })}`),
  apiKeys: (orgId: string) => api.get<ApiKey[]>(`/api-keys${queryString({ organizationId: orgId })}`),
  createApiKey: (orgId: string, body: { name: string; scopes: string[] }) =>
    api.post<ApiKey>(`/api-keys${queryString({ organizationId: orgId })}`, body),
  revokeApiKey: (orgId: string, id: string) => api.del<void>(`/api-keys/${id}${queryString({ organizationId: orgId })}`),
  subscriptions: (orgId: string) =>
    api.get<WebhookSubscription[]>(`/webhook-subscriptions${queryString({ organizationId: orgId })}`),
  createSubscription: (
    orgId: string,
    body: { name: string; targetUrl: string; eventTypes: string[]; timeoutMs: number; maxAttempts: number },
  ) => api.post<WebhookSubscription>(`/webhook-subscriptions${queryString({ organizationId: orgId })}`, body),
  updateSubscription: (orgId: string, id: string, body: Record<string, unknown>) =>
    api.patch<WebhookSubscription>(`/webhook-subscriptions/${id}${queryString({ organizationId: orgId })}`, body),
  deleteSubscription: (orgId: string, id: string) =>
    api.del<void>(`/webhook-subscriptions/${id}${queryString({ organizationId: orgId })}`),
  deliveries: (
    orgId: string,
    filters: { subscriptionId?: string; status?: string; page?: number; size?: number } = {},
  ) =>
    api.get<PageResult<WebhookDelivery>>(
      `/webhook-deliveries${queryString({ organizationId: orgId, subscriptionId: filters.subscriptionId, status: filters.status, page: filters.page ?? 0, size: filters.size ?? 20 })}`,
    ),
  retryDelivery: (orgId: string, id: string) =>
    api.post<WebhookDelivery>(`/webhook-deliveries/${id}/retry${queryString({ organizationId: orgId })}`),
  deadLetters: (orgId: string, replayed?: boolean) =>
    api.get<DeadLetterEvent[]>(`/dead-letter-events${queryString({ organizationId: orgId, replayed })}`),
  replayDeadLetter: (orgId: string, id: string) =>
    api.post<DeadLetterEvent>(`/dead-letter-events/${id}/replay${queryString({ organizationId: orgId })}`),
}
