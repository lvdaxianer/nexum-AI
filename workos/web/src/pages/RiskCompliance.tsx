import { useCallback, useEffect, useState } from 'react'
import { api, RequestError } from '../api'
import { useApp } from '../state'

type Risk = {
  id: string
  code: string
  title: string
  inherentLevel: string
  residualLevel: string
  status: string
  overdue?: boolean
  controlCount?: number
  evidenceCount?: number
}

type RiskPage = { items: Risk[]; total: number; page: number; size: number }

type Control = { id: string; code: string; title: string; status: string; evidenceCount?: number }

type Evidence = { id: string; title: string; sha256: string; locked: boolean; collectedAt?: string }

type RiskDetail = Risk & { controls?: Control[]; statusHistory?: { toStatus: string; comment?: string; actorName?: string }[] }

type Statistics = {
  risks?: { total?: number; overdue?: number; byLevel?: Record<string, number> }
  controls?: { total?: number; coverageRate?: number }
  evidence?: { total?: number; locked?: number }
}

const RISK_STATUS: Record<string, string> = {
  identified: '已识别',
  assessing: '评估中',
  treating: '处理中',
  accepted: '已接受',
  transferred: '已转移',
  mitigated: '已缓解',
  closed: '已关闭',
  expired: '已过期',
}

const NEXT_STATUS: Record<string, string[]> = {
  identified: ['assessing', 'expired'],
  assessing: ['treating', 'expired'],
  treating: ['accepted', 'transferred', 'mitigated', 'expired'],
  accepted: ['closed', 'expired'],
  transferred: ['closed', 'expired'],
  mitigated: ['closed', 'expired'],
  closed: [],
  expired: [],
}

