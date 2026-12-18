import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useApp } from '../state'

type Space = {
  id: string
  name: string
  description?: string
  visibility: string
  pageCount: number
}

type PageSummary = {
  id: string
  spaceId: string
  parentPageId?: string | null
  title: string
  status: string
  contentVersion: number
  publishedVersion?: number | null
}

type PageDetail = PageSummary & {
  content?: string
  labels?: string[]
}

type Comment = {
  id: string
  authorName: string
  content: string
  createdAt: string
}

const PAGE_STATUS: Record<string, string> = {
  draft: '草稿',
  in_review: '审核中',
  published: '已发布',
  deprecated: '已废弃',
  archived: '已归档',
}

export default function Knowledge() {
  const app = useApp()
  const orgId = app.organization?.id
  const [spaces, setSpaces] = useState<Space[]>([])
  const [spaceId, setSpaceId] = useState('')
  const [pages, setPages] = useState<PageSummary[]>([])
  const [detail, setDetail] = useState<PageDetail | null>(null)
  const [comments, setComments] = useState<Comment[]>([])
  const [error, setError] = useState<string | null>(null)
  const [spaceForm, setSpaceForm] = useState({ name: '', visibility: 'organization' })
  const [pageForm, setPageForm] = useState({ title: '', content: '' })
  const [comment, setComment] = useState('')

  const loadSpaces = useCallback(async () => {
    if (!orgId) return
    try {
      const list = await api.get<Space[]>(`/knowledge/spaces?organizationId=${orgId}`)
      setSpaces(list)
      setSpaceId((current) => current || list[0]?.id || '')
      setError(null)
    } catch (cause) {
      setError((cause as Error).message)
    }
  }, [orgId])

  const loadPages = useCallback(async () => {
    if (!spaceId) return
    try {
      setPages(await api.get<PageSummary[]>(`/knowledge/spaces/${spaceId}/pages`))
      setError(null)
    } catch (cause) {
      setError((cause as Error).message)
    }
  }, [spaceId])

  useEffect(() => {
    void loadSpaces()
  }, [loadSpaces])

  useEffect(() => {
    void loadPages()
  }, [loadPages])

  const createSpace = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    try {
      await api.post(`/knowledge/spaces?organizationId=${orgId}`, spaceForm)
      setSpaceForm({ name: '', visibility: 'organization' })
      app.notify('知识空间已创建')
      await loadSpaces()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const createPage = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!spaceId) return
    try {
      await api.post(`/knowledge/spaces/${spaceId}/pages`, {
        title: pageForm.title,
        content: pageForm.content,
        labels: [],
      })
      setPageForm({ title: '', content: '' })
      app.notify('页面已创建')
      await loadPages()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const openPage = async (id: string) => {
    try {
      const page = await api.get<PageDetail>(`/knowledge/pages/${id}`)
      setDetail(page)
      setComments(await api.get<Comment[]>(`/knowledge/pages/${id}/comments`))
      setError(null)
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const publish = async () => {
    if (!detail) return
    try {
      const page = await api.post<PageDetail>(`/knowledge/pages/${detail.id}/publish`)
      setDetail(page)
      app.notify('页面已发布')
      await loadPages()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const addComment = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!detail) return
    try {
      await api.post(`/knowledge/pages/${detail.id}/comments`, { content: comment })
      setComment('')
      setComments(await api.get<Comment[]>(`/knowledge/pages/${detail.id}/comments`))
      app.notify('评论已添加')
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  if (!orgId) return <div className="empty">请先创建或加入组织。</div>

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>知识中心</h1>
          <p className="muted">知识空间、页面版本与评论</p>
        </div>
        <div className="row">
          <select value={spaceId} onChange={(event) => setSpaceId(event.target.value)} aria-label="选择知识空间">
            <option value="">选择空间</option>
            {spaces.map((space) => (
              <option key={space.id} value={space.id}>
                {space.name}
              </option>
            ))}
          </select>
          <button onClick={() => void loadPages()} disabled={!spaceId}>
            刷新页面
          </button>
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}

      <div className="split">
        <form className="card form" onSubmit={createSpace}>
          <h2>新建知识空间</h2>
          <input placeholder="空间名称" value={spaceForm.name} onChange={(event) => setSpaceForm({ ...spaceForm, name: event.target.value })} required />
          <select value={spaceForm.visibility} onChange={(event) => setSpaceForm({ ...spaceForm, visibility: event.target.value })}>
            <option value="organization">组织可见</option>
            <option value="private">私有</option>
          </select>
          <button className="primary" type="submit">
            创建空间
          </button>
        </form>

        <form className="card form" onSubmit={createPage}>
          <h2>新建页面</h2>
          <input placeholder="页面标题" value={pageForm.title} onChange={(event) => setPageForm({ ...pageForm, title: event.target.value })} required />
          <textarea placeholder="页面内容" value={pageForm.content} onChange={(event) => setPageForm({ ...pageForm, content: event.target.value })} />
          <button className="primary" type="submit" disabled={!spaceId}>
            创建页面
          </button>
        </form>
      </div>

      <section className="card">
        <h2>页面（{pages.length}）</h2>
        {pages.length === 0 ? (
          <div className="empty">当前空间还没有页面</div>
        ) : (
          <ul className="list">
            {pages.map((page) => (
              <li key={page.id}>
                <button className="list-item" onClick={() => void openPage(page.id)}>
                  <span>
                    {page.title}
                    <em className="chip">{PAGE_STATUS[page.status] ?? page.status}</em>
                  </span>
                  <span className="muted">v{page.publishedVersion ?? page.contentVersion}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {detail && (
        <section className="card">
          <div className="row spread">
            <h2>{detail.title}</h2>
            <span className="chip">{PAGE_STATUS[detail.status] ?? detail.status}</span>
          </div>
          <p className="muted">内容版本 v{detail.contentVersion} · 发布版本 {detail.publishedVersion ?? '—'}</p>
          <div className="editor">{detail.content || '（空页面）'}</div>
          {detail.status !== 'published' && (
            <button className="primary" onClick={() => void publish()}>
              发布页面
            </button>
          )}

          <h3>评论（{comments.length}）</h3>
          {comments.length === 0 ? (
            <div className="empty">还没有评论</div>
          ) : (
            <ul className="comment-list">
              {comments.map((item) => (
                <li key={item.id}>
                  <strong>{item.authorName}</strong>
                  <p>{item.content}</p>
                </li>
              ))}
            </ul>
          )}
          <form className="form" onSubmit={addComment}>
            <input placeholder="写下评论" value={comment} onChange={(event) => setComment(event.target.value)} required />
            <button type="submit">发表评论</button>
          </form>
        </section>
      )}
    </div>
  )
}
