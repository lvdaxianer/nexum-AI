import { useCallback, useEffect, useState } from 'react'
import { api, type PageResult } from '../api'
import { useApp } from '../state'

type Form = {
  id: string
  name: string
  category: string
  status: string
  currentVersionId?: string
  currentVersionNo?: number
  requestCount: number
}

type RequestItem = {
  id: string
  formId: string
  formName: string
  title: string
  status: string
  applicantName: string
  createdAt: string
}

type ApprovalItem = {
  nodeId: string
  nodeOrder: number
  nodeName: string
  status: string
  requestId: string
  title: string
  requestStatus: string
  applicantName: string
  formName: string
}

const REQUEST_STATUS: Record<string, string> = {
  draft: '草稿',
  submitted: '已提交',
  in_approval: '审批中',
  approved: '已批准',
  rejected: '已驳回',
  withdrawn: '已撤回',
  archived: '已归档',
}

export default function Approvals() {
  const app = useApp()
  const orgId = app.organization?.id
  const [forms, setForms] = useState<Form[]>([])
  const [requests, setRequests] = useState<RequestItem[]>([])
  const [pending, setPending] = useState<ApprovalItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [formName, setFormName] = useState('')
  const [category, setCategory] = useState('general')
  const [requestForm, setRequestForm] = useState({ formId: '', title: '', amount: '1000' })

  const load = useCallback(async () => {
    if (!orgId) return
    try {
      const [formList, mine, approvals] = await Promise.all([
        api.get<Form[]>(`/forms?organizationId=${orgId}`),
        api.get<PageResult<RequestItem>>(`/requests?organizationId=${orgId}&mine=true&page=0&size=20`),
        api.get<PageResult<ApprovalItem>>(`/approvals?organizationId=${orgId}&status=pending&page=0&size=20`),
      ])
      setForms(formList)
      setRequests(mine.items)
      setPending(approvals.items)
      setRequestForm((prev) => ({ ...prev, formId: prev.formId || formList.find((item) => item.status === 'published')?.id || '' }))
      setError(null)
    } catch (cause) {
      setError((cause as Error).message)
    }
  }, [orgId])

  useEffect(() => {
    void load()
  }, [load])

  const createForm = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    try {
      await api.post(`/forms?organizationId=${orgId}`, { name: formName, description: '页面创建的表单', category })
      setFormName('')
      app.notify('表单已创建，请发布版本')
      await load()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const publishForm = async (form: Form) => {
    if (!orgId) return
    try {
      const version = await api.post<{ id: string }>(`/forms/${form.id}/versions?organizationId=${orgId}`, {
        fields: [
          { fieldKey: 'amount', label: '金额', fieldType: 'amount', required: true },
          { fieldKey: 'reason', label: '申请原因', fieldType: 'textarea', required: true },
        ],
      })
      await api.post(`/forms/${form.id}/publish?organizationId=${orgId}`, { versionId: version.id })
      app.notify('表单版本已发布')
      await load()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const createRequest = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    try {
      const created = await api.post<{ id: string }>(`/requests?organizationId=${orgId}`, {
        formId: requestForm.formId,
        title: requestForm.title,
        values: { amount: Number(requestForm.amount), reason: '页面提交' },
      })
      await api.post(`/requests/${created.id}/submit?organizationId=${orgId}`)
      setRequestForm({ ...requestForm, title: '' })
      app.notify('申请已提交并进入审批')
      await load()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const decide = async (nodeId: string, action: 'approve' | 'reject') => {
    if (!orgId) return
    try {
      await api.post(`/approvals/${nodeId}/${action}?organizationId=${orgId}`, {
        comment: action === 'approve' ? '同意' : '请补充材料',
      })
      app.notify(action === 'approve' ? '已通过审批' : '已驳回')
      await load()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  if (!orgId) return <div className="empty">请先创建或加入组织。</div>

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>申请与审批</h1>
          <p className="muted">表单版本、我的申请与待我审批</p>
        </div>
        <button onClick={() => void load()}>刷新</button>
      </header>

      {error && <div className="banner error">{error}</div>}

      <div className="split">
        <form className="card form" onSubmit={createForm}>
          <h2>新建表单</h2>
          <input placeholder="表单名称" value={formName} onChange={(event) => setFormName(event.target.value)} required />
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="general">通用</option>
            <option value="procurement">采购</option>
          </select>
          <button className="primary" type="submit">
            创建表单
          </button>
        </form>

        <form className="card form" onSubmit={createRequest}>
          <h2>发起申请</h2>
          <select value={requestForm.formId} onChange={(event) => setRequestForm({ ...requestForm, formId: event.target.value })} required>
            <option value="">选择已发布表单</option>
            {forms.filter((form) => form.status === 'published').map((form) => (
              <option key={form.id} value={form.id}>
                {form.name}
              </option>
            ))}
          </select>
          <input placeholder="申请标题" value={requestForm.title} onChange={(event) => setRequestForm({ ...requestForm, title: event.target.value })} required />
          <input type="number" value={requestForm.amount} onChange={(event) => setRequestForm({ ...requestForm, amount: event.target.value })} required />
          <button className="primary" type="submit" disabled={!requestForm.formId}>
            提交申请
          </button>
        </form>
      </div>

      <section className="card">
        <h2>表单</h2>
        {forms.length === 0 ? (
          <div className="empty">还没有表单</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>名称</th>
                <th>类型</th>
                <th>状态</th>
                <th>版本</th>
                <th>申请数</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {forms.map((form) => (
                <tr key={form.id}>
                  <td>{form.name}</td>
                  <td>{form.category}</td>
                  <td>
                    <span className="chip">{form.status}</span>
                  </td>
                  <td>{form.currentVersionNo ?? '—'}</td>
                  <td>{form.requestCount}</td>
                  <td>
                    {form.status !== 'published' && <button onClick={() => void publishForm(form)}>创建并发布版本</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <div className="split">
        <section className="card">
          <h2>我的申请</h2>
          {requests.length === 0 ? (
            <div className="empty">暂无申请</div>
          ) : (
            <ul className="list">
              {requests.map((item) => (
                <li key={item.id}>
                  <span>
                    {item.title} · {item.formName}
                  </span>
                  <span className="chip">{REQUEST_STATUS[item.status] ?? item.status}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h2>待我审批（{pending.length}）</h2>
          {pending.length === 0 ? (
            <div className="empty">没有待审批事项</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>申请</th>
                  <th>节点</th>
                  <th>申请人</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((item) => (
                  <tr key={item.nodeId}>
                    <td>
                      {item.title} · {item.formName}
                    </td>
                    <td>{item.nodeName}</td>
                    <td>{item.applicantName}</td>
                    <td>
                      <div className="row">
                        <button onClick={() => void decide(item.nodeId, 'approve')}>通过</button>
                        <button className="danger" onClick={() => void decide(item.nodeId, 'reject')}>
                          驳回
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  )
}
