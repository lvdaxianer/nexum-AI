import { useCallback, useEffect, useState } from 'react'
import { api, type PageResult, type Project } from '../api'
import { useApp } from '../state'

type Worklog = {
  id: string
  projectId: string
  projectName: string
  userId: string
  userName: string
  workDate: string
  minutes: number
  description?: string
  status: string
  isReversal: boolean
}

type CapacityMember = {
  userId: string
  userName: string
  capacityMinutes: number
  allocatedMinutes: number
  utilization: number
  overloaded: boolean
}

type Capacity = { from: string; to: string; members: CapacityMember[]; overloadedCount: number }
type Cost = { minutes: number; hours: number; cost: number; currency: string }

const STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  submitted: '已提交',
  approved: '已批准',
  rejected: '已驳回',
  reversed: '已冲销',
}

export default function Resources() {
  const app = useApp()
  const orgId = app.organization?.id
  const [projects, setProjects] = useState<Project[]>([])
  const [logs, setLogs] = useState<Worklog[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({ projectId: '', workDate: '', minutes: '60', description: '' })
  const [capacity, setCapacity] = useState<Capacity | null>(null)
  const [cost, setCost] = useState<Cost | null>(null)
  const [costProject, setCostProject] = useState('')

  const load = useCallback(async () => {
    if (!orgId) return
    setLoading(true)
    try {
      const query = new URLSearchParams({ organizationId: orgId, page: String(page), size: '20' })
      const result = await api.get<PageResult<Worklog>>(`/worklogs?${query.toString()}`)
      setLogs(result.items)
      setTotal(result.total)
      setError(null)
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setLoading(false)
    }
  }, [orgId, page])

  useEffect(() => {
    if (!orgId) return
    void api
      .get<Project[]>(`/projects?organizationId=${orgId}`)
      .then((list) => {
        setProjects(list)
        setForm((prev) => ({ ...prev, projectId: prev.projectId || list[0]?.id || '' }))
        setCostProject((prev) => prev || list[0]?.id || '')
      })
      .catch((cause: Error) => setError(cause.message))
  }, [orgId])

  useEffect(() => {
    void load()
  }, [load])

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    try {
      await api.post(`/worklogs?organizationId=${orgId}`, {
        projectId: form.projectId,
        workDate: form.workDate,
        minutes: Number(form.minutes),
        description: form.description,
        workType: 'task',
        billable: true,
      })
      setForm({ ...form, minutes: '60', description: '' })
      app.notify('工时已登记')
      await load()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const submit = async (id: string) => {
    if (!orgId) return
    try {
      await api.post(`/worklogs/submit?organizationId=${orgId}`, { ids: [id] })
      app.notify('工时已提交审批')
      await load()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const decide = async (id: string, decision: 'approve' | 'reject') => {
    if (!orgId) return
    try {
      await api.post(`/worklogs/${id}/approve?organizationId=${orgId}`, {
        decision,
        comment: decision === 'approve' ? '同意' : '请补充说明',
      })
      app.notify(decision === 'approve' ? '工时已批准' : '工时已驳回')
      await load()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const loadCapacity = async () => {
    if (!orgId) return
    const now = new Date()
    const from = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10)
    const to = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10)
    try {
      setCapacity(await api.get<Capacity>(`/capacity?organizationId=${orgId}&from=${from}&to=${to}`))
      setError(null)
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const loadCost = async () => {
    if (!orgId || !costProject) return
    try {
      setCost(await api.get<Cost>(`/projects/${costProject}/cost?organizationId=${orgId}`))
      setError(null)
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  if (!orgId) return <div className="empty">请先创建或加入组织。</div>

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>工时与资源</h1>
          <p className="muted">工时登记、审批、容量与项目成本</p>
        </div>
        <div className="row">
          <button onClick={() => void load()} disabled={loading}>
            刷新工时
          </button>
          <button onClick={() => void loadCapacity()}>查看本月容量</button>
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}

      <div className="split">
        <form className="card form" onSubmit={create}>
          <h2>登记工时</h2>
          <select value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })} required>
            <option value="">选择项目</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
          <input type="date" value={form.workDate} onChange={(event) => setForm({ ...form, workDate: event.target.value })} required />
          <input type="number" min="1" max="1440" value={form.minutes} onChange={(event) => setForm({ ...form, minutes: event.target.value })} required />
          <input placeholder="工作说明" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          <button className="primary" type="submit" disabled={!form.projectId}>
            登记
          </button>
        </form>

        <div className="card">
          <h2>项目成本</h2>
          <div className="row">
            <select value={costProject} onChange={(event) => setCostProject(event.target.value)}>
              <option value="">选择项目</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
            <button onClick={() => void loadCost()} disabled={!costProject}>
              计算
            </button>
          </div>
          {cost ? (
            <p>
              {cost.hours} 小时 · {cost.currency} {cost.cost.toFixed(2)}
            </p>
          ) : (
            <div className="empty">选择项目查看已批准工时成本</div>
          )}
        </div>
      </div>

      <section className="card">
        <h2>工时记录（共 {total} 条）</h2>
        {logs.length === 0 ? (
          <div className="empty">暂无工时记录</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>日期</th>
                <th>项目</th>
                <th>人员</th>
                <th>分钟</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td>{log.workDate}</td>
                  <td>{log.projectName}</td>
                  <td>{log.userName}</td>
                  <td>{log.minutes}</td>
                  <td>
                    <span className="chip">{STATUS_LABEL[log.status] ?? log.status}</span>
                  </td>
                  <td>
                    <div className="row">
                      {(log.status === 'draft' || log.status === 'rejected') && (
                        <button onClick={() => void submit(log.id)}>提交</button>
                      )}
                      {log.status === 'submitted' && (
                        <>
                          <button onClick={() => void decide(log.id, 'approve')}>批准</button>
                          <button className="danger" onClick={() => void decide(log.id, 'reject')}>
                            驳回
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="pager">
          <button onClick={() => setPage((value) => Math.max(0, value - 1))} disabled={page === 0}>
            上一页
          </button>
          <span className="muted">第 {page + 1} 页</span>
          <button onClick={() => setPage((value) => value + 1)} disabled={(page + 1) * 20 >= total}>
            下一页
          </button>
        </div>
      </section>

      {capacity && (
        <section className="card">
          <h2>
            容量（{capacity.from} ~ {capacity.to}）· 过载 {capacity.overloadedCount} 人
          </h2>
          {capacity.members.length === 0 ? (
            <div className="empty">没有可统计的成员</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>成员</th>
                  <th>可用分钟</th>
                  <th>已分配</th>
                  <th>利用率</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                {capacity.members.map((member) => (
                  <tr key={member.userId}>
                    <td>{member.userName}</td>
                    <td>{member.capacityMinutes}</td>
                    <td>{member.allocatedMinutes}</td>
                    <td>{member.utilization.toFixed(1)}%</td>
                    <td>{member.overloaded ? <span className="chip danger">过载</span> : '正常'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  )
}
