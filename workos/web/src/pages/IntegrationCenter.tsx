import { useCallback, useEffect, useState } from 'react'
import { api, RequestError } from '../api'
import { useApp } from '../state'

type Application = { id: string; name: string; clientId: string; scopes: string[]; status: string; lastRotatedAt?: string }
type ApiKey = { id: string; name: string; keyPrefix: string; scopes: string[]; revokedAt?: string; expiresAt?: string }
type Subscription = {
  id: string
  name: string
  targetUrl: string
  eventTypes: string[]
  status: string
  timeoutMs: number
  maxAttempts: number
  consecutiveFailures: number
  deliveryCount: number
}
type Delivery = {
  id: string
  subscriptionName?: string
  eventId: string
  eventType: string
  status: string
  attempts: number
  responseStatus?: number
  lastError?: string
}
type DeliveryPage = { items: Delivery[]; total: number; page: number; size: number }
type DeadLetter = { id: string; eventId: string; eventType: string; reason?: string; replayedAt?: string }
type Statistics = {
  subscriptions?: number
  activeSubscriptions?: number
  deliveries7d?: number
  successRate7d?: number
  openDeadLetters?: number
  pendingRetries?: number
  activeApiKeys?: number
  applications?: number
}

const DELIVERY_STATUS: Record<string, string> = {
  pending: '待发送',
  sending: '发送中',
  success: '成功',
  retrying: '重试中',
  failed: '失败',
  dead: '死信',
}

