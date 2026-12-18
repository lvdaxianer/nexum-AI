import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, formatTime, statusLabel, priorityLabel } from '../api'
import { useApp } from '../state'

type Counts = {
  open_tasks: number
  in_progress: number
  done_tasks: number
  due_today: number
  overdue: number
  blocked: number
}
type Upcoming = { id: string; number: string; title: string; status: string; priority: string; due_at: string | null; project_name: string }
type Trend = { day: string; completed: number }
type Activity = { actor_name: string; action: string; object_type: string; created_at: string }
type DashboardData = { counts: Counts; trend: Trend[]; upcoming: Upcoming[]; recentActivity: Activity[] }

export default function Dashboard() {
  const app = useApp()
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api
      .get<DashboardData>('/dashboard')
      .then(setData)
      .catch((cause) => setError((cause as Error).message))
  }, [])

  if (error) return <div className="banner error">{error}</div>
  if (!data)
    return (
      <div className="boot">
        <div className="spinner" /> 加载仪表盘…
      </div>
    )

  const cards = [
    { label: '待办任务', value: data.counts.open_tasks, tone: 'blue' },
    { label: '进行中', value: data.counts.in_progress, tone: 'indigo' },
    { label: '今日到期', value: data.counts.due_today, tone: 'amber' },
    { label: '已逾期', value: data.counts.overdue, tone: 'red' },
    { label: '被阻塞', value: data.counts.blocked, tone: 'slate' },
    { label: '已完成', value: data.counts.done_tasks, tone: 'green' },
  ]
  const max = Math.max(1, ...data.trend.map((point) => point.completed))

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>你好，{app.user?.nickname}</h1>
          <p className="muted">{app.organization ? app.organization.name : '尚未加入组织'} · 本周完成趋势与待办概览</p>
        </div>
        <Link className="button" to="/projects">
          进入项目
        </Link>
      </header>

      <div className="stat-grid">
        {cards.map((card) => (
          <div key={card.label} className={`stat ${card.tone}`}>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
          </div>
        ))}
      </div>

      <div className="split">
        <section className="card">
          <h2>近 7 天完成趋势</h2>
          <div className="bars">
            {data.trend.map((point) => (
              <div key={point.day} className="bar-item">
                <div className="bar-track">
                  <div className="bar-fill" style={{ height: `${(point.completed / max) * 100}%` }} title={`${point.completed} 个`} />
                </div>
                <span>{point.day}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <h2>最近活动</h2>
          {data.recentActivity.length === 0 ? (
            <p className="empty">暂无操作记录</p>
          ) : (
            <ul className="list">
              {data.recentActivity.map((item, index) => (
                <li key={`${item.action}-${index}`}>
                  <span className="dot" />
                  <div>
                    <strong>{item.actor_name}</strong> 执行 {item.action}
                    <div className="muted small">{formatTime(item.created_at)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card">
        <h2>我的待办</h2>
        {data.upcoming.length === 0 ? (
          <p className="empty">没有待办任务，去项目里创建一个吧。</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>编号</th>
                <th>标题</th>
                <th>项目</th>
                <th>状态</th>
                <th>优先级</th>
                <th>截止</th>
              </tr>
            </thead>
            <tbody>
              {data.upcoming.map((task) => (
                <tr key={task.id}>
                  <td className="mono">{task.number}</td>
                  <td>
                    <Link to={`/tasks/${task.id}`}>{task.title}</Link>
                  </td>
                  <td className="muted">{task.project_name}</td>
                  <td>
                    <span className={`chip status-${task.status}`}>{statusLabel[task.status] ?? task.status}</span>
                  </td>
                  <td>{priorityLabel[task.priority] ?? task.priority}</td>
                  <td className={task.due_at && new Date(task.due_at) < new Date() ? 'danger' : ''}>{formatTime(task.due_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