/**
 * 计算文本的 SHA-256 十六进制摘要，用于合规证据指纹。
 *
 * @param text 证据内容
 * @returns 64 位小写十六进制摘要
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * 风险合规工作台：风险登记册、控制项、证据锁定与统计。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
export default function RiskCompliance() {
  const app = useApp()
  const orgId = app.organization?.id
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState<Statistics | null>(null)
  const [risks, setRisks] = useState<Risk[]>([])
  const [total, setTotal] = useState(0)
  const [level, setLevel] = useState('')
  const [form, setForm] = useState({ code: '', title: '', probability: 3, impact: 3 })
  const [busy, setBusy] = useState(false)
  const [detail, setDetail] = useState<RiskDetail | null>(null)
  const [evidence, setEvidence] = useState<Record<string, Evidence[]>>({})
  const [evidenceForm, setEvidenceForm] = useState({ controlId: '', title: '', content: '' })

  const describe = (cause: unknown) => {
    if (cause instanceof RequestError) {
      return cause.status === 403 ? `权限不足（${cause.code}）` : `${cause.code}：${cause.message}`
    }
    return cause instanceof Error ? cause.message : '请求失败'
  }

  const load = useCallback(async () => {
    if (!orgId) return
    setLoading(true)
    setError(null)
    try {
      const query = `?organizationId=${orgId}${level ? `&level=${level}` : ''}&page=0&size=20`
      const [page, statistics] = await Promise.all([
        api.get<RiskPage>(`/risks${query}`),
        api.get<Statistics>(`/compliance/statistics?organizationId=${orgId}`),
      ])
      setRisks(page.items ?? [])
      setTotal(page.total ?? 0)
      setStats(statistics)
    } catch (cause) {
      setError(describe(cause))
    } finally {
      setLoading(false)
    }
  }, [orgId, level])

  useEffect(() => {
    void load()
  }, [load])

  const openDetail = async (risk: Risk) => {
    if (!orgId) return
    try {
      const data = await api.get<RiskDetail>(`/risks/${risk.id}?organizationId=${orgId}`)
      setDetail(data)
      setEvidence({})
      setEvidenceForm({ controlId: data.controls?.[0]?.id ?? '', title: '', content: '' })
    } catch (cause) {
      app.notify(describe(cause), 'error')
    }
  }

  const createRisk = async () => {
    if (!orgId || !form.code.trim() || !form.title.trim()) return
    setBusy(true)
    try {
      await api.post(`/risks?organizationId=${orgId}`, {
        code: form.code.trim(),
        title: form.title.trim(),
        probability: form.probability,
        impact: form.impact,
      })
      setForm({ code: '', title: '', probability: 3, impact: 3 })
      app.notify('风险已登记，等级由后端计算')
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const changeStatus = async (target: string) => {
    if (!orgId || !detail) return
    setBusy(true)
    try {
      await api.post(`/risks/${detail.id}/status?organizationId=${orgId}`, { status: target, comment: '控制台流转' })
      app.notify(`风险状态已更新为 ${RISK_STATUS[target] ?? target}`)
      await openDetail(detail)
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const loadEvidence = async (controlId: string) => {
    if (!orgId) return
    try {
      const rows = await api.get<Evidence[]>(`/controls/${controlId}/evidence?organizationId=${orgId}`)
      setEvidence((prev) => ({ ...prev, [controlId]: rows ?? [] }))
    } catch (cause) {
      app.notify(describe(cause), 'error')
    }
  }

  const addEvidence = async () => {
    if (!orgId || !evidenceForm.controlId || !evidenceForm.title.trim() || !evidenceForm.content.trim()) return
    setBusy(true)
    try {
      const sha256 = await sha256Hex(evidenceForm.content)
      await api.post(`/controls/${evidenceForm.controlId}/evidence?organizationId=${orgId}`, {
        title: evidenceForm.title.trim(),
        source: 'console',
        sha256,
      })
      setEvidenceForm({ controlId: evidenceForm.controlId, title: '', content: '' })
      app.notify('证据已登记（含 SHA-256 指纹）')
      await loadEvidence(evidenceForm.controlId)
      await openDetail(detail as Risk)
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const lockEvidence = async (evidenceId: string, controlId: string) => {
    if (!orgId) return
    setBusy(true)
    try {
      await api.post(`/evidence/${evidenceId}/lock?organizationId=${orgId}`, {})
      app.notify('证据已锁定，后续不可修改或删除')
      await loadEvidence(controlId)
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!orgId) return <div className="page"><div className="empty">请先选择组织</div></div>

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="crumb">风险合规</div>
          <h1>风险登记册与合规证据</h1>
        </div>
        <div className="row">
          <select value={level} onChange={(event) => setLevel(event.target.value)}>
            <option value="">全部等级</option>
            <option value="critical">严重</option>
            <option value="high">高</option>
            <option value="medium">中</option>
            <option value="low">低</option>
          </select>
          <button onClick={() => void load()} disabled={loading}>刷新</button>
        </div>
      </div>

      {error && <div className="banner danger">{error}</div>}

      <div className="stat-grid">
        <div className="stat"><span className="muted small">风险总数</span><strong>{stats?.risks?.total ?? total}</strong></div>
        <div className="stat"><span className="muted small">逾期风险</span><strong>{stats?.risks?.overdue ?? 0}</strong></div>
        <div className="stat"><span className="muted small">控制项</span><strong>{stats?.controls?.total ?? 0}</strong></div>
        <div className="stat"><span className="muted small">控制覆盖率</span><strong>{stats?.controls?.coverageRate ?? 0}%</strong></div>
        <div className="stat"><span className="muted small">证据（已锁定）</span><strong>{stats?.evidence?.total ?? 0}（{stats?.evidence?.locked ?? 0}）</strong></div>
      </div>

      <div className="card">
        <div className="row"><strong>登记风险</strong><span className="muted small">等级 = 概率 × 影响，由后端计算</span></div>
        <div className="form-grid">
          <label>编码<input value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} placeholder="R-2026-001" /></label>
          <label>标题<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="供应商数据泄露风险" /></label>
          <label>概率<input type="number" min={1} max={5} value={form.probability} onChange={(event) => setForm({ ...form, probability: Number(event.target.value) })} /></label>
          <label>影响<input type="number" min={1} max={5} value={form.impact} onChange={(event) => setForm({ ...form, impact: Number(event.target.value) })} /></label>
        </div>
        <div className="row right">
          <button onClick={() => void createRisk()} disabled={busy || !form.code.trim() || !form.title.trim()}>登记风险</button>
        </div>
      </div>

      {loading ? (
        <div className="empty"><span className="spinner" /> 正在加载风险…</div>
      ) : risks.length === 0 ? (
        <div className="empty">还没有风险记录</div>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead><tr><th>编码</th><th>标题</th><th>固有等级</th><th>剩余等级</th><th>状态</th><th>控制/证据</th><th>操作</th></tr></thead>
            <tbody>
              {risks.map((risk) => (
                <tr key={risk.id}>
                  <td className="mono">{risk.code}</td>
                  <td>{risk.title}{risk.overdue ? <span className="tag danger">逾期</span> : null}</td>
                  <td><span className="tag">{risk.inherentLevel}</span></td>
                  <td><span className="tag">{risk.residualLevel}</span></td>
                  <td>{RISK_STATUS[risk.status] ?? risk.status}</td>
                  <td>{risk.controlCount ?? 0} / {risk.evidenceCount ?? 0}</td>
                  <td><button onClick={() => void openDetail(risk)}>详情</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detail && (
        <div className="card">
          <div className="row">
            <strong>{detail.code} · {detail.title}</strong>
            <button className="muted" onClick={() => setDetail(null)}>关闭</button>
          </div>
          <div className="row">
            {(NEXT_STATUS[detail.status] ?? []).map((target) => (
              <button key={target} onClick={() => void changeStatus(target)} disabled={busy}>
                流转到 {RISK_STATUS[target] ?? target}
              </button>
            ))}
          </div>
          <h3>控制项</h3>
          {(detail.controls ?? []).length === 0 ? <div className="empty">暂无控制项</div> : (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>编码</th><th>标题</th><th>状态</th><th>证据</th><th>操作</th></tr></thead>
                <tbody>
                  {(detail.controls ?? []).map((control) => (
                    <tr key={control.id}>
                      <td className="mono">{control.code}</td>
                      <td>{control.title}</td>
                      <td>{control.status}</td>
                      <td>{control.evidenceCount ?? 0}</td>
                      <td><button onClick={() => void loadEvidence(control.id)}>查看证据</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="form-grid">
            <label>
              归属控制项
              <select value={evidenceForm.controlId} onChange={(event) => setEvidenceForm({ ...evidenceForm, controlId: event.target.value })}>
                <option value="">选择控制项</option>
                {(detail.controls ?? []).map((control) => (
                  <option key={control.id} value={control.id}>{control.code} · {control.title}</option>
                ))}
              </select>
            </label>
            <label>证据标题<input value={evidenceForm.title} onChange={(event) => setEvidenceForm({ ...evidenceForm, title: event.target.value })} placeholder="季度访问日志导出" /></label>
            <label>证据内容<input value={evidenceForm.content} onChange={(event) => setEvidenceForm({ ...evidenceForm, content: event.target.value })} placeholder="粘贴内容，前端计算 SHA-256" /></label>
          </div>
          <div className="row right">
            <button onClick={() => void addEvidence()} disabled={busy || !evidenceForm.controlId || !evidenceForm.title.trim() || !evidenceForm.content.trim()}>登记证据</button>
          </div>

          {Object.entries(evidence).map(([controlId, rows]) => (
            <div key={controlId}>
              <strong className="small muted">证据列表 · {controlId.slice(0, 8)}</strong>
              {rows.length === 0 ? <div className="empty">该控制项暂无证据</div> : (
                <div className="table-scroll">
                  <table className="table">
                    <thead><tr><th>标题</th><th>SHA-256</th><th>状态</th><th>操作</th></tr></thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.id}>
                          <td>{row.title}</td>
                          <td className="mono small">{row.sha256.slice(0, 16)}…</td>
                          <td>{row.locked ? '已锁定' : '未锁定'}</td>
                          <td>
                            <button onClick={() => void lockEvidence(row.id, controlId)} disabled={busy || row.locked}>
                              锁定
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
