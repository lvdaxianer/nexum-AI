import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useApp } from '../state'

type Cycle = {
  id: string
  name: string
  periodType: string
  startDate: string
  endDate: string
  status: string
  goalCount: number
}

type KeyResult = {
  id: string
  title: string
  metricType: string
  startValue: number
  targetValue: number
  currentValue: number
  unit?: string
}

type GoalNode = {
  id: string
  parentGoalId?: string | null
  title: string
  level: string
  status: string
  progress: number
  priority: string
  ownerName?: string
  children: GoalNode[]
}

type GoalDetail = GoalNode & {
  description?: string
  cycleStatus?: string
  keyResults: KeyResult[]
  scores: { id: string; score: number; comment?: string; reviewerName?: string; createdAt: string }[]
  checkIns: { id: string; summary: string; confidence: number; createdAt: string }[]
}

const CYCLE_STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  open: '开放',
  locked: '已锁定',
  scoring: '评分中',
  review: '复盘',
  archived: '已归档',
}

const GOAL_STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  active: '进行中',
  at_risk: '有风险',
  achieved: '已达成',
  missed: '未达成',
  archived: '已归档',
}

export default function Okr() {
  const app = useApp()
  const orgId = app.organization?.id
  const [cycles, setCycles] = useState<Cycle[]>([])
  const [cycleId, setCycleId] = useState('')
  const [tree, setTree] = useState<GoalNode[]>([])
  const [detail, setDetail] = useState<GoalDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [cycleForm, setCycleForm] = useState({ name: '', startDate: '', endDate: '' })
  const [goalForm, setGoalForm] = useState({ title: '', level: 'team' })
  const [progressForm, setProgressForm] = useState<Record<string, string>>({})
  const [score, setScore] = useState('')
  const [review, setReview] = useState('')

  const loadCycles = useCallback(async () => {
    if (!orgId) return
    setLoading(true)
    try {
      const list = await api.get<Cycle[]>(`/okr-cycles?organizationId=${orgId}`)
      setCycles(list)
      setCycleId((current) => current || list[0]?.id || '')
      setError(null)
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setLoading(false)
    }
  }, [orgId])

  const loadTree = useCallback(async () => {
    if (!orgId) return
    try {
      const query = new URLSearchParams({ organizationId: orgId })
      if (cycleId) query.set('cycleId', cycleId)
      setTree(await api.get<GoalNode[]>(`/goals/tree?${query.toString()}`))
      setError(null)
    } catch (cause) {
      setError((cause as Error).message)
    }
  }, [orgId, cycleId])

  useEffect(() => {
    void loadCycles()
  }, [loadCycles])

  useEffect(() => {
    void loadTree()
  }, [loadTree])

  const openGoal = async (id: string) => {
    if (!orgId) return
    try {
      setDetail(await api.get<GoalDetail>(`/goals/${id}?organizationId=${orgId}`))
      setError(null)
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const createCycle = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    try {
      await api.post(`/okr-cycles?organizationId=${orgId}`, {
        name: cycleForm.name,
        periodType: 'quarter',
        startDate: cycleForm.startDate,
        endDate: cycleForm.endDate,
      })
      setCycleForm({ name: '', startDate: '', endDate: '' })
      app.notify('周期已创建')
      await loadCycles()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const createGoal = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    try {
      await api.post(`/goals?organizationId=${orgId}`, {
        cycleId: cycleId || null,
        title: goalForm.title,
        level: goalForm.level,
        ownerId: app.user?.id ?? null,
      })
      setGoalForm({ title: '', level: 'team' })
      app.notify('目标已创建')
      await loadTree()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const moveCycle = async (status: string) => {
    if (!orgId || !cycleId) return
    try {
      await api.post(`/okr-cycles/${cycleId}/status?organizationId=${orgId}`, { status })
      app.notify(`周期已切换为 ${CYCLE_STATUS_LABEL[status] ?? status}`)
      await loadCycles()
      await loadTree()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const updateProgress = async (kr: KeyResult) => {
    if (!orgId) return
    const raw = progressForm[kr.id]
    if (raw === undefined || raw === '') return
    try {
      await api.patch(`/key-results/${kr.id}/progress?organizationId=${orgId}`, {
        currentValue: Number(raw),
        note: '页面更新',
      })
      setProgressForm((prev) => ({ ...prev, [kr.id]: '' }))
      if (detail) await openGoal(detail.id)
      await loadTree()
      app.notify('关键结果进度已更新')
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const submitScore = async () => {
    if (!orgId || !detail) return
    try {
      await api.post(`/goals/${detail.id}/score?organizationId=${orgId}`, {
        score: Number(score),
        comment: '页面评分',
      })
      setScore('')
      await openGoal(detail.id)
      app.notify('评分已提交')
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const submitReview = async () => {
    if (!orgId || !detail) return
    try {
      await api.post(`/goals/${detail.id}/review?organizationId=${orgId}`, {
        achievement: review,
        deviation: '页面复盘',
        lessons: review,
        nextActions: '持续跟踪',
      })
      setReview('')
      await openGoal(detail.id)
      app.notify('复盘已保存')
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const renderTree = (nodes: GoalNode[]) =>
    nodes.map((node) => (
      <div key={node.id} className="stack">
        <button className="list-item" onClick={() => void openGoal(node.id)}>
          <span>
            {node.title}
            <em className="chip">{GOAL_STATUS_LABEL[node.status] ?? node.status}</em>
          </span>
          <span className="muted">{node.progress.toFixed(0)}%</span>
        </button>
        {node.children.length > 0 && <div className="stack nested">{renderTree(node.children)}</div>}
      </div>
    ))

  if (!orgId) return <div className="empty">请先创建或加入组织。</div>

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>战略与 OKR</h1>
          <p className="muted">周期、目标树、关键结果与复盘</p>
        </div>
        <div className="row">
          <select value={cycleId} onChange={(event) => setCycleId(event.target.value)} aria-label="选择周期">
            <option value="">全部周期</option>
            {cycles.map((cycle) => (
              <option key={cycle.id} value={cycle.id}>
                {cycle.name}（{CYCLE_STATUS_LABEL[cycle.status] ?? cycle.status}）
              </option>
            ))}
          </select>
          <button onClick={() => void loadTree()} disabled={loading}>
            刷新
          </button>
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}

      <div className="split">
        <section className="card">
          <h2>目标树</h2>
          {tree.length === 0 ? <div className="empty">当前周期还没有目标</div> : renderTree(tree)}
        </section>

        <section className="stack">
          <form className="card form" onSubmit={createCycle}>
            <h2>新建周期</h2>
            <input
              placeholder="周期名称，例如 2026 Q1"
              value={cycleForm.name}
              onChange={(event) => setCycleForm({ ...cycleForm, name: event.target.value })}
              required
            />
            <div className="row">
              <input type="date" value={cycleForm.startDate} onChange={(event) => setCycleForm({ ...cycleForm, startDate: event.target.value })} required />
              <input type="date" value={cycleForm.endDate} onChange={(event) => setCycleForm({ ...cycleForm, endDate: event.target.value })} required />
            </div>
            <button className="primary" type="submit">
              创建周期
            </button>
          </form>

          <form className="card form" onSubmit={createGoal}>
            <h2>新建目标</h2>
            <input
              placeholder="目标标题"
              value={goalForm.title}
              onChange={(event) => setGoalForm({ ...goalForm, title: event.target.value })}
              required
            />
            <select value={goalForm.level} onChange={(event) => setGoalForm({ ...goalForm, level: event.target.value })}>
              <option value="team">团队</option>
              <option value="organization">组织</option>
              <option value="department">部门</option>
              <option value="project">项目</option>
              <option value="personal">个人</option>
            </select>
            <button className="primary" type="submit" disabled={!cycleId}>
              创建目标
            </button>
          </form>

          {cycleId && (
            <div className="card">
              <h2>周期状态</h2>
              <div className="row">
                {['open', 'locked', 'scoring', 'review', 'archived'].map((status) => (
                  <button key={status} onClick={() => void moveCycle(status)}>
                    {CYCLE_STATUS_LABEL[status]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {detail && (
        <section className="card">
          <div className="row spread">
            <h2>{detail.title}</h2>
            <span className="chip">{GOAL_STATUS_LABEL[detail.status] ?? detail.status}</span>
          </div>
          <p className="muted">进度 {detail.progress.toFixed(0)}% · 周期状态 {detail.cycleStatus ?? '—'}</p>
          {detail.description && <p>{detail.description}</p>}

          <h3>关键结果</h3>
          {detail.keyResults.length === 0 ? (
            <div className="empty">该目标还没有关键结果，可通过 API 创建。</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>关键结果</th>
                  <th>当前 / 目标</th>
                  <th>更新进度</th>
                </tr>
              </thead>
              <tbody>
                {detail.keyResults.map((kr) => (
                  <tr key={kr.id}>
                    <td>{kr.title}</td>
                    <td>
                      {kr.currentValue} / {kr.targetValue} {kr.unit ?? ''}
                    </td>
                    <td>
                      <div className="row">
                        <input
                          type="number"
                          value={progressForm[kr.id] ?? ''}
                          onChange={(event) => setProgressForm({ ...progressForm, [kr.id]: event.target.value })}
                          aria-label={`更新 ${kr.title} 进度`}
                        />
                        <button onClick={() => void updateProgress(kr)}>更新</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="split">
            <div className="stack">
              <h3>评分</h3>
              <div className="row">
                <input type="number" min="0" max="100" value={score} onChange={(event) => setScore(event.target.value)} placeholder="0-100" />
                <button onClick={() => void submitScore()} disabled={score === ''}>
                  提交评分
                </button>
              </div>
              {detail.scores.length > 0 && (
                <ul className="list">
                  {detail.scores.map((item) => (
                    <li key={item.id}>
                      {item.score} 分 · {item.comment ?? '—'}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="stack">
              <h3>复盘</h3>
              <textarea value={review} onChange={(event) => setReview(event.target.value)} placeholder="记录达成情况、偏差与后续行动" />
              <button onClick={() => void submitReview()} disabled={!review.trim()}>
                保存复盘
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
