import { useCallback, useEffect, useState } from 'react'
import { api, formatTime, type PageResult } from '../api'
import { useApp } from '../state'

type Operation = {
  users: { daily_active: number; monthly_active: number; total_users: number; new_users_7d: number }
  organizations: { total: number; active_7d: number }
  projects: { total: number; active_7d: number }
  tasks: { total: number; created_7d: number; completed_7d: number; overdue: number }
  notifications: { total: number; read_count: number; last_7d: number }
  jobs: { total: number; failed: number; pending: number }
  taskTrend: { day: string; created: number; completed: number }[]
}
type AuditLog = {
  id: string
  organization_id?: string
  actor_name?: string
  module?: string
  action: string
  object_type?: string
  result?: string
  ip?: string
  created_at: string
}
type LoginLog = { id: string; username?: string; ip?: string; user_agent?: string; success: boolean; reason?: string; created_at: string }
type Announcement = { id: string; title: string; content?: string; level?: string; status?: string; pinned?: boolean; publishAt?: string }
type Flag = { key?: string; flagKey?: string; name?: string; description?: string; enabled: boolean }
type JobExecution = { id: string; job_name: string; job_key?: string; status: string; attempts: number; max_attempts: number; last_error?: string; finished_at?: string }

type Tab = 'overview' | 'audit' | 'login' | 'announcement' | 'flag' | 'job'

