import { useCallback, useEffect, useState } from 'react'
import {
  api,
  describeError,
  formatDate,
  formatTime,
  reviewStatusLabel,
  riskApi,
  riskLevelLabel,
  riskStatusLabel,
  riskTransitions,
  type AccessReview,
  type AccessReviewDetail,
  type ComplianceEvidence,
  type ComplianceStatistics,
  type ErrorInfo,
  type Member,
  type PageResult,
  type Risk,
  type RiskControl,
  type RiskDetail,
} from '../api'
import { useApp } from '../state'

const RISK_STATUSES = ['identified', 'assessing', 'treating', 'accepted', 'transferred', 'mitigated', 'expired', 'closed']
const RISK_LEVELS = ['critical', 'high', 'medium', 'low']
const REVIEW_STATUSES = ['draft', 'in_progress', 'completed', 'cancelled']

export default function RiskCompliance() {
  const app = useApp()
  const orgId = app.organization?.id

  const [stats, setStats] = useState<ComplianceStatistics | null>(null)
  const [risks, setRisks] = useState<PageResult<Risk> | null>(null)
  const [status, setStatus] = useState('')
  const [level, setLevel] = useState('')
  const [page, setPage] = useState(0)

  const [detail, setDetail] = useState<RiskDetail | null>(null)
  const [evidence, setEvidence] = useState<Record<string, ComplianceEvidence[]>>({})
  const [openControlId, setOpenControlId] = useState('')

  const [reviews, setReviews] = useState<AccessReview[]>([])
  const [reviewDetail, setReviewDetail] = useState<AccessReviewDetail | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [decisionReason, setDecisionReason] = useState<Record<string, string>>({})

  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorInfo | null>(null)

  const [riskForm, setRiskForm] = useState({ code: '', title: '', category: 'security', probability: '3', impact: '3', dueDate: '', mitigation: '' })
  const [controlForm, setControlForm] = useState({ code: '', title: '', objective: '', frequency: 'quarterly' })
  const [evidenceForm, setEvidenceForm] = useState({ title: '', source: '', sha256: '' })
  const [riskPatch, setRiskPatch] = useState({ title: '', mitigation: '' })
  const [statusComment, setStatusComment] = useState('')
  const [reviewForm, setReviewForm] = useState({ name: '', scope: 'permission', dueDate: '' })
  const [reviewItemForm, setReviewItemForm] = useState({ subjectUserId: '', permissionCode: '' })

  const load = useCallback(async () => {
    if (!orgId) return
    setLoading(true)
    setError(null)
    try {
      const [stat, pageResult, reviewList, memberList] = await Promise.all([
        riskApi.statistics(orgId),
        riskApi.risks(orgId, { status, level, page, size: 20 }),
        riskApi.accessReviews(orgId),
        api.get<Member[]>(`/organizations/${orgId}/members`),
      ])
      setStats(stat)
      setRisks(pageResult)
      setReviews(reviewList)
      setMembers(memberList)
    } catch (cause) {
      setError(describeError(cause))
    } finally {
      setLoading(false)
    }
  }, [orgId, status, level, page])

  useEffect(() => {
    void load()
  }, [load])

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      app.notify(success)
      await load()
      if (detail) await openRisk(detail.id)
      if (reviewDetail) await openReview(reviewDetail.id)
    } catch (cause) {
      const info = describeError(cause)
      setError(info)
      app.notify(info.permissionDenied ? '权限不足' : info.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const openRisk = async (id: string) => {
    if (!orgId) return
    try {
      const info = await riskApi.riskDetail(orgId, id)
      setDetail(info)
      setRiskPatch({ title: info.title, mitigation: info.mitigation ?? '' })
      setEvidence({})
      setOpenControlId('')
      setError(null)
    } catch (cause) {
      setError(describeError(cause))
    }
  }

  const openControl = async (controlId: string) => {
    if (!orgId) return
    if (openControlId === controlId) {
      setOpenControlId('')
      return
    }
    setOpenControlId(controlId)
    try {
      const list = await riskApi.evidence(orgId, controlId)
      setEvidence((prev) => ({ ...prev, [controlId]: list }))
      setError(null)
    } catch (cause) {
      setError(describeError(cause))
    }
  }

  const openReview = async (id: string) => {
    if (!orgId) return
    try {
      setReviewDetail(await riskApi.accessReviewDetail(orgId, id))
      setError(null)
    } catch (cause) {
      setError(describeError(cause))
    }
  }

  const createRisk = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    void run(
      () =>
        riskApi.createRisk(orgId, {
          code: riskForm.code,
          title: riskForm.title,
          category: riskForm.category,
          probability: Number(riskForm.probability),
          impact: Number(riskForm.impact),
          mitigation: riskForm.mitigation || null,
          dueDate: riskForm.dueDate || null,
        }),
      '风险已登记',
    )
    setRiskForm({ code: '', title: '', category: 'security', probability: '3', impact: '3', dueDate: '', mitigation: '' })
  }

  const changeRiskStatus = (target: string) => {
    if (!orgId || !detail) return
    void run(() => riskApi.changeStatus(orgId, detail.id, { status: target, comment: statusComment || undefined }), `风险状态已变更为${riskStatusLabel[target] ?? target}`)
  }

  const saveRiskPatch = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId || !detail) return
    void run(() => riskApi.updateRisk(orgId, detail.id, { title: riskPatch.title, mitigation: riskPatch.mitigation }), '风险信息已更新')
  }

  const createControl = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId || !detail) return
    void run(
      () =>
        riskApi.createControl(orgId, detail.id, {
          code: controlForm.code,
          title: controlForm.title,
          objective: controlForm.objective || null,
          frequency: controlForm.frequency,
        }),
      '控制项已创建',
    )
    setControlForm({ code: '', title: '', objective: '', frequency: 'quarterly' })
  }

  const createEvidence = (event: React.FormEvent, control: RiskControl) => {
    event.preventDefault()
    if (!orgId) return
    void run(
      () =>
        riskApi.createEvidence(orgId, control.id, {
          title: evidenceForm.title,
          source: evidenceForm.source || null,
          sha256: evidenceForm.sha256 || null,
        }),
      '证据已登记',
    )
    setEvidenceForm({ title: '', source: '', sha256: '' })
    setOpenControlId('')
  }

  const lockEvidence = (evidenceId: string) => {
    if (!orgId) return
    void run(() => riskApi.lockEvidence(orgId, evidenceId), '证据已锁定')
  }

  const createReview = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    void run(() => riskApi.createAccessReview(orgId, { name: reviewForm.name, scope: reviewForm.scope, dueDate: reviewForm.dueDate || null }), '复核已创建')
    setReviewForm({ name: '', scope: 'permission', dueDate: '' })
  }

  const addReviewItem = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId || !reviewDetail) return
    void run(() => riskApi.addReviewItem(orgId, reviewDetail.id, reviewItemForm), '复核项已添加')
    setReviewItemForm({ subjectUserId: '', permissionCode: '' })
  }

  const decide = (itemId: string, decision: string) => {
    if (!orgId) return
    void run(() => riskApi.decideItem(orgId, itemId, { decision, reason: decisionReason[itemId] || undefined }), decision === 'revoke' ? '已决定撤销权限' : '已决定保留权限')
  }

  if (!orgId) return <div className="empty">请先创建或加入组织。</div>

  const totalPages = risks ? Math.max(1, Math.ceil(risks.total / (risks.size || 20))) : 1

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>风险与合规</h1>
          <p className="muted">风险登记册、控制项与证据链、访问复核</p>
        </div>
        <div className="row">
          <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(0) }} aria-label="按风险状态过滤">
            <option value="">全部状态</option>
            {RISK_STATUSES.map((item) => (
              <option key={item} value={item}>
                {riskStatusLabel[item]}
              </option>
            ))}
          </select>
          <select value={level} onChange={(event) => { setLevel(event.target.value); setPage(0) }} aria-label="按风险等级过滤">
            <option value="">全部等级</option>
            {RISK_LEVELS.map((item) => (
              <option key={item} value={item}>
                {riskLevelLabel[item]}
              </option>
            ))}
          </select>
          <button onClick={() => void load()} disabled={loading}>
            {loading ? '加载中…' : '刷新'}
          </button>
        </div>
      </header>

      {error && (
        <div className="banner error">
          {error.permissionDenied ? '权限不足：当前账号缺少该操作所需权限。' : `[${error.code}] ${error.message}`}
        </div>
      )}

      <div className="stat-grid">
        <div className="stat blue">
          <span>风险总数</span>
          <strong>{stats?.risks.total ?? '—'}</strong>
        </div>
        <div className="stat red">
          <span>逾期风险</span>
          <strong>{stats?.risks.overdue ?? '—'}</strong>
        </div>
        <div className="stat amber">
          <span>严重 / 高等级</span>
          <strong>{stats ? `${stats.risks.byLevel.critical ?? 0} / ${stats.risks.byLevel.high ?? 0}` : '—'}</strong>
        </div>
        <div className="stat indigo">
          <span>控制项（生效）</span>
          <strong>{stats ? `${stats.controls.total}（${stats.controls.active}）` : '—'}</strong>
        </div>
        <div className="stat green">
          <span>控制覆盖率</span>
          <strong>{stats ? `${(stats.controls.coverageRate * 100).toFixed(1)}%` : '—'}</strong>
        </div>
        <div className="stat slate">
          <span>证据（已锁定）</span>
          <strong>{stats ? `${stats.evidence.total}（${stats.evidence.locked}）` : '—'}</strong>
        </div>
      </div>

      <section className="card">
        <h2>风险登记册</h2>
        {loading ? (
          <div className="empty">
            <span className="spinner" /> 正在加载风险…
          </div>
        ) : !risks || risks.items.length === 0 ? (
          <div className="empty">当前筛选条件下没有风险。</div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>编码</th>
                    <th>标题</th>
                    <th>固有等级</th>
                    <th>剩余等级</th>
                    <th>状态</th>
                    <th>责任人</th>
                    <th>控制 / 证据</th>
                    <th>截止</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {risks.items.map((risk) => (
                    <tr key={risk.id}>
                      <td className="mono">{risk.code}</td>
                      <td>{risk.title}</td>
                      <td>
                        <em className="chip">{riskLevelLabel[risk.inherentLevel] ?? risk.inherentLevel}</em> {risk.inherentScore}
                      </td>
                      <td>
                        <em className="chip">{riskLevelLabel[risk.residualLevel ?? ''] ?? risk.residualLevel ?? '—'}</em> {risk.residualScore ?? '—'}
                      </td>
                      <td>{riskStatusLabel[risk.status] ?? risk.status}</td>
                      <td>{risk.ownerName ?? '—'}</td>
                      <td>
                        {risk.controlCount} / {risk.evidenceCount}
                      </td>
                      <td className={risk.overdue ? 'danger small' : 'small muted'}>{formatDate(risk.dueDate)}</td>
                      <td>
                        <button className="mini" onClick={() => void openRisk(risk.id)}>
                          详情
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row pager">
              <button className="mini" disabled={page <= 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>
                上一页
              </button>
              <span className="muted small">
                第 {page + 1} / {totalPages} 页 · 共 {risks.total} 条
              </span>
              <button className="mini" disabled={page + 1 >= totalPages} onClick={() => setPage((value) => value + 1)}>
                下一页
              </button>
            </div>
          </>
        )}
      </section>

      <div className="split">
        <form className="card form" onSubmit={createRisk}>
          <h2>登记风险</h2>
          <div className="row">
            <input placeholder="风险编码" value={riskForm.code} onChange={(event) => setRiskForm({ ...riskForm, code: event.target.value })} required />
            <input placeholder="分类" value={riskForm.category} onChange={(event) => setRiskForm({ ...riskForm, category: event.target.value })} />
          </div>
          <input placeholder="风险标题" value={riskForm.title} onChange={(event) => setRiskForm({ ...riskForm, title: event.target.value })} required />
          <div className="row">
            <select value={riskForm.probability} onChange={(event) => setRiskForm({ ...riskForm, probability: event.target.value })} aria-label="概率">
              {[1, 2, 3, 4, 5].map((value) => (
                <option key={value} value={value}>
                  概率 {value}
                </option>
              ))}
            </select>
            <select value={riskForm.impact} onChange={(event) => setRiskForm({ ...riskForm, impact: event.target.value })} aria-label="影响">
              {[1, 2, 3, 4, 5].map((value) => (
                <option key={value} value={value}>
                  影响 {value}
                </option>
              ))}
            </select>
            <input type="date" value={riskForm.dueDate} onChange={(event) => setRiskForm({ ...riskForm, dueDate: event.target.value })} aria-label="截止日期" />
          </div>
          <textarea placeholder="缓解措施" value={riskForm.mitigation} onChange={(event) => setRiskForm({ ...riskForm, mitigation: event.target.value })} />
          <button className="primary" type="submit" disabled={busy}>
            保存风险
          </button>
          <p className="muted small">等级由后端按「概率 × 影响」计算，前端不传等级。</p>
        </form>

        <section className="card">
          <h2>访问复核（{reviews.length}）</h2>
          {reviews.length === 0 ? (
            <div className="empty">还没有访问复核。</div>
          ) : (
            <ul className="list">
              {reviews.map((review) => (
                <li key={review.id}>
                  <button className="list-item" onClick={() => void openReview(review.id)}>
                    <span>
                      {review.name}
                      <em className="chip">{reviewStatusLabel[review.status] ?? review.status}</em>
                    </span>
                    <span className="muted small">
                      待决定 {review.pendingCount} / 共 {review.itemCount}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form className="form" onSubmit={createReview}>
            <h3>新建复核</h3>
            <input placeholder="复核名称" value={reviewForm.name} onChange={(event) => setReviewForm({ ...reviewForm, name: event.target.value })} required />
            <div className="row">
              <input placeholder="范围，例如 permission" value={reviewForm.scope} onChange={(event) => setReviewForm({ ...reviewForm, scope: event.target.value })} />
              <input type="date" value={reviewForm.dueDate} onChange={(event) => setReviewForm({ ...reviewForm, dueDate: event.target.value })} aria-label="复核截止日期" />
            </div>
            <button type="submit" disabled={busy}>
              创建复核
            </button>
          </form>
        </section>
      </div>

      {reviewDetail && (
        <section className="card">
          <div className="row spread">
            <h2>复核：{reviewDetail.name}</h2>
            <div className="row">
              <em className="chip">{reviewStatusLabel[reviewDetail.status] ?? reviewDetail.status}</em>
              <button className="ghost mini" onClick={() => setReviewDetail(null)}>
                收起
              </button>
            </div>
          </div>
          <p className="muted small">
            待决定 {reviewDetail.pendingCount} · 保留 {reviewDetail.keepCount} · 撤销 {reviewDetail.revokeCount} · 截止 {formatDate(reviewDetail.dueDate)}
          </p>
          {reviewDetail.items.length === 0 ? (
            <div className="empty">该复核还没有复核项。</div>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>对象</th>
                    <th>权限</th>
                    <th>来源</th>
                    <th>决定</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {reviewDetail.items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.subjectName ?? item.subjectUserId}</td>
                      <td className="mono">{item.permissionName ?? item.permissionCode}</td>
                      <td className="small muted">{item.grantSource ?? '—'}</td>
                      <td>{item.decision}</td>
                      <td>
                        <div className="row">
                          <input
                            placeholder="理由"
                            value={decisionReason[item.id] ?? ''}
                            onChange={(event) => setDecisionReason({ ...decisionReason, [item.id]: event.target.value })}
                            aria-label="决定理由"
                          />
                          <button className="mini" disabled={busy} onClick={() => decide(item.id, 'keep')}>
                            保留
                          </button>
                          <button className="mini" disabled={busy} onClick={() => decide(item.id, 'revoke')}>
                            撤销
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <form className="form" onSubmit={addReviewItem}>
            <h3>添加复核项</h3>
            <div className="row">
              <select value={reviewItemForm.subjectUserId} onChange={(event) => setReviewItemForm({ ...reviewItemForm, subjectUserId: event.target.value })} required aria-label="选择成员">
                <option value="">选择成员</option>
                {members.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.nickname}
                  </option>
                ))}
              </select>
              <input placeholder="权限编码，例如 org.member.view" value={reviewItemForm.permissionCode} onChange={(event) => setReviewItemForm({ ...reviewItemForm, permissionCode: event.target.value })} required />
              <button type="submit" disabled={busy || !reviewItemForm.subjectUserId}>
                添加
              </button>
            </div>
          </form>
        </section>
      )}

      {detail && (
        <>
          <div className="drawer-overlay" onClick={() => setDetail(null)} />
          <aside className="drawer">
            <div className="row spread">
              <h2>
                {detail.code} · {detail.title}
              </h2>
              <button className="ghost mini" onClick={() => setDetail(null)}>
                关闭
              </button>
            </div>
            <p className="muted small">
              固有 {riskLevelLabel[detail.inherentLevel] ?? detail.inherentLevel}（{detail.inherentScore}） · 剩余{' '}
              {riskLevelLabel[detail.residualLevel ?? ''] ?? '—'}（{detail.residualScore ?? '—'}） · 状态 {riskStatusLabel[detail.status] ?? detail.status}
            </p>
            {detail.description && <p>{detail.description}</p>}

            <h3>状态流转</h3>
            <div className="row">
              <input placeholder="流转备注（可选）" value={statusComment} onChange={(event) => setStatusComment(event.target.value)} />
              {(riskTransitions[detail.status] ?? []).map((target) => (
                <button key={target} className="mini" disabled={busy} onClick={() => changeRiskStatus(target)}>
                  → {riskStatusLabel[target] ?? target}
                </button>
              ))}
            </div>
            {(riskTransitions[detail.status] ?? []).length === 0 && <div className="empty">当前状态为终态，无可流转目标。</div>}

            <form className="form" onSubmit={saveRiskPatch}>
              <h3>更新风险</h3>
              <input value={riskPatch.title} onChange={(event) => setRiskPatch({ ...riskPatch, title: event.target.value })} aria-label="风险标题" required />
              <textarea value={riskPatch.mitigation} onChange={(event) => setRiskPatch({ ...riskPatch, mitigation: event.target.value })} placeholder="缓解措施" />
              <button type="submit" disabled={busy}>
                保存
              </button>
            </form>

            <h3>控制项与证据</h3>
            {detail.controls.length === 0 ? (
              <div className="empty">该风险还没有控制项。</div>
            ) : (
              <ul className="list">
                {detail.controls.map((control) => (
                  <li key={control.id} className="stack">
                    <button className="list-item" onClick={() => void openControl(control.id)}>
                      <span>
                        {control.code} · {control.title}
                        <em className="chip">{control.status}</em>
                      </span>
                      <span className="muted small">
                        证据 {control.evidenceCount} {openControlId === control.id ? '▲' : '▼'}
                      </span>
                    </button>
                    {openControlId === control.id && (
                      <div className="stack nested">
                        {(evidence[control.id] ?? []).length === 0 ? (
                          <div className="empty">该控制项还没有证据。</div>
                        ) : (
                          <ul className="list">
                            {(evidence[control.id] ?? []).map((item) => (
                              <li key={item.id}>
                                <span className="dot" />
                                <span className="grow">
                                  {item.title}
                                  <span className="muted small"> · {item.source ?? '—'} · 采集 {formatTime(item.collectedAt)}</span>
                                  {item.locked && <em className="chip done">已锁定</em>}
                                </span>
                                <button className="mini" disabled={busy || item.locked} onClick={() => lockEvidence(item.id)}>
                                  {item.locked ? '不可编辑' : '锁定'}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                        <form className="form" onSubmit={(event) => createEvidence(event, control)}>
                          <input placeholder="证据标题" value={evidenceForm.title} onChange={(event) => setEvidenceForm({ ...evidenceForm, title: event.target.value })} required />
                          <div className="row">
                            <input placeholder="来源，例如 监控导出" value={evidenceForm.source} onChange={(event) => setEvidenceForm({ ...evidenceForm, source: event.target.value })} />
                            <input placeholder="sha256（可选）" value={evidenceForm.sha256} onChange={(event) => setEvidenceForm({ ...evidenceForm, sha256: event.target.value })} />
                          </div>
                          <button type="submit" className="mini" disabled={busy}>
                            登记证据
                          </button>
                        </form>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <form className="form" onSubmit={createControl}>
              <h3>新增控制项</h3>
              <div className="row">
                <input placeholder="控制项编码" value={controlForm.code} onChange={(event) => setControlForm({ ...controlForm, code: event.target.value })} required />
                <input placeholder="频率，例如 quarterly" value={controlForm.frequency} onChange={(event) => setControlForm({ ...controlForm, frequency: event.target.value })} />
              </div>
              <input placeholder="控制项标题" value={controlForm.title} onChange={(event) => setControlForm({ ...controlForm, title: event.target.value })} required />
              <input placeholder="控制目标" value={controlForm.objective} onChange={(event) => setControlForm({ ...controlForm, objective: event.target.value })} />
              <button type="submit" disabled={busy}>
                创建控制项
              </button>
            </form>

            <h3>状态历史</h3>
            {detail.statusHistory.length === 0 ? (
              <div className="empty">暂无状态历史。</div>
            ) : (
              <ul className="list">
                {detail.statusHistory.map((entry) => (
                  <li key={entry.id}>
                    <span className="dot" />
                    {entry.fromStatus ? `${riskStatusLabel[entry.fromStatus] ?? entry.fromStatus} → ` : ''}
                    {riskStatusLabel[entry.toStatus] ?? entry.toStatus}
                    <em className="muted small"> {formatTime(entry.createdAt)}</em>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </>
      )}
    </div>
  )
}
