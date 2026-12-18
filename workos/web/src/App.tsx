import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api, session, type Notification } from './api'
import { AppProvider, useApp } from './state'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Projects from './pages/Projects'
import ProjectDetail from './pages/ProjectDetail'
import TaskDetail from './pages/TaskDetail'
import Organization from './pages/Organization'
import Notifications from './pages/Notifications'
import Admin from './pages/Admin'
import Settings from './pages/Settings'
import Okr from './pages/Okr'
import Resources from './pages/Resources'
import Approvals from './pages/Approvals'
import Knowledge from './pages/Knowledge'
import ServiceDesk from './pages/ServiceDesk'
import RiskCompliance from './pages/RiskCompliance'
import AssetRegistry from './pages/AssetRegistry'
import IntegrationCenter from './pages/IntegrationCenter'

const NAV = [
  { to: '/', label: '我的工作台', icon: '◎' },
  { to: '/projects', label: '项目', icon: '▤' },
  { to: '/okr', label: '目标 OKR', icon: '◎' },
  { to: '/resources', label: '工时资源', icon: '◷' },
  { to: '/approvals', label: '申请审批', icon: '✓' },
  { to: '/knowledge', label: '知识库', icon: '▥' },
  { to: '/service-desk', label: '服务台', icon: '☎' },
  { to: '/risk-compliance', label: '风险合规', icon: '⚑' },
  { to: '/assets', label: '资产中心', icon: '▣' },
  { to: '/integration', label: '集成中心', icon: '⇄' },
  { to: '/organization', label: '组织', icon: '⌂' },
  { to: '/notifications', label: '通知', icon: '✉' },
  { to: '/settings', label: '设置', icon: '⚙' },
]

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  )
}

function Shell() {
  const app = useApp()
  const location = useLocation()
  const navigate = useNavigate()
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    if (!app.user) return
    let cancelled = false
    const load = () =>
      api
        .get<{ count: number }>('/notifications/unread-count')
        .then((result) => !cancelled && setUnread(result.count))
        .catch(() => undefined)
    void load()
    const timer = window.setInterval(load, 20000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [app.user, location.pathname])

  useEffect(() => {
    if (!app.user || !session.token) return
    const source = new EventSource(`/events?token=${encodeURIComponent(session.token)}`)
    source.addEventListener('notification', (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data) as Notification
        app.notify(`新通知：${payload.title}`)
        setUnread((value) => value + 1)
      } catch {
        // 忽略不可解析事件
      }
    })
    return () => source.close()
  }, [app.user, app.notify])

  if (app.loading) {
    return (
      <div className="boot">
        <div className="spinner" /> 正在加载工作台…
      </div>
    )
  }

  if (!app.user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <Link to="/" className="brand">
          <span className="brand-mark">N</span>
          <span>
            Nexum <b>WorkOS</b>
          </span>
        </Link>
        {app.organizations.length > 1 && (
          <select className="org-select" value={app.organization?.id ?? ''} onChange={(event) => app.selectOrganization(event.target.value)}>
            {app.organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        )}
        <nav>
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => (isActive ? 'nav-item active' : 'nav-item')}>
              <span aria-hidden>{item.icon}</span>
              {item.label}
              {item.to === '/notifications' && unread > 0 && <em className="badge">{unread}</em>}
            </NavLink>
          ))}
          {app.user.platformAdmin && (
            <NavLink to="/admin" className={({ isActive }) => (isActive ? 'nav-item active' : 'nav-item')}>
              <span aria-hidden>▦</span>
              运营与审计
            </NavLink>
          )}
        </nav>
        <div className="sidebar-footer">
          <div className="avatar">{app.user.nickname.slice(0, 1)}</div>
          <div className="who">
            <strong>{app.user.nickname}</strong>
            <span>@{app.user.username}</span>
          </div>
          <button
            className="ghost"
            onClick={async () => {
              await app.signOut()
              navigate('/login')
            }}
          >
            退出
          </button>
        </div>
      </aside>

      <main className="content">
        {app.error && <div className="banner error">{app.error}</div>}
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:projectId" element={<ProjectDetail />} />
          <Route path="/tasks/:taskId" element={<TaskDetail />} />
          <Route path="/okr" element={<Okr />} />
          <Route path="/resources" element={<Resources />} />
          <Route path="/approvals" element={<Approvals />} />
          <Route path="/knowledge" element={<Knowledge />} />
          <Route path="/service-desk" element={<ServiceDesk />} />
          <Route path="/risk-compliance" element={<RiskCompliance />} />
          <Route path="/assets" element={<AssetRegistry />} />
          <Route path="/integration" element={<IntegrationCenter />} />
          <Route path="/organization" element={<Organization />} />
          <Route path="/notifications" element={<Notifications onRead={() => setUnread(0)} />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      {app.toast && <div className={`toast ${app.toast.tone}`}>{app.toast.message}</div>}
    </div>
  )
}