/**
 * 集成中心：OAuth 应用、API Key、Webhook 订阅、投递与死信重放。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
export default function IntegrationCenter() {
  const app = useApp()
  const orgId = app.organization?.id
  const [tab, setTab] = useState<'oauth' | 'keys' | 'webhooks' | 'deliveries'>('webhooks')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState<Statistics | null>(null)
  const [applications, setApplications] = useState<Application[]>([])
  const [keys, setKeys] = useState<ApiKey[]>([])
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([])
  const [deliveries, setDeliveries] = useState<Delivery[]>([])
  const [deadLetters, setDeadLetters] = useState<DeadLetter[]>([])
  const [secret, setSecret] = useState<{ label: string; value: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [appForm, setAppForm] = useState({ name: '' })
  const [keyForm, setKeyForm] = useState({ name: '' })
  const [hookForm, setHookForm] = useState({ name: '', targetUrl: '', eventTypes: 'task.created' })

  const describe = (cause: unknown) => {
    if (cause instanceof RequestError) {
      return cause.status === 403 ? `权限不足（${cause.code}）` : `${cause.code}：${cause.message}`
    }
    return cause instanceof Error ? cause.message : '请求失败'
  }

  const load = useCallback(async () => {
    if (!orgId) return
    setLoading(true)
    setError(null)
    try {
      const [statistics, appRows, keyRows, hookRows, deliveryPage, deadRows] = await Promise.all([
        api.get<Statistics>(`/integration/statistics?organizationId=${orgId}`),
        api.get<Application[]>(`/oauth-applications?organizationId=${orgId}`),
        api.get<ApiKey[]>(`/api-keys?organizationId=${orgId}`),
        api.get<Subscription[]>(`/webhook-subscriptions?organizationId=${orgId}`),
        api.get<DeliveryPage>(`/webhook-deliveries?organizationId=${orgId}&page=0&size=20`),
        api.get<DeadLetter[]>(`/dead-letter-events?organizationId=${orgId}&replayed=false`),
      ])
      setStats(statistics)
      setApplications(appRows ?? [])
      setKeys(keyRows ?? [])
      setSubscriptions(hookRows ?? [])
      setDeliveries(deliveryPage.items ?? [])
      setDeadLetters(deadRows ?? [])
    } catch (cause) {
      setError(describe(cause))
    } finally {
      setLoading(false)
    }
  }, [orgId])

  useEffect(() => {
    void load()
  }, [load])

  const createApplication = async () => {
    if (!orgId || !appForm.name.trim()) return
    setBusy(true)
    try {
      const created = await api.post<Application & { clientSecret?: string }>(`/oauth-applications?organizationId=${orgId}`, {
        name: appForm.name.trim(),
        scopes: ['task.read'],
        redirectUris: [],
      })
      setSecret({ label: `OAuth 应用 ${created.name} 的 clientSecret（仅显示一次）`, value: created.clientSecret ?? '' })
      setAppForm({ name: '' })
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const rotateSecret = async (application: Application) => {
    if (!orgId) return
    setBusy(true)
    try {
      const rotated = await api.post<Application & { clientSecret?: string }>(
        `/oauth-applications/${application.id}/rotate-secret?organizationId=${orgId}`,
        {},
      )
      setSecret({ label: `OAuth 应用 ${application.name} 轮换后的 clientSecret（仅显示一次）`, value: rotated.clientSecret ?? '' })
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const createKey = async () => {
    if (!orgId || !keyForm.name.trim()) return
    setBusy(true)
    try {
      const created = await api.post<ApiKey & { key?: string }>(`/api-keys?organizationId=${orgId}`, {
        name: keyForm.name.trim(),
        scopes: ['task.read'],
      })
      setSecret({ label: `API Key ${created.name}（仅显示一次）`, value: created.key ?? '' })
      setKeyForm({ name: '' })
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const revokeKey = async (key: ApiKey) => {
    if (!orgId) return
    setBusy(true)
    try {
      await api.del(`/api-keys/${key.id}?organizationId=${orgId}`)
      app.notify('API Key 已吊销')
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const createSubscription = async () => {
    if (!orgId || !hookForm.name.trim() || !hookForm.targetUrl.trim()) return
    setBusy(true)
    try {
      const created = await api.post<Subscription & { secret?: string }>(
        `/webhook-subscriptions?organizationId=${orgId}`,
        {
          name: hookForm.name.trim(),
          targetUrl: hookForm.targetUrl.trim(),
          eventTypes: hookForm.eventTypes.split(',').map((item) => item.trim()).filter(Boolean),
          timeoutMs: 5000,
          maxAttempts: 5,
        },
      )
      setSecret({ label: `Webhook 订阅 ${created.name} 的签名密钥（仅显示一次）`, value: created.secret ?? '' })
      setHookForm({ name: '', targetUrl: '', eventTypes: 'task.created' })
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const deleteSubscription = async (subscription: Subscription) => {
    if (!orgId) return
    setBusy(true)
    try {
      await api.del(`/webhook-subscriptions/${subscription.id}?organizationId=${orgId}`)
      app.notify('订阅已删除')
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const retryDelivery = async (delivery: Delivery) => {
    if (!orgId) return
    setBusy(true)
    try {
      await api.post(`/webhook-deliveries/${delivery.id}/retry?organizationId=${orgId}`, {})
      app.notify('已重新入队，等待 Worker 投递')
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const replayDeadLetter = async (deadLetter: DeadLetter) => {
    if (!orgId) return
    setBusy(true)
    try {
      await api.post(`/dead-letter-events/${deadLetter.id}/replay?organizationId=${orgId}`, {})
      app.notify('死信已重放，生成新的待投递记录')
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!orgId) return <div className="page"><div className="empty">请先选择组织</div></div>

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="crumb">集成中心</div>
          <h1>应用、密钥与 Webhook</h1>
        </div>
        <button onClick={() => void load()} disabled={loading}>刷新</button>
      </div>

      {error && <div className="banner danger">{error}</div>}

      <div className="stat-grid">
        <div className="stat"><span className="muted small">OAuth 应用</span><strong>{stats?.applications ?? 0}</strong></div>
        <div className="stat"><span className="muted small">有效 API Key</span><strong>{stats?.activeApiKeys ?? 0}</strong></div>
        <div className="stat"><span className="muted small">Webhook 订阅</span><strong>{stats?.activeSubscriptions ?? 0}/{stats?.subscriptions ?? 0}</strong></div>
        <div className="stat"><span className="muted small">7 日投递成功率</span><strong>{stats?.successRate7d ?? 0}%</strong></div>
        <div className="stat"><span className="muted small">未处理死信</span><strong>{stats?.openDeadLetters ?? 0}</strong></div>
      </div>

      {secret && (
        <div className="secret-box">
          <div className="row">
            <strong>{secret.label}</strong>
            <button className="muted" onClick={() => setSecret(null)}>我已保存，关闭</button>
          </div>
          <code className="mono">{secret.value}</code>
          <div className="small muted">该值只在此处显示一次，后端仅保存哈希，关闭后无法再次查看。</div>
        </div>
      )}

      <div className="tabs">
        <button className={`tab ${tab === 'webhooks' ? 'active' : ''}`} onClick={() => setTab('webhooks')}>Webhook 订阅</button>
        <button className={`tab ${tab === 'deliveries' ? 'active' : ''}`} onClick={() => setTab('deliveries')}>投递与死信</button>
        <button className={`tab ${tab === 'oauth' ? 'active' : ''}`} onClick={() => setTab('oauth')}>OAuth 应用</button>
        <button className={`tab ${tab === 'keys' ? 'active' : ''}`} onClick={() => setTab('keys')}>API Key</button>
      </div>

      {loading ? (
        <div className="empty"><span className="spinner" /> 正在加载集成配置…</div>
      ) : tab === 'webhooks' ? (
        <div className="stack">
          <div className="card">
            <div className="row"><strong>创建订阅</strong><span className="muted small">签名密钥只返回一次</span></div>
            <div className="form-grid">
              <label>名称<input value={hookForm.name} onChange={(event) => setHookForm({ ...hookForm, name: event.target.value })} placeholder="任务事件回调" /></label>
              <label>目标地址<input value={hookForm.targetUrl} onChange={(event) => setHookForm({ ...hookForm, targetUrl: event.target.value })} placeholder="https://example.test/hooks" /></label>
              <label>事件类型<input value={hookForm.eventTypes} onChange={(event) => setHookForm({ ...hookForm, eventTypes: event.target.value })} placeholder="task.created,task.completed" /></label>
            </div>
            <div className="row right">
              <button onClick={() => void createSubscription()} disabled={busy || !hookForm.name.trim() || !hookForm.targetUrl.trim()}>创建订阅</button>
            </div>
          </div>
          {subscriptions.length === 0 ? <div className="empty">还没有 Webhook 订阅</div> : (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>名称</th><th>目标地址</th><th>事件</th><th>状态</th><th>连续失败</th><th>投递数</th><th>操作</th></tr></thead>
                <tbody>
                  {subscriptions.map((subscription) => (
                    <tr key={subscription.id}>
                      <td>{subscription.name}</td>
                      <td className="mono small">{subscription.targetUrl}</td>
                      <td className="small">{subscription.eventTypes.join(', ') || '—'}</td>
                      <td>{subscription.status}</td>
                      <td>{subscription.consecutiveFailures}</td>
                      <td>{subscription.deliveryCount}</td>
                      <td><button onClick={() => void deleteSubscription(subscription)} disabled={busy}>删除</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : tab === 'deliveries' ? (
        <div className="stack">
          {deliveries.length === 0 ? <div className="empty">还没有投递记录</div> : (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>事件</th><th>类型</th><th>状态</th><th>尝试</th><th>响应码</th><th>错误</th><th>操作</th></tr></thead>
                <tbody>
                  {deliveries.map((delivery) => (
                    <tr key={delivery.id}>
                      <td className="mono small">{delivery.eventId}</td>
                      <td>{delivery.eventType}</td>
                      <td>{DELIVERY_STATUS[delivery.status] ?? delivery.status}</td>
                      <td>{delivery.attempts}</td>
                      <td>{delivery.responseStatus ?? '—'}</td>
                      <td className="small muted">{delivery.lastError ?? '—'}</td>
                      <td>
                        <button onClick={() => void retryDelivery(delivery)} disabled={busy || !['failed', 'dead'].includes(delivery.status)}>
                          重试
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="card">
            <div className="row"><strong>死信队列</strong><span className="muted small">重放幂等，重复重放会被拒绝</span></div>
            {deadLetters.length === 0 ? <div className="empty">没有未处理的死信</div> : (
              <div className="table-scroll">
                <table className="table">
                  <thead><tr><th>事件</th><th>类型</th><th>原因</th><th>操作</th></tr></thead>
                  <tbody>
                    {deadLetters.map((deadLetter) => (
                      <tr key={deadLetter.id}>
                        <td className="mono small">{deadLetter.eventId}</td>
                        <td>{deadLetter.eventType}</td>
                        <td className="small">{deadLetter.reason ?? '—'}</td>
                        <td><button onClick={() => void replayDeadLetter(deadLetter)} disabled={busy}>重放</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : tab === 'oauth' ? (
        <div className="stack">
          <div className="card">
            <div className="row"><strong>创建 OAuth 应用</strong><span className="muted small">clientSecret 仅显示一次</span></div>
            <div className="form-grid">
              <label>名称<input value={appForm.name} onChange={(event) => setAppForm({ name: event.target.value })} placeholder="报表机器人" /></label>
            </div>
            <div className="row right">
              <button onClick={() => void createApplication()} disabled={busy || !appForm.name.trim()}>创建应用</button>
            </div>
          </div>
          {applications.length === 0 ? <div className="empty">还没有 OAuth 应用</div> : (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>名称</th><th>clientId</th><th>范围</th><th>状态</th><th>操作</th></tr></thead>
                <tbody>
                  {applications.map((application) => (
                    <tr key={application.id}>
                      <td>{application.name}</td>
                      <td className="mono small">{application.clientId}</td>
                      <td className="small">{application.scopes.join(', ') || '—'}</td>
                      <td>{application.status}</td>
                      <td><button onClick={() => void rotateSecret(application)} disabled={busy}>轮换密钥</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="stack">
          <div className="card">
            <div className="row"><strong>创建 API Key</strong><span className="muted small">明文只在创建响应出现一次</span></div>
            <div className="form-grid">
              <label>名称<input value={keyForm.name} onChange={(event) => setKeyForm({ name: event.target.value })} placeholder="CI Key" /></label>
            </div>
            <div className="row right">
              <button onClick={() => void createKey()} disabled={busy || !keyForm.name.trim()}>创建 Key</button>
            </div>
          </div>
          {keys.length === 0 ? <div className="empty">还没有 API Key</div> : (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>名称</th><th>前缀</th><th>范围</th><th>状态</th><th>操作</th></tr></thead>
                <tbody>
                  {keys.map((key) => (
                    <tr key={key.id}>
                      <td>{key.name}</td>
                      <td className="mono small">{key.keyPrefix}</td>
                      <td className="small">{key.scopes.join(', ') || '—'}</td>
                      <td>{key.revokedAt ? '已吊销' : '有效'}</td>
                      <td><button onClick={() => void revokeKey(key)} disabled={busy || Boolean(key.revokedAt)}>吊销</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