export default function Admin() {
  const app = useApp()
  const [tab, setTab] = useState<Tab>('overview')
  const [operation, setOperation] = useState<Operation | null>(null)
  const [audit, setAudit] = useState<PageResult<AuditLog> | null>(null)
  const [logins, setLogins] = useState<PageResult<LoginLog> | null>(null)
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [flags, setFlags] = useState<Flag[]>([])
  const [jobs, setJobs] = useState<JobExecution[]>([])
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState({ module: '', action: '', result: '' })
  const [form, setForm] = useState({ title: '', content: '', level: 'info', pinned: false })
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      if (tab === 'overview') setOperation(await api.get<Operation>('/operation/dashboard'))
      if (tab === 'audit') {
        const query = new URLSearchParams({ page: String(page), size: '20' })
        if (app.organization) query.set('organizationId', app.organization.id)
        if (filter.module) query.set('module', filter.module)
        if (filter.action) query.set('action', filter.action)
        if (filter.result) query.set('result', filter.result)
        setAudit(await api.get<PageResult<AuditLog>>(`/audit-logs?${query.toString()}`))
      }
      if (tab === 'login') setLogins(await api.get<PageResult<LoginLog>>(`/login-logs?page=${page}&size=20`))
      if (tab === 'announcement') setAnnouncements(await api.get<Announcement[]>('/announcements?publishedOnly=false'))
      if (tab === 'flag') setFlags(await api.get<Flag[]>('/feature-flags'))
      if (tab === 'job') setJobs(await api.get<JobExecution[]>('/job-executions'))
    } catch (cause) {
      setError((cause as Error).message)
    }
  }, [tab, page, filter, app.organization])

  useEffect(() => {
    void load()
  }, [load])

  const createAnnouncement = async (event: React.FormEvent) => {
    event.preventDefault()
    try {
      await api.post('/announcements', form)
      setForm({ title: '', content: '', level: 'info', pinned: false })
      await load()
      app.notify('公告已创建')
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>运营与审计</h1>
          <p className="muted">平台级指标、审计日志、公告与后台任务</p>
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}

      <div className="tabs">
        {([
          ['overview', '运营概览'],
          ['audit', '审计日志'],
          ['login', '登录日志'],
          ['announcement', '公告'],
          ['flag', '功能开关'],
          ['job', '后台任务'],
        ] as [Tab, string][]).map(([key, label]) => (
          <button key={key} className={tab === key ? 'tab active' : 'tab'} onClick={() => { setTab(key); setPage(0) }}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && operation && (
        <>
          <div className="stat-grid">
            <div className="stat blue"><span>今日活跃</span><strong>{operation.users.daily_active}</strong></div>
            <div className="stat indigo"><span>近 30 天活跃</span><strong>{operation.users.monthly_active}</strong></div>
            <div className="stat green"><span>用户总数</span><strong>{operation.users.total_users}</strong></div>
            <div className="stat amber"><span>7 日新增用户</span><strong>{operation.users.new_users_7d}</strong></div>
            <div className="stat blue"><span>组织总数</span><strong>{operation.organizations.total}</strong></div>
            <div className="stat indigo"><span>活跃项目</span><strong>{operation.projects.active_7d}</strong></div>
            <div className="stat green"><span>7 日完成任务</span><strong>{operation.tasks.completed_7d}</strong></div>
            <div className="stat red"><span>逾期任务</span><strong>{operation.tasks.overdue}</strong></div>
            <div className="stat slate"><span>失败任务</span><strong>{operation.jobs.failed}</strong></div>
          </div>
          <section className="card">
            <h2>7 日任务趋势</h2>
            <table className="table">
              <thead><tr><th>日期</th><th>新建</th><th>完成</th></tr></thead>
              <tbody>
                {operation.taskTrend?.map((point) => (
                  <tr key={point.day}><td>{point.day}</td><td>{point.created}</td><td>{point.completed}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}

      {tab === 'audit' && (
        <>
          <div className="card row">
            <input placeholder="模块，如 task" value={filter.module} onChange={(event) => setFilter({ ...filter, module: event.target.value })} />
            <input placeholder="动作前缀，如 task." value={filter.action} onChange={(event) => setFilter({ ...filter, action: event.target.value })} />
            <select value={filter.result} onChange={(event) => setFilter({ ...filter, result: event.target.value })}>
              <option value="">全部结果</option>
              <option value="success">成功</option>
              <option value="failure">失败</option>
            </select>
            <button className="ghost" onClick={() => void load()}>查询</button>
          </div>
          <section className="card">
            <table className="table">
              <thead><tr><th>时间</th><th>操作人</th><th>模块</th><th>动作</th><th>对象</th><th>结果</th><th>IP</th></tr></thead>
              <tbody>
                {audit?.items.map((log) => (
                  <tr key={log.id}>
                    <td className="small">{formatTime(log.created_at)}</td>
                    <td>{log.actor_name ?? '—'}</td>
                    <td className="muted">{log.module ?? '—'}</td>
                    <td className="mono small">{log.action}</td>
                    <td className="muted small">{log.object_type ?? '—'}</td>
                    <td><span className={`chip ${log.result === 'success' ? 'active' : 'blocked'}`}>{log.result ?? '—'}</span></td>
                    <td className="mono small muted">{log.ip ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager page={audit?.page ?? 0} size={audit?.size ?? 20} total={audit?.total ?? 0} onChange={setPage} />
          </section>
        </>
      )}

      {tab === 'login' && (
        <section className="card">
          <table className="table">
            <thead><tr><th>时间</th><th>账号</th><th>结果</th><th>原因</th><th>IP</th></tr></thead>
            <tbody>
              {logins?.items.map((log) => (
                <tr key={log.id}>
                  <td className="small">{formatTime(log.created_at)}</td>
                  <td>{log.username ?? '—'}</td>
                  <td><span className={`chip ${log.success ? 'active' : 'blocked'}`}>{log.success ? '成功' : '失败'}</span></td>
                  <td className="muted small">{log.reason ?? '—'}</td>
                  <td className="mono small muted">{log.ip ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={logins?.page ?? 0} size={logins?.size ?? 20} total={logins?.total ?? 0} onChange={setPage} />
        </section>
      )}

      {tab === 'announcement' && (
        <>
          <form className="card form-grid" onSubmit={createAnnouncement}>
            <label className="span-2">
              标题
              <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
            </label>
            <label>
              级别
              <select value={form.level} onChange={(event) => setForm({ ...form, level: event.target.value })}>
                <option value="info">信息</option>
                <option value="warning">警告</option>
                <option value="critical">紧急</option>
              </select>
            </label>
            <label className="inline">
              <input type="checkbox" checked={form.pinned} onChange={(event) => setForm({ ...form, pinned: event.target.checked })} /> 置顶
            </label>
            <label className="span-2">
              内容
              <textarea rows={3} value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} />
            </label>
            <div className="span-2 row end">
              <button className="primary" type="submit">发布公告</button>
            </div>
          </form>
          <section className="card">
            <ul className="list">
              {announcements.map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>{item.title}</strong>
                    <div className="muted small">{item.level} · {item.status} · {item.pinned ? '置顶' : '普通'}</div>
                  </div>
                  <div className="row right">
                    {item.status === 'published' ? (
                      <button className="ghost small" onClick={async () => { await api.post(`/announcements/${item.id}/withdraw`); await load() }}>撤回</button>
                    ) : (
                      <button className="ghost small" onClick={async () => { await api.post(`/announcements/${item.id}/publish`); await load() }}>发布</button>
                    )}
                  </div>
                </li>
              ))}
              {announcements.length === 0 && <p className="empty small">暂无公告</p>}
            </ul>
          </section>
        </>
      )}

      {tab === 'flag' && (
        <section className="card">
          <ul className="list">
            {flags.map((flag) => {
              const key = flag.key ?? flag.flagKey ?? ''
              return (
                <li key={key}>
                  <div>
                    <strong>{flag.name ?? key}</strong>
                    <div className="muted small">{flag.description ?? key}</div>
                  </div>
                  <label className="inline right">
                    <input
                      type="checkbox"
                      checked={flag.enabled}
                      onChange={async (event) => {
                        await api.put(`/feature-flags/${key}`, { enabled: event.target.checked })
                        await load()
                      }}
                    />
                    {flag.enabled ? '已启用' : '已关闭'}
                  </label>
                </li>
              )
            })}
            {flags.length === 0 && <p className="empty small">暂无开关</p>}
          </ul>
        </section>
      )}

      {tab === 'job' && (
        <section className="card">
          <table className="table">
            <thead><tr><th>任务</th><th>状态</th><th>尝试</th><th>错误</th><th>完成时间</th></tr></thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td>{job.job_name}</td>
                  <td><span className={`chip ${job.status === 'failed' ? 'blocked' : 'active'}`}>{job.status}</span></td>
                  <td>{job.attempts}/{job.max_attempts}</td>
                  <td className="muted small">{job.last_error ?? '—'}</td>
                  <td className="muted small">{formatTime(job.finished_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {jobs.length === 0 && <p className="empty small">暂无执行记录</p>}
        </section>
      )}
    </div>
  )
}

function Pager({ page, size, total, onChange }: { page: number; size: number; total: number; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, size)))
  return (
    <div className="row pager">
      <span className="muted small">共 {total} 条 · 第 {page + 1}/{pages} 页</span>
      <div className="row">
        <button className="ghost small" disabled={page <= 0} onClick={() => onChange(page - 1)}>上一页</button>
        <button className="ghost small" disabled={page + 1 >= pages} onClick={() => onChange(page + 1)}>下一页</button>
      </div>
    </div>
  )
}
