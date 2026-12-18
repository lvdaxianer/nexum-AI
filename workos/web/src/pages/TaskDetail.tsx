import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, formatTime, priorityLabel, statusLabel, type Comment, type Task, type WorkflowState, type Member, type PageResult } from '../api'
import { useApp } from '../state'

type Dependency = { id: string; taskId: string; dependsOnTaskId: string; type: string; number: string; title: string; status: string }
type Activity = { actor_name: string; action: string; result?: string; created_at: string }
type Tag = { id: string; name: string; color: string }

export default function TaskDetail() {
  const { taskId } = useParams()
  const app = useApp()
  const [task, setTask] = useState<Task | null>(null)
  const [comments, setComments] = useState<Comment[]>([])
  const [activity, setActivity] = useState<Activity[]>([])
  const [dependencies, setDependencies] = useState<Dependency[]>([])
  const [subtasks, setSubtasks] = useState<Task[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [allTags, setAllTags] = useState<Tag[]>([])
  const [states, setStates] = useState<WorkflowState[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [comment, setComment] = useState('')
  const [subtaskTitle, setSubtaskTitle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'comments' | 'activity'>('comments')

  const loadTask = useCallback(async () => {
    if (!taskId) return
    try {
      const detail = await api.get<Task>(`/tasks/${taskId}`)
      setTask(detail)
      const [project, stateList, memberList] = await Promise.all([
        api.get<{ states: WorkflowState[] }>(`/projects/${detail.projectId}`),
        api.get<WorkflowState[]>(`/projects/${detail.projectId}/workflow`).catch(() => [] as WorkflowState[]),
        api.get<Member[]>(`/projects/${detail.projectId}/members`).catch(() => [] as Member[]),
      ])
      setStates(stateList.length > 0 ? stateList : project.states ?? [])
      setMembers(memberList)
    } catch (cause) {
      setError((cause as Error).message)
    }
  }, [taskId])

  const loadRelations = useCallback(async () => {
    if (!taskId) return
    const [commentList, activityList, dependencyList, tagList, childList] = await Promise.all([
      api.get<Comment[]>(`/tasks/${taskId}/comments`).catch(() => [] as Comment[]),
      api.get<Activity[]>(`/tasks/${taskId}/activity`).catch(() => [] as Activity[]),
      api.get<Dependency[]>(`/tasks/${taskId}/dependencies`).catch(() => [] as Dependency[]),
      api.get<Tag[]>(`/tasks/${taskId}/tags`).catch(() => [] as Tag[]),
      api.get<PageResult<Task>>(`/tasks?projectId=${task?.projectId ?? ''}&parentId=${taskId}&size=50`).catch(() => ({ items: [], total: 0, page: 0, size: 0 })),
    ])
    setComments(commentList)
    setActivity(activityList)
    setDependencies(dependencyList)
    setTags(tagList)
    setSubtasks(childList.items)
  }, [taskId, task?.projectId])

  useEffect(() => {
    void loadTask()
  }, [loadTask])

  useEffect(() => {
    if (task) void loadRelations()
  }, [task?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!app.organization) return
    api.get<Tag[]>(`/tags?organizationId=${app.organization.id}`).then(setAllTags).catch(() => setAllTags([]))
  }, [app.organization])

  const patch = async (body: Record<string, unknown>) => {
    if (!taskId) return
    setError(null)
    try {
      const updated = await api.put<Task>(`/tasks/${taskId}`, body)
      setTask(updated)
      app.notify('已保存')
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const changeStatus = async (status: string) => {
    if (!task || task.status === status) return
    const needsReason = status === 'blocked' || status === 'cancelled'
    const reason = needsReason ? window.prompt(`进入「${statusLabel[status] ?? status}」需要说明原因`) : undefined
    if (needsReason && !reason) return
    await patch({ status, reason })
  }

  const addComment = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!taskId || !comment.trim()) return
    try {
      await api.postIdempotent<Comment>(`/tasks/${taskId}/comments`, { content: comment.trim() })
      setComment('')
      setComments(await api.get<Comment[]>(`/tasks/${taskId}/comments`))
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const addSubtask = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!taskId || !subtaskTitle.trim()) return
    try {
      await api.postIdempotent<Task>(`/tasks/${taskId}/subtasks`, { title: subtaskTitle.trim() })
      setSubtaskTitle('')
      await loadRelations()
      app.notify('子任务已创建')
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  if (!task) return <div className="boot"><div className="spinner" /> 加载任务…</div>

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="crumb">
            <Link to={`/projects/${task.projectId}`}>返回项目</Link> / {task.number}
          </div>
          <h1>
            {task.title}
            {task.isFavorite && <span className="star">★</span>}
          </h1>
          <p className="muted small">
            由创建于 {formatTime(task.createdAt)} · 最近更新 {formatTime(task.updatedAt)}
          </p>
        </div>
        <div className="row">
          <button
            className="ghost"
            onClick={() => void patch({ isFavorite: !task.isFavorite })}
            title="收藏"
          >
            {task.isFavorite ? '取消收藏' : '收藏'}
          </button>
          {task.status !== 'done' ? (
            <button className="primary" onClick={() => void changeStatus('done')}>
              标记完成
            </button>
          ) : (
            <button className="ghost" onClick={() => void patch({ status: 'in_progress' })}>
              恢复进行中
            </button>
          )}
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}
      {task.overdue && <div className="banner warn">该任务已逾期，请尽快处理。</div>}

      <div className="split detail">
        <div className="stack">
          <section className="card">
            <h2>描述</h2>
            <textarea
              className="editor"
              rows={5}
              defaultValue={task.description ?? ''}
              onBlur={(event) => {
                if (event.target.value !== (task.description ?? '')) void patch({ description: event.target.value })
              }}
              placeholder="补充任务背景、验收标准…"
            />
          </section>

          <section className="card">
            <h2>子任务 {subtasks.length > 0 && <span className="muted small">({subtasks.filter((item) => item.status === 'done').length}/{subtasks.length})</span>}</h2>
            <ul className="list">
              {subtasks.map((item) => (
                <li key={item.id}>
                  <span className={`dot ${item.status === 'done' ? 'done' : ''}`} />
                  <Link to={`/tasks/${item.id}`}>{item.title}</Link>
                  <em className="right small muted">{statusLabel[item.status] ?? item.status}</em>
                </li>
              ))}
              {subtasks.length === 0 && <p className="empty small">暂无子任务</p>}
            </ul>
            <form className="row" onSubmit={addSubtask}>
              <input placeholder="新增子任务标题" value={subtaskTitle} onChange={(event) => setSubtaskTitle(event.target.value)} />
              <button className="ghost" type="submit">
                添加
              </button>
            </form>
          </section>

          <section className="card">
            <div className="tabs">
              <button className={tab === 'comments' ? 'tab active' : 'tab'} onClick={() => setTab('comments')}>
                评论 {comments.length}
              </button>
              <button className={tab === 'activity' ? 'tab active' : 'tab'} onClick={() => setTab('activity')}>
                动态 {activity.length}
              </button>
            </div>
            {tab === 'comments' ? (
              <>
                <ul className="comment-list">
                  {comments.map((item) => (
                    <li key={item.id}>
                      <div className="avatar small">{item.authorName.slice(0, 1)}</div>
                      <div>
                        <div className="small">
                          <strong>{item.authorName}</strong> <span className="muted">{formatTime(item.createdAt)}</span>
                        </div>
                        <p>{item.content}</p>
                      </div>
                    </li>
                  ))}
                  {comments.length === 0 && <p className="empty small">还没有评论</p>}
                </ul>
                <form className="row" onSubmit={addComment}>
                  <input placeholder="写下评论，支持 @昵称 提及" value={comment} onChange={(event) => setComment(event.target.value)} />
                  <button className="primary" type="submit">
                    发送
                  </button>
                </form>
              </>
            ) : (
              <ul className="list">
                {activity.map((item, index) => (
                  <li key={`${item.action}-${index}`}>
                    <span className="dot" />
                    <div>
                      <strong>{item.actor_name}</strong> {item.action} {item.result && <span className="muted">({item.result})</span>}
                      <div className="muted small">{formatTime(item.created_at)}</div>
                    </div>
                  </li>
                ))}
                {activity.length === 0 && <p className="empty small">暂无动态</p>}
              </ul>
            )}
          </section>
        </div>

        <aside className="stack">
          <section className="card">
            <h2>属性</h2>
            <label className="field">
              状态
              <select value={task.status} onChange={(event) => void changeStatus(event.target.value)}>
                {states.map((state) => (
                  <option key={state.code} value={state.code}>
                    {state.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              优先级
              <select value={task.priority} onChange={(event) => void patch({ priority: event.target.value })}>
                {Object.entries(priorityLabel).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              负责人
              <select value={task.assigneeId ?? ''} onChange={(event) => void patch({ assigneeId: event.target.value || null })}>
                <option value="">未分配</option>
                {members.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.nickname}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              类型
              <select value={task.type} onChange={(event) => void patch({ type: event.target.value })}>
                <option value="task">任务</option>
                <option value="bug">缺陷</option>
                <option value="story">需求</option>
                <option value="feature">特性</option>
              </select>
            </label>
            <label className="field">
              进度 {task.progress}%
              <input type="range" min={0} max={100} step={5} value={task.progress} onChange={(event) => void patch({ progress: Number(event.target.value) })} />
            </label>
            <label className="field">
              截止时间
              <input
                type="datetime-local"
                value={task.dueAt ? new Date(task.dueAt).toISOString().slice(0, 16) : ''}
                onChange={(event) => void patch({ dueAt: event.target.value ? new Date(event.target.value).toISOString() : null })}
              />
            </label>
            {task.completedAt && <p className="small muted">完成于 {formatTime(task.completedAt)}</p>}
          </section>

          <section className="card">
            <h2>标签</h2>
            <div className="tag-row">
              {tags.map((tag) => (
                <button
                  key={tag.id}
                  className="tag"
                  style={{ borderColor: tag.color, color: tag.color }}
                  onClick={async () => {
                    await api.del(`/tasks/${task.id}/tags/${tag.id}`)
                    setTags(tags.filter((item) => item.id !== tag.id))
                  }}
                  title="点击移除"
                >
                  {tag.name} ×
                </button>
              ))}
              {tags.length === 0 && <span className="muted small">暂无标签</span>}
            </div>
            <select
              value=""
              onChange={async (event) => {
                const tagId = event.target.value
                if (!tagId) return
                await api.post(`/tasks/${task.id}/tags/${tagId}`)
                setTags(await api.get<Tag[]>(`/tasks/${task.id}/tags`))
              }}
            >
              <option value="">添加标签…</option>
              {allTags
                .filter((tag) => !tags.some((current) => current.id === tag.id))
                .map((tag) => (
                  <option key={tag.id} value={tag.id}>
                    {tag.name}
                  </option>
                ))}
            </select>
          </section>

          <section className="card">
            <h2>依赖关系</h2>
            <ul className="list">
              {dependencies.map((dependency) => (
                <li key={dependency.id}>
                  <span className="dot" />
                  <div>
                    <span className="mono small muted">{dependency.number}</span>
                    <div>{dependency.title}</div>
                  </div>
                  <em className="right small muted">{statusLabel[dependency.status] ?? dependency.status}</em>
                </li>
              ))}
              {dependencies.length === 0 && <p className="empty small">没有依赖</p>}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  )
}
