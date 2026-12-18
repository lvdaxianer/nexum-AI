import { useCallback, useEffect, useState } from 'react'
import {
  api,
  assetApi,
  assetStatusLabel,
  assetTransitions,
  assetTypeLabel,
  describeError,
  formatDate,
  formatTime,
  type Asset,
  type AssetStatistics,
  type Certificate,
  type ErrorInfo,
  type License,
  type Member,
  type PageResult,
} from '../api'
import { useApp } from '../state'

const ASSET_TYPES = ['hardware', 'software', 'cloud', 'domain', 'certificate', 'database', 'service_account', 'third_party', 'contract', 'knowledge']
const ASSET_STATUSES = ['procurement', 'registered', 'pending_assignment', 'in_use', 'maintenance', 'frozen', 'transferred', 'lost', 'retired', 'archived']

export default function AssetRegistry() {
  const app = useApp()
  const orgId = app.organization?.id

  const [stats, setStats] = useState<AssetStatistics | null>(null)
  const [assets, setAssets] = useState<PageResult<Asset> | null>(null)
  const [licenses, setLicenses] = useState<License[]>([])
  const [certificates, setCertificates] = useState<Certificate[]>([])
  const [members, setMembers] = useState<Member[]>([])

  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)

  const [selected, setSelected] = useState<Asset | null>(null)
  const [targetStatus, setTargetStatus] = useState('')
  const [statusNote, setStatusNote] = useState('')
  const [licenseUser, setLicenseUser] = useState<Record<string, string>>({})

  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ErrorInfo | null>(null)

  const [assetForm, setAssetForm] = useState({ code: '', name: '', type: 'hardware', vendor: '', location: '', confidentiality: 'internal', warrantyUntil: '' })
  const [licenseForm, setLicenseForm] = useState({ name: '', vendor: '', totalSeats: '10', renewAt: '' })
  const [certForm, setCertForm] = useState({ domain: '', issuer: '', serialNo: '', expiresAt: '' })

  const load = useCallback(async () => {
    if (!orgId) return
    setLoading(true)
    setError(null)
    try {
      const [stat, assetPage, licenseList, certList, memberList] = await Promise.all([
        assetApi.statistics(orgId),
        assetApi.assets(orgId, { type, status, page, size: 20 }),
        assetApi.licenses(orgId),
        assetApi.certificates(orgId, 90),
        api.get<Member[]>(`/organizations/${orgId}/members`),
      ])
      setStats(stat)
      setAssets(assetPage)
      setLicenses(licenseList)
      setCertificates(certList)
      setMembers(memberList)
      setSelected((current) => (current ? assetPage.items.find((item) => item.id === current.id) ?? current : current))
    } catch (cause) {
      setError(describeError(cause))
    } finally {
      setLoading(false)
    }
  }, [orgId, type, status, page])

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
    } catch (cause) {
      const info = describeError(cause)
      setError(info)
      app.notify(info.permissionDenied ? '权限不足' : info.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const selectAsset = async (id: string) => {
    if (!orgId) return
    try {
      const asset = await assetApi.assetDetail(orgId, id)
      setSelected(asset)
      setTargetStatus(asset.status)
      setStatusNote('')
      setError(null)
    } catch (cause) {
      setError(describeError(cause))
    }
  }

  const changeStatus = (asset: Asset, target: string) => {
    if (!orgId) return
    void run(() => assetApi.changeAssetStatus(orgId, asset.id, { status: target, note: statusNote || undefined }), `资产状态已变更为${assetStatusLabel[target] ?? target}`)
  }

  const createAsset = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    void run(
      () =>
        assetApi.createAsset(orgId, {
          code: assetForm.code,
          name: assetForm.name,
          type: assetForm.type,
          vendor: assetForm.vendor || null,
          location: assetForm.location || null,
          confidentiality: assetForm.confidentiality,
          warrantyUntil: assetForm.warrantyUntil || null,
        }),
      '资产已登记',
    )
    setAssetForm({ code: '', name: '', type: 'hardware', vendor: '', location: '', confidentiality: 'internal', warrantyUntil: '' })
  }

  const createLicense = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    void run(
      () =>
        assetApi.createLicense(orgId, {
          name: licenseForm.name,
          vendor: licenseForm.vendor || null,
          totalSeats: Number(licenseForm.totalSeats),
          renewAt: licenseForm.renewAt || null,
        }),
      '许可证已创建',
    )
    setLicenseForm({ name: '', vendor: '', totalSeats: '10', renewAt: '' })
  }

  const assignLicense = (license: License) => {
    if (!orgId) return
    const userId = licenseUser[license.id]
    if (!userId) return
    void run(() => assetApi.assignLicense(orgId, license.id, { userId }), '席位已分配')
  }

  const createCertificate = (event: React.FormEvent) => {
    event.preventDefault()
    if (!orgId) return
    void run(
      () =>
        assetApi.createCertificate(orgId, {
          domain: certForm.domain,
          issuer: certForm.issuer || null,
          serialNo: certForm.serialNo,
          expiresAt: certForm.expiresAt,
        }),
      '证书已登记',
    )
    setCertForm({ domain: '', issuer: '', serialNo: '', expiresAt: '' })
  }

  if (!orgId) return <div className="empty">请先创建或加入组织。</div>

  const totalPages = assets ? Math.max(1, Math.ceil(assets.total / (assets.size || 20))) : 1

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>资产中心</h1>
          <p className="muted">资产台账、生命周期、许可证席位与证书到期</p>
        </div>
        <div className="row">
          <select value={type} onChange={(event) => { setType(event.target.value); setPage(0) }} aria-label="按资产类型过滤">
            <option value="">全部类型</option>
            {ASSET_TYPES.map((item) => (
              <option key={item} value={item}>
                {assetTypeLabel[item]}
              </option>
            ))}
          </select>
          <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(0) }} aria-label="按资产状态过滤">
            <option value="">全部状态</option>
            {ASSET_STATUSES.map((item) => (
              <option key={item} value={item}>
                {assetStatusLabel[item]}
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
          <span>资产总数</span>
          <strong>{stats?.total ?? '—'}</strong>
        </div>
        <div className="stat green">
          <span>使用中</span>
          <strong>{stats?.inUse ?? '—'}</strong>
        </div>
        <div className="stat amber">
          <span>保修已过期</span>
          <strong>{stats?.warrantyExpired ?? '—'}</strong>
        </div>
        <div className="stat indigo">
          <span>许可证席位（已用/总数）</span>
          <strong>{stats ? `${stats.licenseSeats.usedSeats} / ${stats.licenseSeats.totalSeats}` : '—'}</strong>
        </div>
        <div className="stat red">
          <span>证书 30 天内到期</span>
          <strong>{stats?.certificatesExpiring.in30Days ?? '—'}</strong>
        </div>
        <div className="stat slate">
          <span>已退役</span>
          <strong>{stats?.retired ?? '—'}</strong>
        </div>
      </div>

      <section className="card">
        <h2>资产台账</h2>
        {loading ? (
          <div className="empty">
            <span className="spinner" /> 正在加载资产…
          </div>
        ) : !assets || assets.items.length === 0 ? (
          <div className="empty">当前筛选条件下没有资产。</div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>编码</th>
                    <th>名称</th>
                    <th>类型</th>
                    <th>状态</th>
                    <th>密级</th>
                    <th>保修至</th>
                    <th>登记时间</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {assets.items.map((asset) => (
                    <tr key={asset.id}>
                      <td className="mono">{asset.code}</td>
                      <td>{asset.name}</td>
                      <td>{assetTypeLabel[asset.type] ?? asset.type}</td>
                      <td>{assetStatusLabel[asset.status] ?? asset.status}</td>
                      <td>{asset.confidentiality ?? '—'}</td>
                      <td className="small muted">{formatDate(asset.warrantyUntil)}</td>
                      <td className="small muted">{formatTime(asset.createdAt)}</td>
                      <td>
                        <button className="mini" onClick={() => void selectAsset(asset.id)}>
                          流转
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
                第 {page + 1} / {totalPages} 页 · 共 {assets.total} 条
              </span>
              <button className="mini" disabled={page + 1 >= totalPages} onClick={() => setPage((value) => value + 1)}>
                下一页
              </button>
            </div>
          </>
        )}
      </section>

      {selected && (
        <section className="card">
          <div className="row spread">
            <h2>
              {selected.code} · {selected.name}
            </h2>
            <div className="row">
              <em className="chip">{assetStatusLabel[selected.status] ?? selected.status}</em>
              <button className="ghost mini" onClick={() => setSelected(null)}>
                收起
              </button>
            </div>
          </div>
          <p className="muted small">
            类型 {assetTypeLabel[selected.type] ?? selected.type} · 密级 {selected.confidentiality ?? '—'} · 供应商 {selected.vendor ?? '—'} · 位置 {selected.location ?? '—'}
          </p>
          <h3>生命周期流转</h3>
          <div className="row">
            <input placeholder="流转备注（可选）" value={statusNote} onChange={(event) => setStatusNote(event.target.value)} />
            {(assetTransitions[selected.status] ?? []).map((target) => (
              <button key={target} className="mini" disabled={busy} onClick={() => changeStatus(selected, target)}>
                → {assetStatusLabel[target] ?? target}
              </button>
            ))}
          </div>
          <div className="row">
            <select value={targetStatus} onChange={(event) => setTargetStatus(event.target.value)} aria-label="选择目标状态">
              {ASSET_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {assetStatusLabel[item]}
                </option>
              ))}
            </select>
            <button className="mini" disabled={busy} onClick={() => changeStatus(selected, targetStatus)}>
              执行流转
            </button>
            <span className="muted small">非法流转会由后端返回 409 并在此展示。</span>
          </div>
        </section>
      )}

      <div className="split">
        <form className="card form" onSubmit={createAsset}>
          <h2>登记资产</h2>
          <div className="row">
            <input placeholder="资产编码" value={assetForm.code} onChange={(event) => setAssetForm({ ...assetForm, code: event.target.value })} required />
            <input placeholder="资产名称" value={assetForm.name} onChange={(event) => setAssetForm({ ...assetForm, name: event.target.value })} required />
          </div>
          <div className="row">
            <select value={assetForm.type} onChange={(event) => setAssetForm({ ...assetForm, type: event.target.value })} aria-label="资产类型">
              {ASSET_TYPES.map((item) => (
                <option key={item} value={item}>
                  {assetTypeLabel[item]}
                </option>
              ))}
            </select>
            <select value={assetForm.confidentiality} onChange={(event) => setAssetForm({ ...assetForm, confidentiality: event.target.value })} aria-label="密级">
              {['public', 'internal', 'confidential', 'secret'].map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <div className="row">
            <input placeholder="供应商" value={assetForm.vendor} onChange={(event) => setAssetForm({ ...assetForm, vendor: event.target.value })} />
            <input placeholder="位置" value={assetForm.location} onChange={(event) => setAssetForm({ ...assetForm, location: event.target.value })} />
          </div>
          <input type="date" value={assetForm.warrantyUntil} onChange={(event) => setAssetForm({ ...assetForm, warrantyUntil: event.target.value })} aria-label="保修截止日" />
          <button className="primary" type="submit" disabled={busy}>
            登记资产
          </button>
        </form>

        <section className="card">
          <h2>许可证（{licenses.length}）</h2>
          {licenses.length === 0 ? (
            <div className="empty">还没有许可证。</div>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>名称</th>
                    <th>席位</th>
                    <th>续订</th>
                    <th>状态</th>
                    <th>分配</th>
                  </tr>
                </thead>
                <tbody>
                  {licenses.map((license) => (
                    <tr key={license.id}>
                      <td>{license.name}</td>
                      <td>
                        {license.usedSeats} / {license.totalSeats}
                      </td>
                      <td className="small muted">{formatDate(license.renewAt)}</td>
                      <td>{license.status}</td>
                      <td>
                        <div className="row">
                          <select
                            value={licenseUser[license.id] ?? ''}
                            onChange={(event) => setLicenseUser({ ...licenseUser, [license.id]: event.target.value })}
                            aria-label="选择被分配成员"
                          >
                            <option value="">选择成员</option>
                            {members.map((member) => (
                              <option key={member.userId} value={member.userId}>
                                {member.nickname}
                              </option>
                            ))}
                          </select>
                          <button className="mini" disabled={busy || !licenseUser[license.id]} onClick={() => assignLicense(license)}>
                            分配
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <form className="form" onSubmit={createLicense}>
            <h3>新建许可证</h3>
            <div className="row">
              <input placeholder="许可证名称" value={licenseForm.name} onChange={(event) => setLicenseForm({ ...licenseForm, name: event.target.value })} required />
              <input placeholder="供应商" value={licenseForm.vendor} onChange={(event) => setLicenseForm({ ...licenseForm, vendor: event.target.value })} />
            </div>
            <div className="row">
              <input type="number" min="0" value={licenseForm.totalSeats} onChange={(event) => setLicenseForm({ ...licenseForm, totalSeats: event.target.value })} aria-label="席位总数" />
              <input type="date" value={licenseForm.renewAt} onChange={(event) => setLicenseForm({ ...licenseForm, renewAt: event.target.value })} aria-label="续订日期" />
            </div>
            <button type="submit" disabled={busy}>
              创建许可证
            </button>
          </form>
        </section>
      </div>

      <section className="card">
        <h2>证书到期（90 天内，{certificates.length}）</h2>
        {certificates.length === 0 ? (
          <div className="empty">90 天内没有即将到期的证书。</div>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>域名</th>
                  <th>签发机构</th>
                  <th>序列号</th>
                  <th>到期日</th>
                  <th>自动续期</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                {certificates.map((cert) => (
                  <tr key={cert.id}>
                    <td>{cert.domain}</td>
                    <td>{cert.issuer ?? '—'}</td>
                    <td className="mono small">{cert.serialNo}</td>
                    <td className="danger small">{formatDate(cert.expiresAt)}</td>
                    <td>{cert.autoRenew ? '是' : '否'}</td>
                    <td>{cert.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <form className="form" onSubmit={createCertificate}>
          <h3>登记证书</h3>
          <div className="row">
            <input placeholder="域名" value={certForm.domain} onChange={(event) => setCertForm({ ...certForm, domain: event.target.value })} required />
            <input placeholder="签发机构" value={certForm.issuer} onChange={(event) => setCertForm({ ...certForm, issuer: event.target.value })} />
          </div>
          <div className="row">
            <input placeholder="序列号" value={certForm.serialNo} onChange={(event) => setCertForm({ ...certForm, serialNo: event.target.value })} required />
            <input type="date" value={certForm.expiresAt} onChange={(event) => setCertForm({ ...certForm, expiresAt: event.target.value })} required aria-label="到期日" />
          </div>
          <button type="submit" disabled={busy}>
            登记证书
          </button>
        </form>
      </section>
    </div>
  )
}
