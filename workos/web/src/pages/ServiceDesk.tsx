import { useCallback, useEffect, useState } from 'react'
import { api, RequestError } from '../api'
import { useApp } from '../state'

type Customer = { id: string; name: string; code: string; healthScore?: number }

type Ticket = {
  id: string
  number: string
  title: string
  customerName?: string
  priority: string
  status: string
  assigneeName?: string
  pausedSeconds?: number
}

type TicketPage = { items: Ticket[]; total: number; page: number; size: number }

type Statistics = {
  customers?: number
  activeContracts?: number
  slaPolicies?: number
  sla?: { pending?: number; atRisk?: number; met?: number; breached?: number }
  byStatus?: { key: string; count: number }[]
}

const TICKET_STATUS: Record<string, string> = {
  new: '新建',
  assigned: '已分派',
  in_progress: '处理中',
  waiting_customer: '等待客户',
  waiting_internal: '等待内部',
  resolved: '已解决',
  closed: '已关闭',
  reopened: '已重开',
}

const NEXT_STATUS: Record<string, string[]> = {
  new: ['assigned', 'in_progress', 'cancelled'],
  assigned: ['in_progress', 'waiting_customer', 'waiting_internal'],
  in_progress: ['waiting_customer', 'waiting_internal', 'resolved'],
  waiting_customer: ['in_progress', 'resolved'],
  waiting_internal: ['in_progress', 'resolved'],
  resolved: ['closed', 'reopened'],
  reopened: ['in_progress'],
  closed: [],
  cancelled: [],
}

