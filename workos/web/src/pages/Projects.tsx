import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, projectStatusLabel, type Project } from '../api'
import { useApp } from '../state'

const COLORS = ['#2563eb', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6']

export default function Projects() {
  const app = useApp()
  const [projects, setProjects] = useState<Project[]>([])
  const [keyword, setKeyword] = useState('')
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({ name: '', code: '', description: '', workspaceId: '', color: COLORS[0], startDate: '', endDate: '' })

  const load = useCallback(async () => {
    if (!app.organization) return
    try {
      const query = new URLSearchParams({ organizationId: app.organization.id })
      if (keyword.trim()) query.set('keyword', keyword.trim())
      setProjects(await api.get<Project[]>(`/projects?${query.toString()}`))
    } catch (cause) {
      setError((cause as Error).message)
    }
  }, [app.organization, keyword])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!form.workspaceId && app.workspaces.length > 0) {
      const preferred = app.workspaces.find((workspace) => workspace.isDefault) ?? app.workspaces[0]
      setForm((prev) => ({ ...prev, workspaceId: preferred.id }))
    }
  }, [app.workspaces, form.workspaceId])

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!app.organization) return
    setError(null)
    try {
      await api.post<Project>(`/projects?organizationId=${app.organization.id}`, {
        name: form.name,
        code: form.code,
        workspaceId: form.workspaceId,
        description: form.description || null,
        color: form.color,
        startDate: form.startDate || null,
        endDate: form.endDate || null,
      })
      setOpen(false)
      setForm({ name: '', code: '', description: '', workspaceId: form.workspaceId, color: COLORS[0], startDate: '', endDate: '' })
      app.notify('项目已创建')
      await load()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>项目</h1>
          <p className="muted">{app.organization?.name ?? '—'} · 共 {projects.length} 个项目</p>
        </div>
        <div className="row">
          <input placeholder="搜索项目名称或编码" value={keyword} onChange={(event) => setKeyword(event.target.value)} />
          <button className="primary" onClick={() => setOpen((value) => !value)} disabled={app.workspaces.length === 0}>
            新建项目
          </button>
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}
      {app.workspaces.length === 0 && <div className="banner info">当前组织还没有工作空间，请先在「组织」页面创建工作空间。</div>}

      {open && (
        <form className="card form-grid" onSubmit={create}>
          <label>
            项目名称
            <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
          </label>
          <label>
            项目编码
            <input value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} required placeholder="如 NEX" />
          </label>
          <label>
            工作空间
            <select value={form.workspaceId} onChange={(event) => setForm({ ...form, workspaceId: event.target.value })} required>
              {app.workspaces.map((workspace) => (
                <option key={workspace.id} value={workspace.id}>
                  {workspace.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            主题色
            <select value={form.color} onChange={(event) => setForm({ ...form, color: event.target.value })}>
              {COLORS.map((color) => (
                <option key={color} value={color}>
                  {color}
                </option>
              ))}
            </select>
          </label>
          <label>
            开始日期
            <input type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} />
          </label>
          <label>
            结束日期
            <input type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} />
          </label>
          <label className="span-2">
            项目描述
            <textarea rows={2} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </label>
          <div className="span-2 row end">
            <button type="button" className="ghost" onClick={() => setOpen(false)}>
              取消
            </button>
            <button className="primary" type="submit">
              创建
            </button>
          </div>
        </form>
      )}

      <div className="project-grid">
        {projects.map((project) => (
          <Link key={project.id} to={`/projects/${project.id}`} className="project-card">
            <div className="project-card-head">
              <span className="swatch" style={{ background: project.color ?? '#2563eb' }} />
              <strong>{project.name}</strong>
              <span className={`chip ${project.status}`}>{projectStatusLabel[project.status] ?? project.status}</span>
            </div>
            <p className="muted small">{project.code} · {project.description || '暂无描述'}</p>
            <div className="progress">
              <div className="progress-bar" style={{ width: `${project.progress}%` }} />
            </div>
            <div className="project-card-foot small muted">
              <span>{project.doneCount}/{project.taskCount} 任务完成</span>
              <span>{project.progress}%</span>
            </div>
          </Link>
        ))}
        {projects.length === 0 && <p className="empty">还没有项目，点击「新建项目」开始。</p>}
      </div>
    </div>
  )
}
