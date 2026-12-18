import { useCallback, useEffect, useState } from 'react'
import {
  deliveryStatusLabel,
  describeError,
  formatTime,
  integrationApi,
  type ApiKey,
  type DeadLetterEvent,
  type ErrorInfo,
  type IntegrationStatistics,
  type OAuthApplication,
  type PageResult,
  type WebhookDelivery,
  type WebhookSubscription,
} from '../api'
import { useApp } from '../state'

type Tab = 'oauth' | 'keys' | 'webhooks' | 'deliveries' | 'deadLetters'

const DELIVERY_STATUSES = ['pending', 'retrying', 'success', 'failed', 'dead_letter']
const SUBSCRIPTION_STATUSES = ['active', 'paused', 'disabled']

export default function IntegrationCenter() {
  const app = useApp()
  const orgId = app.organization?.id

  const [stats, setStats] = useState<IntegrationStatistics | null>(null)
  const [applications, setApplications] = useState<OAuthApplication[]>([])
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([])
  const [subscriptions, setSubscriptions] = useState<WebhookSubscription[]>([])
  const [deliveries, setDeliveries] = useState<PageResult<WebhookDelivery> | null>(null)
  const [deadLetters, setDeadLetters] = useState<DeadLetterEvent[]>([])

  const [tab, setTab] = useState<Tab>('oauth')
  const [deliveryStatus, setDeliveryStatus] = useState('')
  const [deliverySubscription, setDeliverySubscription] = useState('')
  const [deliveryPage, setDeliveryPage] = useState(0)
  const [replayedFilter, setReplayedFilter] = useState('')

  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorInfo | null>(null)
  const [secret, setSecret] = useState<{ label: string; value: string; hint: string } | null>(null)

  const [appForm, setAppForm] = useState({ name: '', scopes: 'openid', redirectUris: '' })
  const [keyForm, setKeyForm] = useState({ name: '', scopes: 'read' })
  const [subForm, setSubForm] = useState({ name: '', targetUrl: '', eventTypes: 'task.created', timeoutMs: '5000', maxAttempts: '5' })

  const load = useCallback(async () => {
    if (!orgId) return
    setLoading(true)
    setError(null)
    try {
      const [stat, appList, keyList, subList, deadList] = await Promise.all([
        integrationApi.statistics(orgId),
        integrationApi.applications(orgId),
        integrationApi.apiKeys(orgId),
        integrationApi.subscriptions(orgId),
        integrationApi.deadLetters(orgId, replayedFilter === '' ? undefined : replayedFilter === 'replayed'),
      ])
      setStats(stat)
      setApplications(appList)
      setApiKeys(keyList)
      setSubscriptions(subList)
      setDeadLetters(deadList)
    } catch (cause) {
      setError(describeError(cause))
    } finally {
      setLoading(false)
    }
  }, [orgId, replayedFilter])

  const loadDeliveries = useCallback(async () => {
    if (!orgId) return
    try {
      setDeliveries(
        await integrationApi.deliveries(orgId, {
          status: deliveryStatus,
          subscriptionId: deliverySubscription,
          page: deliveryPage,
          size: 20,
        }),
      )
      setError(null)
    } catch (cause) {
      setError(describeError(cause))
    }
  }, [orgId, deliveryStatus, deliverySubscription, deliveryPage])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    void loadDeliveries()
  }, [loadDeliveries])

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      app.notify(success)
      await load()
      await loadDeliveries()
    } catch (cause) {
      const info = describeError(cause)
      setError(info)
      app.notify(info.permissionDenied ? '权限不足' : info.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const splitCsv = (value: string) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)

  const createApplication = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    setBusy(true)
    setError(null)
    integrationApi
      .createApplication(orgId, { name: appForm.name, scopes: splitCsv(appForm.scopes), redirectUris: splitCsv(appForm.redirectUris) })
      .then(async (created) => {
        if (created.clientSecret) {
          setSecret({ label: `OAuth 应用 ${created.name} 的 clientSecret`, value: created.clientSecret, hint: '该密钥仅显示一次，关闭后无法再次获取；如遗失请轮换密钥。' })
        }
        app.notify('OAuth 应用已创建')
        setAppForm({ name: '', scopes: 'openid', redirectUris: '' })
        await load()
      })
      .catch((cause) => {
        const info = describeError(cause)
        setError(info)
        app.notify(info.permissionDenied ? '权限不足' : info.message, 'error')
      })
      .finally(() => setBusy(false))
  }

  const rotateSecret = (application: OAuthApplication) => {
    if (!orgId) return
    setBusy(true)
    setError(null)
    integrationApi
      .rotateSecret(orgId, application.id)
      .then(async (rotated) => {
        if (rotated.clientSecret) {
          setSecret({ label: `OAuth 应用 ${rotated.name} 的新 clientSecret`, value: rotated.clientSecret, hint: '旧密钥已立即失效；新密钥仅显示一次。' })
        }
        app.notify('密钥已轮换')
        await load()
      })
      .catch((cause) => {
        const info = describeError(cause)
        setError(info)
        app.notify(info.permissionDenied ? '权限不足' : info.message, 'error')
      })
      .finally(() => setBusy(false))
  }

  const createApiKey = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    setBusy(true)
    setError(null)
    integrationApi
      .createApiKey(orgId, { name: keyForm.name, scopes: splitCsv(keyForm.scopes) })
      .then(async (created) => {
        if (created.key) {
          setSecret({ label: `API Key ${created.name} 的明文密钥`, value: created.key, hint: '该密钥仅显示一次，关闭后无法再次获取；列表只保留前缀。' })
        }
        app.notify('API Key 已创建')
        setKeyForm({ name: '', scopes: 'read' })
        await load()
      })
      .catch((cause) => {
        const info = describeError(cause)
        setError(info)
        app.notify(info.permissionDenied ? '权限不足' : info.message, 'error')
      })
      .finally(() => setBusy(false))
  }

  const revokeApiKey = (key: ApiKey) => {
    if (!orgId) return
    void run(() => integrationApi.revokeApiKey(orgId, key.id), `已撤销 ${key.name}`)
  }

  const createSubscription = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    setBusy(true)
    setError(null)
    integrationApi
      .createSubscription(orgId, {
        name: subForm.name,
        targetUrl: subForm.targetUrl,
        eventTypes: splitCsv(subForm.eventTypes),
        timeoutMs: Number(subForm.timeoutMs),
        maxAttempts: Number(subForm.maxAttempts),
      })
      .then(async (created) => {
        if (created.secret) {
          setSecret({ label: `Webhook 订阅 ${created.name} 的签名密钥`, value: created.secret, hint: '该密钥仅显示一次，用于校验回调签名；关闭后无法再次获取。' })
        }
        app.notify('Webhook 订阅已创建')
        setSubForm({ name: '', targetUrl: '', eventTypes: 'task.created', timeoutMs: '5000', maxAttempts: '5' })
        await load()
      })
      .catch((cause) => {
        const info = describeError(cause)
        setError(info)
        app.notify(info.permissionDenied ? '权限不足' : info.message, 'error')
      })
      .finally(() => setBusy(false))
  }

  const updateSubscriptionStatus = (subscription: WebhookSubscription, status: string) => {
    if (!orgId) return
    void run(() => integrationApi.updateSubscription(orgId, subscription.id, { status }), `订阅已切换为 ${status}`)
  }

  const deleteSubscription = (subscription: WebhookSubscription) => {
    if (!orgId) return
    void run(() => integrationApi.deleteSubscription(orgId, subscription.id), `已删除订阅 ${subscription.name}`)
  }

  const retryDelivery = (delivery: WebhookDelivery) => {
    if (!orgId) return
    void run(() => integrationApi.retryDelivery(orgId, delivery.id), '投递已重新排队')
  }

  const replayDeadLetter = (dead: DeadLetterEvent) => {
    if (!orgId) return
    void run(() => integrationApi.replayDeadLetter(orgId, dead.id), '死信已重放')
  }

  if (!orgId) return <div className="empty">请先创建或加入组织。</div>

  const deliveryPages = deliveries ? Math.max(1, Math.ceil(deliveries.total / (deliveries.size || 20))) : 1

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>集成中心</h1>
          <p className="muted">OAuth 应用、API Key、Webhook 订阅与投递运维</p>
        </div>
        <div className="row">
          <button onClick={() => void load()} disabled={loading}>
            {loading ? '加载中…' : '刷新'}
          </button>
        </div>
      </header>

      {error && (
        <div className="banner error">
          {error.permissionDenied ? '权限不足：当前账号缺少该操作所需权限。' : `[${error.code}] ${error.message}`}
        </div>
      )}

      {secret && (
        <div className="secret-box">
          <strong>{secret.label}（仅显示一次）</strong>
          <code>{secret.value}</code>
          <p className="small muted">{secret.hint}</p>
          <div className="row end">
            <button className="mini" onClick={() => setSecret(null)}>
              我已保存，关闭
            </button>
          </div>
        </div>
      )}

      <div className="stat-grid">
        <div className="stat blue">
          <span>OAuth 应用</span>
          <strong>{stats?.applications ?? '—'}</strong>
        </div>
        <div className="stat indigo">
          <span>有效 API Key</span>
          <strong>{stats?.activeApiKeys ?? '—'}</strong>
        </div>
        <div className="stat green">
          <span>Webhook 订阅（活跃）</span>
          <strong>{stats ? `${stats.subscriptions}（${stats.activeSubscriptions}）` : '—'}</strong>
        </div>
        <div className="stat slate">
          <span>7 天投递 / 成功率</span>
          <strong>{stats ? `${stats.deliveries7d} / ${stats.successRate7d}%` : '—'}</strong>
        </div>
        <div className="stat amber">
          <span>待重试投递</span>
          <strong>{stats?.pendingRetries ?? '—'}</strong>
        </div>
        <div className="stat red">
          <span>未处理死信</span>
          <strong>{stats?.openDeadLetters ?? '—'}</strong>
        </div>
      </div>

      <div className="tabs">
        {(
          [
            ['oauth', 'OAuth 应用'],
            ['keys', 'API Key'],
            ['webhooks', 'Webhook 订阅'],
            ['deliveries', '投递记录'],
            ['deadLetters', '死信队列'],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button key={key} className={tab === key ? 'tab active' : 'tab'} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'oauth' && (
        <div className="split">
          <section className="card">
            <h2>应用列表（{applications.length}）</h2>
            {loading ? (
              <div className="empty">
                <span className="spinner" /> 正在加载…
              </div>
            ) : applications.length === 0 ? (
              <div className="empty">还没有 OAuth 应用。</div>
            ) : (
              <ul className="list">
                {applications.map((application) => (
                  <li key={application.id} className="stack">
                    <div className="row spread">
                      <span>
                        {application.name} <em className="chip">{application.status}</em>
                      </span>
                      <button className="mini" disabled={busy} onClick={() => rotateSecret(application)}>
                        轮换密钥
                      </button>
                    </div>
                    <span className="mono small">clientId: {application.clientId}</span>
                    <span className="small muted">
                      scopes: {application.scopes.join(', ') || '—'} · redirect: {application.redirectUris.join(', ') || '—'} · 轮换于 {formatTime(application.lastRotatedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <form className="card form" onSubmit={createApplication}>
            <h2>新建 OAuth 应用</h2>
            <input placeholder="应用名称" value={appForm.name} onChange={(event) => setAppForm({ ...appForm, name: event.target.value })} required />
            <input placeholder="scopes（逗号分隔）" value={appForm.scopes} onChange={(event) => setAppForm({ ...appForm, scopes: event.target.value })} />
            <input placeholder="redirectUris（逗号分隔）" value={appForm.redirectUris} onChange={(event) => setAppForm({ ...appForm, redirectUris: event.target.value })} />
            <button className="primary" type="submit" disabled={busy}>
              创建应用
            </button>
            <p className="muted small">clientSecret 只在创建/轮换响应中返回一次。</p>
          </form>
        </div>
      )}

      {tab === 'keys' && (
        <div className="split">
          <section className="card">
            <h2>API Key（{apiKeys.length}）</h2>
            {apiKeys.length === 0 ? (
              <div className="empty">还没有 API Key。</div>
            ) : (
              <div className="table-scroll">
                <table className="table">
                  <thead>
                    <tr>
                      <th>名称</th>
                      <th>前缀</th>
                      <th>scopes</th>
                      <th>最近使用</th>
                      <th>状态</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {apiKeys.map((key) => (
                      <tr key={key.id}>
                        <td>{key.name}</td>
                        <td className="mono small">{key.keyPrefix}…</td>
                        <td className="small">{key.scopes.join(', ') || '—'}</td>
                        <td className="small muted">{formatTime(key.lastUsedAt)}</td>
                        <td>{key.revokedAt ? <em className="chip cancelled">已撤销</em> : <em className="chip active">有效</em>}</td>
                        <td>
                          <button className="mini" disabled={busy || Boolean(key.revokedAt)} onClick={() => revokeApiKey(key)}>
                            撤销
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <form className="card form" onSubmit={createApiKey}>
            <h2>新建 API Key</h2>
            <input placeholder="Key 名称" value={keyForm.name} onChange={(event) => setKeyForm({ ...keyForm, name: event.target.value })} required />
            <input placeholder="scopes（逗号分隔）" value={keyForm.scopes} onChange={(event) => setKeyForm({ ...keyForm, scopes: event.target.value })} />
            <button className="primary" type="submit" disabled={busy}>
              创建 Key
            </button>
            <p className="muted small">明文 key 只在创建响应中返回一次，列表仅保留前缀。</p>
          </form>
        </div>
      )}

      {tab === 'webhooks' && (
        <div className="split">
          <section className="card">
            <h2>订阅列表（{subscriptions.length}）</h2>
            {subscriptions.length === 0 ? (
              <div className="empty">还没有 Webhook 订阅。</div>
            ) : (
              <ul className="list">
                {subscriptions.map((subscription) => (
                  <li key={subscription.id} className="stack">
                    <div className="row spread">
                      <span>
                        {subscription.name} <em className="chip">{subscription.status}</em>
                      </span>
                      <div className="row">
                        {SUBSCRIPTION_STATUSES.filter((item) => item !== subscription.status).map((item) => (
                          <button key={item} className="mini" disabled={busy} onClick={() => updateSubscriptionStatus(subscription, item)}>
                            改为 {item}
                          </button>
                        ))}
                        <button className="mini" disabled={busy} onClick={() => deleteSubscription(subscription)}>
                          删除
                        </button>
                      </div>
                    </div>
                    <span className="mono small">{subscription.targetUrl}</span>
                    <span className="small muted">
                      事件 {subscription.eventTypes.join(', ') || '—'} · 超时 {subscription.timeoutMs}ms · 最大重试 {subscription.maxAttempts} · 投递 {subscription.deliveryCount} · 连续失败 {subscription.consecutiveFailures}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <form className="card form" onSubmit={createSubscription}>
            <h2>新建订阅</h2>
            <input placeholder="订阅名称" value={subForm.name} onChange={(event) => setSubForm({ ...subForm, name: event.target.value })} required />
            <input placeholder="回调地址 https://…" value={subForm.targetUrl} onChange={(event) => setSubForm({ ...subForm, targetUrl: event.target.value })} required />
            <input placeholder="eventTypes（逗号分隔）" value={subForm.eventTypes} onChange={(event) => setSubForm({ ...subForm, eventTypes: event.target.value })} />
            <div className="row">
              <input type="number" min="100" max="30000" value={subForm.timeoutMs} onChange={(event) => setSubForm({ ...subForm, timeoutMs: event.target.value })} aria-label="超时毫秒" />
              <input type="number" min="1" max="20" value={subForm.maxAttempts} onChange={(event) => setSubForm({ ...subForm, maxAttempts: event.target.value })} aria-label="最大重试次数" />
            </div>
            <button className="primary" type="submit" disabled={busy}>
              创建订阅
            </button>
            <p className="muted small">签名 secret 只在创建响应中返回一次。</p>
          </form>
        </div>
      )}

      {tab === 'deliveries' && (
        <section className="card">
          <div className="row spread">
            <h2>投递记录</h2>
            <div className="row">
              <select
                value={deliverySubscription}
                onChange={(event) => { setDeliverySubscription(event.target.value); setDeliveryPage(0) }}
                aria-label="按订阅过滤"
              >
                <option value="">全部订阅</option>
                {subscriptions.map((subscription) => (
                  <option key={subscription.id} value={subscription.id}>
                    {subscription.name}
                  </option>
                ))}
              </select>
              <select value={deliveryStatus} onChange={(event) => { setDeliveryStatus(event.target.value); setDeliveryPage(0) }} aria-label="按投递状态过滤">
                <option value="">全部状态</option>
                {DELIVERY_STATUSES.map((item) => (
                  <option key={item} value={item}>
                    {deliveryStatusLabel[item] ?? item}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {!deliveries || deliveries.items.length === 0 ? (
            <div className="empty">当前筛选条件下没有投递记录。</div>
          ) : (
            <>
              <div className="table-scroll">
                <table className="table">
                  <thead>
                    <tr>
                      <th>事件</th>
                      <th>订阅</th>
                      <th>状态</th>
                      <th>尝试</th>
                      <th>响应</th>
                      <th>耗时</th>
                      <th>创建时间</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {deliveries.items.map((delivery) => (
                      <tr key={delivery.id}>
                        <td>
                          {delivery.eventType}
                          <div className="mono small muted">{delivery.eventId}</div>
                        </td>
                        <td>{delivery.subscriptionName ?? '—'}</td>
                        <td>{deliveryStatusLabel[delivery.status] ?? delivery.status}</td>
                        <td>{delivery.attempts}</td>
                        <td>
                          {delivery.responseStatus ?? '—'}
                          {delivery.lastError && <div className="small danger">{delivery.lastError}</div>}
                        </td>
                        <td className="small muted">{delivery.durationMs == null ? '—' : `${delivery.durationMs}ms`}</td>
                        <td className="small muted">{formatTime(delivery.createdAt)}</td>
                        <td>
                          <button className="mini" disabled={busy} onClick={() => retryDelivery(delivery)}>
                            重试
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="row pager">
                <button className="mini" disabled={deliveryPage <= 0} onClick={() => setDeliveryPage((value) => Math.max(0, value - 1))}>
                  上一页
                </button>
                <span className="muted small">
                  第 {deliveryPage + 1} / {deliveryPages} 页 · 共 {deliveries.total} 条
                </span>
                <button className="mini" disabled={deliveryPage + 1 >= deliveryPages} onClick={() => setDeliveryPage((value) => value + 1)}>
                  下一页
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {tab === 'deadLetters' && (
        <section className="card">
          <div className="row spread">
            <h2>死信队列（{deadLetters.length}）</h2>
            <select value={replayedFilter} onChange={(event) => setReplayedFilter(event.target.value)} aria-label="按重放状态过滤">
              <option value="">全部</option>
              <option value="open">未重放</option>
              <option value="replayed">已重放</option>
            </select>
          </div>
          {deadLetters.length === 0 ? (
            <div className="empty">没有符合条件的死信事件。</div>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>事件</th>
                    <th>订阅</th>
                    <th>原因</th>
                    <th>重放状态</th>
                    <th>发生时间</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {deadLetters.map((dead) => (
                    <tr key={dead.id}>
                      <td>
                        {dead.eventType}
                        <div className="mono small muted">{dead.eventId}</div>
                      </td>
                      <td>{dead.subscriptionName ?? '—'}</td>
                      <td className="small danger">{dead.reason ?? '—'}</td>
                      <td>{dead.replayedAt ? `已重放 ${formatTime(dead.replayedAt)}` : '未重放'}</td>
                      <td className="small muted">{formatTime(dead.createdAt)}</td>
                      <td>
                        <button className="mini" disabled={busy || Boolean(dead.replayedAt)} onClick={() => replayDeadLetter(dead)}>
                          重放
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