/**
 * 服务台工作台：客户、工单、SLA 统计与状态流转、满意度关闭。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
export default function ServiceDesk() {
  const app = useApp()
  const orgId = app.organization?.id
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState<Statistics | null>(null)
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [total, setTotal] = useState(0)
  const [customers, setCustomers] = useState<Customer[]>([])
  const [statusFilter, setStatusFilter] = useState('')
  const [form, setForm] = useState({ customerId: '', title: '', description: '', priority: 'medium' })
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState<Ticket | null>(null)
  const [nextStatus, setNextStatus] = useState('')
  const [comment, setComment] = useState('')
  const [score, setScore] = useState(5)
  const [scoreComment, setScoreComment] = useState('')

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
      const query = `?organizationId=${orgId}${statusFilter ? `&status=${statusFilter}` : ''}&page=0&size=20`
      const [page, statistics, customerList] = await Promise.all([
        api.get<TicketPage>(`/tickets${query}`),
        api.get<Statistics>(`/service-desk/statistics?organizationId=${orgId}`),
        api.get<Customer[]>(`/customers?organizationId=${orgId}`),
      ])
      setTickets(page.items ?? [])
      setTotal(page.total ?? 0)
      setStats(statistics)
      setCustomers(customerList ?? [])
      if (!form.customerId && customerList?.length) setForm((prev) => ({ ...prev, customerId: customerList[0].id }))
    } catch (cause) {
      setError(describe(cause))
    } finally {
      setLoading(false)
    }
  }, [orgId, statusFilter])

  useEffect(() => {
    void load()
  }, [load])

  const createTicket = async () => {
    if (!orgId || !form.customerId || !form.title.trim()) return
    setBusy(true)
    try {
      await api.post(`/tickets?organizationId=${orgId}`, {
        customerId: form.customerId,
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        priority: form.priority,
        source: 'console',
        type: 'question',
      })
      setForm({ customerId: form.customerId, title: '', description: '', priority: 'medium' })
      app.notify('工单已创建')
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const changeStatus = async () => {
    if (!orgId || !selected || !nextStatus) return
    setBusy(true)
    try {
      await api.post(`/tickets/${selected.id}/status?organizationId=${orgId}`, {
        status: nextStatus,
        comment: comment.trim() || undefined,
      })
      app.notify(`已流转到 ${TICKET_STATUS[nextStatus] ?? nextStatus}`)
      setNextStatus('')
      setComment('')
      setSelected(null)
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const closeTicket = async () => {
    if (!orgId || !selected) return
    setBusy(true)
    try {
      await api.post(`/tickets/${selected.id}/close?organizationId=${orgId}`, {
        satisfactionScore: score,
        satisfactionComment: scoreComment.trim() || undefined,
      })
      app.notify('工单已关闭并记录满意度')
      setSelected(null)
      setScoreComment('')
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
          <div className="crumb">服务台</div>
          <h1>客户工单与 SLA</h1>
        </div>
        <div className="row">
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">全部状态</option>
            {Object.entries(TICKET_STATUS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <button onClick={() => void load()} disabled={loading}>刷新</button>
        </div>
      </div>

      {error && <div className="banner danger">{error}</div>}

      <div className="stat-grid">
        <div className="stat"><span className="muted small">工单总数</span><strong>{total}</strong></div>
        <div className="stat"><span className="muted small">客户数</span><strong>{stats?.customers ?? 0}</strong></div>
        <div className="stat"><span className="muted small">生效合同</span><strong>{stats?.activeContracts ?? 0}</strong></div>
        <div className="stat"><span className="muted small">SLA 待决</span><strong>{stats?.sla?.pending ?? 0}</strong></div>
        <div className="stat"><span className="muted small">SLA 超时</span><strong>{stats?.sla?.breached ?? 0}</strong></div>
      </div>

      <div className="card">
        <div className="row">
          <strong>新建工单</strong>
          <span className="muted small">按优先级匹配 SLA 策略并计算响应/解决时限</span>
        </div>
        <div className="form-grid">
          <label>
            客户
            <select value={form.customerId} onChange={(event) => setForm({ ...form, customerId: event.target.value })}>
              {customers.length === 0 && <option value="">暂无客户</option>}
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>{customer.name}</option>
              ))}
            </select>
          </label>
          <label>
            标题
            <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="客户反馈的问题" />
          </label>
          <label>
            优先级
            <select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>
              <option value="low">低</option>
              <option value="medium">中</option>
              <option value="high">高</option>
              <option value="urgent">紧急</option>
            </select>
          </label>
          <label>
            描述
            <input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="可选" />
          </label>
        </div>
        <div className="row right">
          <button onClick={() => void createTicket()} disabled={busy || !form.customerId || !form.title.trim()}>创建工单</button>
        </div>
      </div>

      {loading ? (
        <div className="empty"><span className="spinner" /> 正在加载工单…</div>
      ) : tickets.length === 0 ? (
        <div className="empty">当前筛选条件下没有工单</div>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr><th>编号</th><th>标题</th><th>客户</th><th>优先级</th><th>状态</th><th>负责人</th><th>操作</th></tr>
            </thead>
            <tbody>
              {tickets.map((ticket) => (
                <tr key={ticket.id}>
                  <td className="mono">{ticket.number}</td>
                  <td>{ticket.title}</td>
                  <td>{ticket.customerName ?? '—'}</td>
                  <td><span className="tag">{ticket.priority}</span></td>
                  <td><span className="status-in">{TICKET_STATUS[ticket.status] ?? ticket.status}</span></td>
                  <td>{ticket.assigneeName ?? '未分派'}</td>
                  <td>
                    <button
                      onClick={() => {
                        setSelected(ticket)
                        setNextStatus(NEXT_STATUS[ticket.status]?.[0] ?? '')
                        setComment('')
                      }}
                    >
                      处理
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <div className="card">
          <div className="row">
            <strong>{selected.number} · {selected.title}</strong>
            <button className="muted" onClick={() => setSelected(null)}>关闭</button>
          </div>
          <div className="form-grid">
            <label>
              目标状态
              <select value={nextStatus} onChange={(event) => setNextStatus(event.target.value)}>
                {(NEXT_STATUS[selected.status] ?? []).map((value) => (
                  <option key={value} value={value}>{TICKET_STATUS[value] ?? value}</option>
                ))}
              </select>
            </label>
            <label>
              备注
              <input value={comment} onChange={(event) => setComment(event.target.value)} placeholder="阻塞或取消需说明原因" />
            </label>
          </div>
          <div className="row right">
            <button onClick={() => void changeStatus()} disabled={busy || !nextStatus}>提交流转</button>
          </div>
          <div className="form-grid">
            <label>
              满意度评分
              <input type="number" min={1} max={5} value={score} onChange={(event) => setScore(Number(event.target.value))} />
            </label>
            <label>
              满意度说明
              <input value={scoreComment} onChange={(event) => setScoreComment(event.target.value)} placeholder="可选" />
            </label>
          </div>
          <div className="row right">
            <button onClick={() => void closeTicket()} disabled={busy}>关闭工单并记录满意度</button>
          </div>
        </div>
      )}
    </div>
  )
}
