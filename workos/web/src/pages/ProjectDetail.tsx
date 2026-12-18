import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, formatDate, formatTime, priorityLabel, projectStatusLabel, statusLabel, type Member, type PageResult, type Project, type Task, type WorkflowState } from '../api'
import { useApp } from '../state'

type ProjectDetailData = Project & { states: WorkflowState[]; members: Member[] }
type Tab = 'list' | 'board' | 'stats'
type Statistics = {
  total: number
  done: number
  overdue: number
  blocked: number
  progress: number
  byStatus: { status: string; total: number }[]
  byPriority: { priority: string; total: number }[]
  byAssignee: { assignee: string; total: number }[]
}

export default function ProjectDetail() {
  const { projectId } = useParams()
  const app = useApp()
  const [project, setProject] = useState<ProjectDetailData | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [stats, setStats] = useState<Statistics | null>(null)
  const [tab, setTab] = useState<Tab>('board')
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState({ title: '', description: '', priority: 'medium', type: 'task', assigneeId: '', dueAt: '' })

  const loadProject = useCallback(async () => {
    if (!projectId) return
    try {
      setProject(await api.get<ProjectDetailData>(`/projects/${projectId}`))
    } catch (cause) {
      setError((cause as Error).message)
    }
  }, [projectId])

  const loadTasks = useCallback(async () => {
    if (!projectId) return
    const query = new URLSearchParams({ projectId, page: '0', size: '100' })
    if (statusFilter) query.set('status', statusFilter)
    if (keyword.trim()) query.set('keyword', keyword.trim())
    try {
      const result = await api.get<PageResult<Task>>(`/tasks?${query.toString()}`)
      setTasks(result.items)
    } catch (cause) {
      setError((cause as Error).message)
    }
  }, [projectId, statusFilter, keyword])

  const loadStats = useCallback(async () => {
    if (!projectId) return
    try {
      setStats(await api.get<Statistics>(`/projects/${projectId}/statistics`))
    } catch {
      setStats(null)
    }
  }, [projectId])

  useEffect(() => {
    void loadProject()
  }, [loadProject])
  useEffect(() => {
    void loadTasks()
  }, [loadTasks])
  useEffect(() => {
    if (tab === 'stats') void loadStats()
  }, [tab, loadStats])

  const states = project?.states ?? []
  const grouped = useMemo(() => {
    const map = new Map<string, Task[]>()
    for (const state of states) map.set(state.code, [])
    for (const task of tasks) {
      const bucket = map.get(task.status)
      if (bucket) bucket.push(task)
      else map.set(task.status, [task])
    }
    return map
  }, [states, tasks])

  const createTask = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!projectId) return
    setError(null)
    try {
      await api.postIdempotent<Task>(`/tasks?projectId=${projectId}`, {
        title: form.title,
        description: form.description || null,
        priority: form.priority,
        type: form.type,
        assigneeId: form.assigneeId || null,
        dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : null,
      })
      setCreating(false)
      setForm({ title: '', description: '', priority: 'medium', type: 'task', assigneeId: '', dueAt: '' })
      app.notify('任务已创建')
      await Promise.all([loadTasks(), loadProject()])
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const moveTask = async (task: Task, status: string) => {
    if (task.status === status) return
    const needsReason = status === 'blocked' || status === 'cancelled'
    const reason = needsReason ? window.prompt(`进入「${statusLabel[status] ?? status}」需要说明原因`) : undefined
    if (needsReason && !reason) return
    setError(null)
    try {
      await api.put<Task>(`/tasks/${task.id}`, { status, reason })
      await loadTasks()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  if (!project) return <div className="boot"><div className="spinner" /> 加载项目…</div>

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="crumb">
            <Link to="/projects">项目</Link> / {project.code}
          </div>
          <h1>
            <span className="swatch" style={{ background: project.color ?? '#2563eb' }} /> {project.name}
          </h1>
          <p className="muted">
            {projectStatusLabel[project.status] ?? project.status} · {formatDate(project.startDate)} → {formatDate(project.endDate)} · {project.members.length} 位成员
          </p>
        </div>
        <button className="primary" onClick={() => setCreating((value) => !value)}>
          新建任务
        </button>
      </header>

      {error && <div className="banner error">{error}</div>}

      {creating && (
        <form className="card form-grid" onSubmit={createTask}>
          <label className="span-2">
            标题
            <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
          </label>
          <label>
            优先级
            <select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>
              {Object.entries(priorityLabel).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            类型
            <select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
              <option value="task">任务</option>
              <option value="bug">缺陷</option>
              <option value="story">需求</option>
              <option value="feature">特性</option>
            </select>
          </label>
          <label>
            负责人
            <select value={form.assigneeId} onChange={(event) => setForm({ ...form, assigneeId: event.target.value })}>
              <option value="">未分配</option>
              {project.members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.nickname}
                </option>
              ))}
            </select>
          </label>
          <label>
            截止时间
            <input type="datetime-local" value={form.dueAt} onChange={(event) => setForm({ ...form, dueAt: event.target.value })} />
          </label>
          <label className="span-2">
            描述
            <textarea rows={2} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </label>
          <div className="span-2 row end">
            <button type="button" className="ghost" onClick={() => setCreating(false)}>
              取消
            </button>
            <button className="primary" type="submit">
              创建任务
            </button>
          </div>
        </form>
      )}

      <div className="toolbar">
        <div className="tabs">
          <button className={tab === 'board' ? 'tab active' : 'tab'} onClick={() => setTab('board')}>
            看板
          </button>
          <button className={tab === 'list' ? 'tab active' : 'tab'} onClick={() => setTab('list')}>
            列表
          </button>
          <button className={tab === 'stats' ? 'tab active' : 'tab'} onClick={() => setTab('stats')}>
            统计
          </button>
        </div>
        <div className="row">
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">全部状态</option>
            {states.map((state) => (
              <option key={state.code} value={state.code}>
                {state.name}
              </option>
            ))}
          </select>
          <input placeholder="搜索任务" value={keyword} onChange={(event) => setKeyword(event.target.value)} />
        </div>
      </div>

      {tab === 'board' && (
        <div className="board">
          {Array.from(grouped.entries()).map(([code, items]) => {
            const state = states.find((item) => item.code === code)
            return (
              <div key={code} className="board-column">
                <header>
                  <span className="state-dot" style={{ background: state?.color ?? '#94a3b8' }} />
                  {state?.name ?? code}
                  <em>{items.length}</em>
                </header>
                <div className="board-body">
                  {items.map((task) => (
                    <article key={task.id} className={task.overdue ? 'task-card overdue' : 'task-card'}>
                      <div className="task-card-head">
                        <span className={`chip priority-${task.priority}`}>{priorityLabel[task.priority] ?? task.priority}</span>
                        <span className="mono small muted">{task.number}</span>
                      </div>
                      <Link to={`/tasks/${task.id}`} className="task-title">
                        {task.title}
                      </Link>
                      <div className="task-card-foot small muted">
                        <span>{task.assigneeName ?? '未分配'}</span>
                        <span>{formatTime(task.dueAt)}</span>
                      </div>
                      <select className="mini" value={task.status} onChange={(event) => void moveTask(task, event.target.value)}>
                        {states.map((item) => (
                          <option key={item.code} value={item.code}>
                            移到「{item.name}」
                          </option>
                        ))}
                      </select>
                    </article>
                  ))}
                  {items.length === 0 && <p className="empty small">暂无任务</p>}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {tab === 'list' && (
        <section className="card">
          <table className="table">
            <thead>
              <tr>
                <th>编号</th>
                <th>标题</th>
                <th>状态</th>
                <th>优先级</th>
                <th>负责人</th>
                <th>截止</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((task) => (
                <tr key={task.id}>
                  <td className="mono">{task.number}</td>
                  <td>
                    <Link to={`/tasks/${task.id}`}>{task.title}</Link>
                    {task.subtaskTotal > 0 && <span className="small muted"> · 子任务 {task.subtaskDone}/{task.subtaskTotal}</span>}
                  </td>
                  <td>
                    <span className={`chip status-${task.status}`}>{statusLabel[task.status] ?? task.status}</span>
                  </td>
                  <td>{priorityLabel[task.priority] ?? task.priority}</td>
                  <td className="muted">{task.assigneeName ?? '未分配'}</td>
                  <td className={task.overdue ? 'danger' : ''}>{formatTime(task.dueAt)}</td>
                </tr>
              ))}
              {tasks.length === 0 && (
                <tr>
                  <td colSpan={6} className="empty">
                    暂无任务
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      {tab === 'stats' && (
        <div className="split">
          <section className="card">
            <h2>概览</h2>
            {stats ? (
              <>
                <div className="stat-grid tight">
                  <div className="stat blue"><span>总任务</span><strong>{stats.total}</strong></div>
                  <div className="stat green"><span>已完成</span><strong>{stats.done}</strong></div>
                  <div className="stat red"><span>逾期</span><strong>{stats.overdue}</strong></div>
                  <div className="stat slate"><span>阻塞</span><strong>{stats.blocked}</strong></div>
                </div>
                <h3>按状态</h3>
                <ul className="list">
                  {stats.byStatus.map((item) => (
                    <li key={item.status}>
                      <span className="dot" />
                      {statusLabel[item.status] ?? item.status}
                      <em className="right">{item.total}</em>
                    </li>
                  ))}
                </ul>
                <h3>按优先级</h3>
                <ul className="list">
                  {stats.byPriority.map((item) => (
                    <li key={item.priority}>
                      <span className="dot" />
                      {priorityLabel[item.priority] ?? item.priority}
                      <em className="right">{item.total}</em>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="empty">暂无统计数据</p>
            )}
          </section>
          <section className="card">
            <h2>成员负载</h2>
            {stats ? (
              <ul className="list">
                {stats.byAssignee.map((item) => (
                  <li key={item.assignee}>
                    <span className="dot" />
                    {item.assignee}
                    <em className="right">{item.total}</em>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty">暂无数据</p>
            )}
            <h2>项目成员</h2>
            <ul className="list">
              {project.members.map((member) => (
                <li key={member.userId}>
                  <div className="avatar small">{member.nickname.slice(0, 1)}</div>
                  <div>
                    <strong>{member.nickname}</strong>
                    <div className="muted small">@{member.username} · {member.roleCode}</div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  )
}
