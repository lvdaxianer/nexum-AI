import { useCallback, useEffect, useState } from 'react'
import { api, formatTime } from '../api'
import { useApp } from '../state'

type Profile = {
  id: string
  username: string
  email?: string
  phone?: string
  nickname: string
  avatarUrl?: string
  bio?: string
  timezone: string
  locale: string
  status: string
  taskView: string
  lastLoginAt?: string
}
type Session = { id: string; device?: string; ip?: string; createdAt: string; lastSeenAt?: string; expiresAt: string }

export default function Settings() {
  const app = useApp()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [sessions, setSessions] = useState<Session[]>([])
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' })
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const me = await api.get<Profile>('/users/me')
      setProfile(me)
      setSessions(await api.get<Session[]>('/auth/sessions').catch(() => [] as Session[]))
    } catch (cause) {
      setError((cause as Error).message)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const save = async (patch: Partial<Profile>) => {
    if (!profile) return
    setError(null)
    try {
      const updated = await api.put<Profile>(`/users/${profile.id}`, patch)
      setProfile(updated)
      await app.refreshUser()
      app.notify('资料已更新')
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  if (!profile) return <div className="boot"><div className="spinner" /> 加载设置…</div>

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>个人设置</h1>
          <p className="muted">@{profile.username} · 最近登录 {formatTime(profile.lastLoginAt)}</p>
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}

      <div className="split">
        <section className="card form">
          <h2>基本资料</h2>
          <label>
            昵称
            <input defaultValue={profile.nickname} onBlur={(event) => event.target.value !== profile.nickname && void save({ nickname: event.target.value })} />
          </label>
          <label>
            邮箱
            <input value={profile.email ?? ''} readOnly disabled />
          </label>
          <label>
            手机号
            <input defaultValue={profile.phone ?? ''} onBlur={(event) => void save({ phone: event.target.value })} />
          </label>
          <label>
            个人简介
            <textarea rows={3} defaultValue={profile.bio ?? ''} onBlur={(event) => void save({ bio: event.target.value })} />
          </label>
          <div className="form-grid">
            <label>
              时区
              <select value={profile.timezone} onChange={(event) => void save({ timezone: event.target.value })}>
                <option value="Asia/Shanghai">Asia/Shanghai</option>
                <option value="UTC">UTC</option>
                <option value="America/Los_Angeles">America/Los_Angeles</option>
              </select>
            </label>
            <label>
              语言
              <select value={profile.locale} onChange={(event) => void save({ locale: event.target.value })}>
                <option value="zh-CN">简体中文</option>
                <option value="en-US">English</option>
              </select>
            </label>
            <label>
              默认视图
              <select value={profile.taskView} onChange={(event) => void save({ taskView: event.target.value })}>
                <option value="list">列表</option>
                <option value="board">看板</option>
                <option value="calendar">日历</option>
              </select>
            </label>
          </div>
        </section>

        <div className="stack">
          <section className="card form">
            <h2>修改密码</h2>
            <label>
              当前密码
              <input type="password" value={passwords.currentPassword} onChange={(event) => setPasswords({ ...passwords, currentPassword: event.target.value })} />
            </label>
            <label>
              新密码
              <input type="password" value={passwords.newPassword} onChange={(event) => setPasswords({ ...passwords, newPassword: event.target.value })} />
            </label>
            <button
              className="primary"
              onClick={async () => {
                try {
                  await api.post('/auth/change-password', passwords)
                  setPasswords({ currentPassword: '', newPassword: '' })
                  app.notify('密码已修改')
                } catch (cause) {
                  setError((cause as Error).message)
                }
              }}
            >
              保存新密码
            </button>
            <button
              className="ghost"
              onClick={async () => {
                if (!window.confirm('将退出所有设备的登录，确认继续？')) return
                await api.post('/auth/logout-all')
                await app.signOut()
              }}
            >
              退出所有设备
            </button>
          </section>

          <section className="card">
            <h2>登录会话</h2>
            <ul className="list">
              {sessions.map((session) => (
                <li key={session.id}>
                  <div>
                    <strong>{session.device ?? '未知设备'}</strong>
                    <div className="muted small">{session.ip ?? '—'} · 最近活跃 {formatTime(session.lastSeenAt)}</div>
                  </div>
                  <button
                    className="ghost small"
                    onClick={async () => {
                      await api.del(`/auth/sessions/${session.id}`)
                      setSessions(sessions.filter((item) => item.id !== session.id))
                    }}
                  >
                    撤销
                  </button>
                </li>
              ))}
              {sessions.length === 0 && <p className="empty small">暂无其他会话</p>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  )
}
