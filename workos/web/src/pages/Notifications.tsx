import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, formatTime, type Notification } from '../api'
import { useApp } from '../state'

export default function Notifications({ onRead }: { onRead: () => void }) {
  const app = useApp()
  const [items, setItems] = useState<Notification[]>([])
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setItems(await api.get<Notification[]>(`/notifications?unreadOnly=${unreadOnly}&size=100`))
    } catch (cause) {
      setError((cause as Error).message)
    }
  }, [unreadOnly])

  useEffect(() => {
    void load()
  }, [load])

  const markRead = async (id: string) => {
    await api.post(`/notifications/${id}/read`)
    setItems(items.map((item) => (item.id === id ? { ...item, isRead: true } : item)))
  }

  const markAll = async () => {
    try {
      await api.post('/notifications/read-all')
      setItems(items.map((item) => ({ ...item, isRead: true })))
      onRead()
      app.notify('已全部标记为已读')
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const unreadCount = items.filter((item) => !item.isRead).length

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>通知</h1>
          <p className="muted">未读 {unreadCount} 条</p>
        </div>
        <div className="row">
          <label className="inline">
            <input type="checkbox" checked={unreadOnly} onChange={(event) => setUnreadOnly(event.target.checked)} /> 只看未读
          </label>
          <button className="ghost" onClick={() => void markAll()}>全部已读</button>
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}

      <section className="card">
        <ul className="notification-list">
          {items.map((item) => (
            <li key={item.id} className={item.isRead ? 'read' : 'unread'}>
              <span className="dot" />
              <div className="grow">
                <strong>{item.title}</strong>
                {item.content && <p className="muted small">{item.content}</p>}
                <div className="small muted">
                  {formatTime(item.createdAt)} · {item.type}
                  {item.resourceType === 'task' && item.resourceId && (
                    <>
                      {' · '}
                      <Link to={`/tasks/${item.resourceId}`}>查看任务</Link>
                    </>
                  )}
                </div>
              </div>
              {!item.isRead && (
                <button className="ghost small" onClick={() => void markRead(item.id)}>标记已读</button>
              )}
            </li>
          ))}
          {items.length === 0 && <p className="empty">暂无通知</p>}
        </ul>
      </section>
    </div>
  )
}
