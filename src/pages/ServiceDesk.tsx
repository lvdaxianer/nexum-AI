import { useCallback, useEffect, useState } from 'react'
import {
  api,
  describeError,
  formatTime,
  serviceDeskApi,
  ticketPriorityLabel,
  ticketStatusLabel,
  type DeskContact,
  type DeskCustomer,
  type DeskStatistics,
  type ErrorInfo,
  type Member,
  type PageResult,
  type SlaPolicy,
  type Ticket,
  type TicketDetail,
  type TicketTimelineEntry,
} from '../api'
import { useApp } from '../state'

const TICKET_STATUSES = ['new', 'assigned', 'in_progress', 'waiting_customer', 'waiting_internal', 'resolved', 'closed', 'reopened']
const PRIORITIES = ['low', 'medium', 'high', 'urgent']

export default function ServiceDesk() {
  const app = useApp()
  const orgId = app.organization?.id

  const [stats, setStats] = useState<DeskStatistics | null>(null)
  const [tickets, setTickets] = useState<PageResult<Ticket> | null>(null)
  const [customers, setCustomers] = useState<DeskCustomer[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [slaPolicies, setSlaPolicies] = useState<SlaPolicy[]>([])
  const [contacts, setContacts] = useState<DeskContact[]>([])
  const [contactCustomerId, setContactCustomerId] = useState('')

  const [detail, setDetail] = useState<TicketDetail | null>(null)
  const [timeline, setTimeline] = useState<TicketTimelineEntry[]>([])

  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('')
  const [page, setPage] = useState(0)

  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorInfo | null>(null)

  const [ticketForm, setTicketForm] = useState({ title: '', description: '', customerId: '', priority: 'medium', type: 'question', source: 'portal' })
  const [customerForm, setCustomerForm] = useState({ name: '', code: '', industry: '', healthScore: '80' })
  const [contactForm, setContactForm] = useState({ name: '', email: '', phone: '', title: '' })
  const [slaForm, setSlaForm] = useState({ name: '', priority: 'medium', responseMinutes: '60', resolveMinutes: '480' })
  const [assignee, setAssignee] = useState('')
  const [statusComment, setStatusComment] = useState('')
  const [score, setScore] = useState('5')
  const [scoreComment, setScoreComment] = useState('')

  const load = useCallback(async () => {
    if (!orgId) return
    setLoading(true)
    setError(null)
    try {
      const [stat, ticketPage, customerPage, memberList, policies] = await Promise.all([
        serviceDeskApi.statistics(orgId),
        serviceDeskApi.tickets(orgId, { status, priority, page, size: 20 }),
        serviceDeskApi.customers(orgId, 0, 50),
        api.get<Member[]>(`/organizations/${orgId}/members`),
        serviceDeskApi.slaPolicies(orgId),
      ])
      setStats(stat)
      setTickets(ticketPage)
      setCustomers(customerPage.items)
      setMembers(memberList)
      setSlaPolicies(policies)
    } catch (cause) {
      setError(describeError(cause))
    } finally {
      setLoading(false)
    }
  }, [orgId, status, priority, page])

  useEffect(() => {
    void load()
  }, [load])

  const openTicket = async (id: string) => {
    if (!orgId) return
    try {
      const [info, entries] = await Promise.all([serviceDeskApi.ticketDetail(orgId, id), serviceDeskApi.timeline(orgId, id)])
      setDetail(info)
      setTimeline(entries)
      setAssignee(info.assigneeId ?? '')
      setError(null)
    } catch (cause) {
      setError(describeError(cause))
    }
  }

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      app.notify(success)
      await load()
      if (detail) await openTicket(detail.id)
    } catch (cause) {
      const info = describeError(cause)
      setError(info)
      app.notify(info.permissionDenied ? '权限不足' : info.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const createTicket = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    void run(
      () =>
        serviceDeskApi.createTicket(orgId, {
          title: ticketForm.title,
          description: ticketForm.description,
          customerId: ticketForm.customerId || null,
          priority: ticketForm.priority,
          type: ticketForm.type,
          source: ticketForm.source,
        }),
      '工单已创建',
    )
    setTicketForm({ title: '', description: '', customerId: '', priority: 'medium', type: 'question', source: 'portal' })
  }

  const createCustomer = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    void run(
      () =>
        serviceDeskApi.createCustomer(orgId, {
          name: customerForm.name,
          code: customerForm.code,
          industry: customerForm.industry || null,
          healthScore: Number(customerForm.healthScore),
        }),
      '客户已创建',
    )
    setCustomerForm({ name: '', code: '', industry: '', healthScore: '80' })
  }

  const loadContacts = async (customerId: string) => {
    if (!orgId) return
    setContactCustomerId(customerId)
    try {
      setContacts(await serviceDeskApi.contacts(orgId, customerId))
      setError(null)
    } catch (cause) {
      setError(describeError(cause))
      setContacts([])
    }
  }

  const addContact = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId || !contactCustomerId) return
    void run(
      () =>
        serviceDeskApi.addContact(orgId, contactCustomerId, {
          name: contactForm.name,
          email: contactForm.email || null,
          phone: contactForm.phone || null,
          title: contactForm.title || null,
        }),
      '联系人已添加',
    )
    setContactForm({ name: '', email: '', phone: '', title: '' })
  }

  const createSlaPolicy = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    void run(
      () =>
        serviceDeskApi.createSlaPolicy(orgId, {
          name: slaForm.name,
          priority: slaForm.priority,
          responseMinutes: Number(slaForm.responseMinutes),
          resolveMinutes: Number(slaForm.resolveMinutes),
          enabled: true,
        }),
      'SLA 策略已创建',
    )
    setSlaForm({ name: '', priority: 'medium', responseMinutes: '60', resolveMinutes: '480' })
  }

  const assign = () => {
    if (!orgId || !detail || !assignee) return
    void run(() => serviceDeskApi.assignTicket(orgId, detail.id, { assigneeId: assignee }), '工单已分配')
  }

  const changeStatus = (target: string) => {
    if (!orgId || !detail) return
    void run(() => serviceDeskApi.changeTicketStatus(orgId, detail.id, { status: target, comment: statusComment || undefined }), `状态已变更为${ticketStatusLabel[target] ?? target}`)
  }

  const closeTicket = () => {
    if (!orgId || !detail) return
    void run(
      () => serviceDeskApi.closeTicket(orgId, detail.id, { satisfactionScore: Number(score), satisfactionComment: scoreComment || undefined }),
      '工单已关闭并记录满意度',
    )
  }

  if (!orgId) return <div className="empty">请先创建或加入组织。</div>

  const totalPages = tickets ? Math.max(1, Math.ceil(tickets.total / (tickets.size || 20))) : 1

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>客户服务台</h1>
          <p className="muted">工单流转、SLA 计时、客户与满意度闭环</p>
        </div>
        <div className="row">
          <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(0) }} aria-label="按状态过滤工单">
            <option value="">全部状态</option>
            {TICKET_STATUSES.map((item) => (
              <option key={item} value={item}>
                {ticketStatusLabel[item]}
              </option>
            ))}
          </select>
          <select value={priority} onChange={(event) => { setPriority(event.target.value); setPage(0) }} aria-label="按优先级过滤工单">
            <option value="">全部优先级</option>
            {PRIORITIES.map((item) => (
              <option key={item} value={item}>
                {ticketPriorityLabel[item]}
              </option>
            ))}
          </select>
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

      <div className="stat-grid">
        <div className="stat blue">
          <span>工单总数</span>
          <strong>{stats?.total ?? '—'}</strong>
        </div>
        <div className="stat amber">
          <span>未结工单</span>
          <strong>{stats?.open ?? '—'}</strong>
        </div>
        <div className="stat indigo">
          <span>等待中</span>
          <strong>{stats?.waiting ?? '—'}</strong>
        </div>
        <div className="stat green">
          <span>已解决 / 已关闭</span>
          <strong>
            {stats ? `${stats.resolved} / ${stats.closed}` : '—'}
          </strong>
        </div>
        <div className="stat slate">
          <span>平均首响（分钟）</span>
          <strong>{stats?.avgFirstResponseMinutes == null ? '—' : stats.avgFirstResponseMinutes.toFixed(1)}</strong>
        </div>
        <div className="stat slate">
          <span>平均满意度</span>
          <strong>{stats?.avgSatisfactionScore == null ? '—' : stats.avgSatisfactionScore.toFixed(2)}</strong>
        </div>
      </div>

      <section className="card">
        <div className="row spread">
          <h2>工单列表</h2>
          <span className="muted small">
            SLA 待响应 {stats?.sla?.pending ?? 0} · 超期风险 {stats?.sla?.atRisk ?? 0} · 违约 {stats?.sla?.breached ?? 0}
          </span>
        </div>
        {loading ? (
          <div className="empty">
            <span className="spinner" /> 正在加载工单…
          </div>
        ) : !tickets || tickets.items.length === 0 ? (
          <div className="empty">当前筛选条件下没有工单。</div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>编号</th>
                    <th>标题</th>
                    <th>客户</th>
                    <th>优先级</th>
                    <th>状态</th>
                    <th>负责人</th>
                    <th>创建时间</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {tickets.items.map((ticket) => (
                    <tr key={ticket.id}>
                      <td className="mono">{ticket.number}</td>
                      <td>{ticket.title}</td>
                      <td>{ticket.customerName ?? '—'}</td>
                      <td>
                        <em className={`chip priority-${ticket.priority}`}>{ticketPriorityLabel[ticket.priority] ?? ticket.priority}</em>
                      </td>
                      <td>{ticketStatusLabel[ticket.status] ?? ticket.status}</td>
                      <td>{ticket.assigneeName ?? '未分配'}</td>
                      <td className="small muted">{formatTime(ticket.createdAt)}</td>
                      <td>
                        <button className="mini" onClick={() => void openTicket(ticket.id)}>
                          打开
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row pager">
              <button className="mini" disabled={page <= 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>
                上一页
              </button>
              <span className="muted small">
                第 {page + 1} / {totalPages} 页 · 共 {tickets.total} 条
              </span>
              <button className="mini" disabled={page + 1 >= totalPages} onClick={() => setPage((value) => value + 1)}>
                下一页
              </button>
            </div>
          </>
        )}
      </section>

      {detail && (
        <section className="card">
          <div className="row spread">
            <h2>
              {detail.number} · {detail.title}
            </h2>
            <div className="row">
              <em className="chip">{ticketStatusLabel[detail.status] ?? detail.status}</em>
              <button className="ghost mini" onClick={() => { setDetail(null); setTimeline([]) }}>
                收起
              </button>
            </div>
          </div>
          <p className="muted small">
            客户 {detail.customerName ?? '—'} · 负责人 {detail.assigneeName ?? '未分配'} · 来源 {detail.source ?? '—'} · 暂停 {detail.satisfactionScore ?? '—'} 分满意度
          </p>
          {detail.description && <p>{detail.description}</p>}

          <h3>状态流转</h3>
          {(detail.nextStatuses ?? []).length === 0 ? (
            <div className="empty">当前状态没有可用的后续流转。</div>
          ) : (
            <div className="row">
              <input placeholder="流转备注（可选）" value={statusComment} onChange={(event) => setStatusComment(event.target.value)} />
              {(detail.nextStatuses ?? []).map((target) => (
                <button key={target} disabled={busy} onClick={() => changeStatus(target)}>
                  → {ticketStatusLabel[target] ?? target}
                </button>
              ))}
            </div>
          )}

          <h3>分配负责人</h3>
          <div className="row">
            <select value={assignee} onChange={(event) => setAssignee(event.target.value)} aria-label="选择负责人">
              <option value="">选择成员</option>
              {members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.nickname}
                </option>
              ))}
            </select>
            <button disabled={busy || !assignee} onClick={assign}>
              分配
            </button>
          </div>

          {detail.status === 'resolved' && (
            <>
              <h3>关闭并打分</h3>
              <div className="row">
                <select value={score} onChange={(event) => setScore(event.target.value)} aria-label="满意度评分">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <option key={value} value={value}>
                      {value} 分
                    </option>
                  ))}
                </select>
                <input placeholder="满意度评价（可选）" value={scoreComment} onChange={(event) => setScoreComment(event.target.value)} />
                <button className="primary" disabled={busy} onClick={closeTicket}>
                  关闭工单
                </button>
              </div>
            </>
          )}

          <h3>时间线</h3>
          {timeline.length === 0 ? (
            <div className="empty">暂无时间线记录。</div>
          ) : (
            <ul className="list">
              {timeline.map((entry, index) => (
                <li key={`${entry.kind}-${index}`}>
                  <span className="dot" />
                  <span>
                    {entry.kind === 'sla' ? `SLA ${entry.action ?? ''} · ${entry.state ?? ''}` : entry.action ?? '审计事件'}
                    {entry.detail ? ` · ${entry.detail}` : ''}
                    <em className="muted small"> {formatTime(entry.at)}</em>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <h3>SLA 事件</h3>
          {(detail.slaEvents ?? []).length === 0 ? (
            <div className="empty">暂无 SLA 事件。</div>
          ) : (
            <ul className="list">
              {(detail.slaEvents ?? []).map((event) => (
                <li key={event.id}>
                  <span className="dot" />
                  {event.kind} · {event.state} · 截止 {formatTime(event.dueAt)}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="split">
        <form className="card form" onSubmit={createTicket}>
          <h2>新建工单</h2>
          <input placeholder="工单标题" value={ticketForm.title} onChange={(event) => setTicketForm({ ...ticketForm, title: event.target.value })} required />
          <textarea placeholder="问题描述" value={ticketForm.description} onChange={(event) => setTicketForm({ ...ticketForm, description: event.target.value })} />
          <div className="row">
            <select value={ticketForm.customerId} onChange={(event) => setTicketForm({ ...ticketForm, customerId: event.target.value })} aria-label="选择客户">
              <option value="">不关联客户</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>
            <select value={ticketForm.priority} onChange={(event) => setTicketForm({ ...ticketForm, priority: event.target.value })} aria-label="选择优先级">
              {PRIORITIES.map((item) => (
                <option key={item} value={item}>
                  {ticketPriorityLabel[item]}
                </option>
              ))}
            </select>
          </div>
          <div className="row">
            <input placeholder="类型，例如 question" value={ticketForm.type} onChange={(event) => setTicketForm({ ...ticketForm, type: event.target.value })} />
            <input placeholder="来源，例如 portal" value={ticketForm.source} onChange={(event) => setTicketForm({ ...ticketForm, source: event.target.value })} />
          </div>
          <button className="primary" type="submit" disabled={busy}>
            提交工单
          </button>
        </form>

        <form className="card form" onSubmit={createCustomer}>
          <h2>新建客户</h2>
          <input placeholder="客户名称" value={customerForm.name} onChange={(event) => setCustomerForm({ ...customerForm, name: event.target.value })} required />
          <input placeholder="客户编码" value={customerForm.code} onChange={(event) => setCustomerForm({ ...customerForm, code: event.target.value })} required />
          <div className="row">
            <input placeholder="行业" value={customerForm.industry} onChange={(event) => setCustomerForm({ ...customerForm, industry: event.target.value })} />
            <input type="number" min="0" max="100" placeholder="健康分" value={customerForm.healthScore} onChange={(event) => setCustomerForm({ ...customerForm, healthScore: event.target.value })} />
          </div>
          <button className="primary" type="submit" disabled={busy}>
            创建客户
          </button>
        </form>
      </div>

      <div className="split">
        <section className="card">
          <h2>客户与联系人（{customers.length}）</h2>
          {customers.length === 0 ? (
            <div className="empty">还没有客户。</div>
          ) : (
            <ul className="list">
              {customers.map((customer) => (
                <li key={customer.id}>
                  <button className="list-item" onClick={() => void loadContacts(customer.id)}>
                    <span>
                      {customer.name}
                      <em className="chip">{customer.status}</em>
                    </span>
                    <span className="muted small">
                      工单 {customer.ticketCount} · 健康分 {customer.healthScore ?? '—'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {contactCustomerId && (
            <>
              <h3>联系人</h3>
              {contacts.length === 0 ? (
                <div className="empty">该客户还没有联系人。</div>
              ) : (
                <ul className="list">
                  {contacts.map((contact) => (
                    <li key={contact.id}>
                      <span className="dot" />
                      {contact.name} <span className="muted small">{contact.email ?? contact.phone ?? ''}</span>
                    </li>
                  ))}
                </ul>
              )}
              <form className="form" onSubmit={addContact}>
                <div className="row">
                  <input placeholder="姓名" value={contactForm.name} onChange={(event) => setContactForm({ ...contactForm, name: event.target.value })} required />
                  <input placeholder="邮箱" value={contactForm.email} onChange={(event) => setContactForm({ ...contactForm, email: event.target.value })} />
                </div>
                <div className="row">
                  <input placeholder="电话" value={contactForm.phone} onChange={(event) => setContactForm({ ...contactForm, phone: event.target.value })} />
                  <input placeholder="职位" value={contactForm.title} onChange={(event) => setContactForm({ ...contactForm, title: event.target.value })} />
                </div>
                <button type="submit" disabled={busy}>
                  添加联系人
                </button>
              </form>
            </>
          )}
        </section>

        <section className="card">
          <h2>响应策略（{slaPolicies.length}）</h2>
          {slaPolicies.length === 0 ? (
            <div className="empty">还没有 SLA 策略。</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>名称</th>
                  <th>优先级</th>
                  <th>响应 / 解决（分钟）</th>
                  <th>启用</th>
                </tr>
              </thead>
              <tbody>
                {slaPolicies.map((policy) => (
                  <tr key={policy.id}>
                    <td>{policy.name}</td>
                    <td>{ticketPriorityLabel[policy.priority] ?? policy.priority}</td>
                    <td>
                      {policy.responseMinutes} / {policy.resolveMinutes}
                    </td>
                    <td>{policy.enabled ? '是' : '否'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <form className="form" onSubmit={createSlaPolicy}>
            <h3>新建策略</h3>
            <input placeholder="策略名称" value={slaForm.name} onChange={(event) => setSlaForm({ ...slaForm, name: event.target.value })} required />
            <div className="row">
              <select value={slaForm.priority} onChange={(event) => setSlaForm({ ...slaForm, priority: event.target.value })} aria-label="策略优先级">
                {PRIORITIES.map((item) => (
                  <option key={item} value={item}>
                    {ticketPriorityLabel[item]}
                  </option>
                ))}
              </select>
              <input type="number" min="1" value={slaForm.responseMinutes} onChange={(event) => setSlaForm({ ...slaForm, responseMinutes: event.target.value })} aria-label="响应分钟" />
              <input type="number" min="1" value={slaForm.resolveMinutes} onChange={(event) => setSlaForm({ ...slaForm, resolveMinutes: event.target.value })} aria-label="解决分钟" />
            </div>
            <button className="primary" type="submit" disabled={busy}>
              创建策略
            </button>
          </form>
        </section>
      </div>
    </div>
  )
}
