import { useState } from 'react'
import { api, type LoginResult } from '../api'
import { useApp } from '../state'

type Mode = 'login' | 'register' | 'forgot'

export default function Login() {
  const app = useApp()
  const [mode, setMode] = useState<Mode>('login')
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [nickname, setNickname] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      if (mode === 'login') {
        const result = await api.post<LoginResult>('/auth/login', { identifier, password })
        await app.signIn(result.token)
      } else if (mode === 'register') {
        const result = await api.post<LoginResult>('/auth/register', { username, email, password, nickname })
        await app.signIn(result.token)
      } else if (mode === 'forgot') {
        const token = await api.post<string | null>('/auth/forgot-password', { identifier })
        if (token) {
          setResetToken(token)
          setInfo('已生成重置令牌（开发模式直接返回，生产环境通过邮件发送）')
        } else {
          setInfo('如果账号存在，重置链接已发送到绑定邮箱')
        }
      }
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const resetPassword = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.post('/auth/reset-password', { token: resetToken, password })
      setInfo('密码已重置，请使用新密码登录')
      setMode('login')
      setIdentifier(username || identifier)
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-shell">
      <section className="auth-hero">
        <h1>
          Nexum <b>WorkOS</b>
        </h1>
        <p>多组织、多工作空间、多角色的企业级任务协同平台。</p>
        <ul>
          <li>组织 / 部门 / 团队 / 工作空间分层隔离</li>
          <li>项目工作流与任务状态机</li>
          <li>审计、通知、提醒与实时推送</li>
        </ul>
      </section>

      <section className="auth-card">
        <div className="tabs">
          <button className={mode === 'login' ? 'tab active' : 'tab'} onClick={() => setMode('login')}>
            登录
          </button>
          <button className={mode === 'register' ? 'tab active' : 'tab'} onClick={() => setMode('register')}>
            注册
          </button>
          <button className={mode === 'forgot' ? 'tab active' : 'tab'} onClick={() => setMode('forgot')}>
            找回密码
          </button>
        </div>

        <form onSubmit={submit} className="form">
          {mode === 'register' && (
            <>
              <label>
                用户名
                <input value={username} onChange={(event) => setUsername(event.target.value)} required minLength={3} autoComplete="username" />
              </label>
              <label>
                邮箱
                <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" />
              </label>
              <label>
                昵称
                <input value={nickname} onChange={(event) => setNickname(event.target.value)} placeholder="可选" />
              </label>
            </>
          )}

          {(mode === 'login' || mode === 'forgot') && (
            <label>
              用户名 / 邮箱 / 手机号
              <input value={identifier} onChange={(event) => setIdentifier(event.target.value)} required autoComplete="username" />
            </label>
          )}

          {mode !== 'forgot' && (
            <label>
              密码
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                minLength={8}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
              <small>至少 8 位，包含字母和数字</small>
            </label>
          )}

          {mode === 'forgot' && resetToken && (
            <>
              <label>
                重置令牌
                <input value={resetToken} onChange={(event) => setResetToken(event.target.value)} />
              </label>
              <label>
                新密码
                <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} />
              </label>
              <button type="button" className="primary" onClick={resetPassword} disabled={busy}>
                重置密码
              </button>
            </>
          )}

          {error && <div className="banner error">{error}</div>}
          {info && <div className="banner info">{info}</div>}

          {mode !== 'forgot' && (
            <button className="primary" type="submit" disabled={busy}>
              {busy ? '处理中…' : mode === 'login' ? '登录' : '注册并进入'}
            </button>
          )}
          {mode === 'forgot' && !resetToken && (
            <button className="primary" type="submit" disabled={busy}>
              {busy ? '提交中…' : '发送重置链接'}
            </button>
          )}
        </form>
      </section>
    </div>
  )
}
