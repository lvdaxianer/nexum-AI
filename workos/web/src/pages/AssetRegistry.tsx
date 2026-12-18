import { useCallback, useEffect, useState } from 'react'
import { api, RequestError } from '../api'
import { useApp } from '../state'

type Asset = {
  id: string
  code: string
  name: string
  type: string
  status: string
  location?: string
  cost?: number
}

type AssetPage = { items: Asset[]; total: number; page: number; size: number }

type License = { id: string; name: string; vendor?: string; totalSeats: number; usedSeats: number }

type Certificate = { id: string; domain: string; issuer?: string; expiresAt?: string; status: string }

type Statistics = {
  total?: number
  totalCost?: number
  byType?: { key: string; count: number }[]
  licenses?: { total?: number; usedSeats?: number; totalSeats?: number }
  certificates?: { expiring30?: number; expiring14?: number; expiring7?: number }
}

const ASSET_STATUS: Record<string, string> = {
  procurement: '采购中',
  registered: '已登记',
  pending_assignment: '待分配',
  in_use: '使用中',
  maintenance: '维护中',
  frozen: '已冻结',
  transferred: '已转移',
  lost: '丢失',
  retired: '已报废',
  archived: '已归档',
}

const NEXT_STATUS: Record<string, string[]> = {
  procurement: ['registered'],
  registered: ['pending_assignment', 'in_use', 'frozen'],
  pending_assignment: ['in_use', 'lost'],
  in_use: ['maintenance', 'transferred', 'lost', 'retired'],
  maintenance: ['in_use', 'retired'],
  frozen: ['in_use', 'retired'],
  transferred: ['archived'],
  lost: ['archived'],
  retired: ['archived'],
  archived: [],
}

/**
 * 资产中心：资产生命周期、许可证分配与证书到期。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
export default function AssetRegistry() {
  const app = useApp()
  const orgId = app.organization?.id
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [assets, setAssets] = useState<Asset[]>([])
  const [total, setTotal] = useState(0)
  const [stats, setStats] = useState<Statistics | null>(null)
  const [licenses, setLicenses] = useState<License[]>([])
  const [certificates, setCertificates] = useState<Certificate[]>([])
  const [type, setType] = useState('')
  const [form, setForm] = useState({ code: '', name: '', type: 'hardware', location: '', cost: '' })
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState<Asset | null>(null)
  const [nextStatus, setNextStatus] = useState('')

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
      const query = `?organizationId=${orgId}${type ? `&type=${type}` : ''}&page=0&size=20`
      const [page, statistics, licenseRows, certificateRows] = await Promise.all([
        api.get<AssetPage>(`/assets${query}`),
        api.get<Statistics>(`/assets/statistics?organizationId=${orgId}`),
        api.get<License[]>(`/licenses?organizationId=${orgId}`),
        api.get<Certificate[]>(`/certificates?organizationId=${orgId}&expiringInDays=90`),
      ])
      setAssets(page.items ?? [])
      setTotal(page.total ?? 0)
      setStats(statistics)
      setLicenses(licenseRows ?? [])
      setCertificates(certificateRows ?? [])
    } catch (cause) {
      setError(describe(cause))
    } finally {
      setLoading(false)
    }
  }, [orgId, type])

  useEffect(() => {
    void load()
  }, [load])

  const createAsset = async () => {
    if (!orgId || !form.code.trim() || !form.name.trim()) return
    setBusy(true)
    try {
      await api.post(`/assets?organizationId=${orgId}`, {
        code: form.code.trim(),
        name: form.name.trim(),
        type: form.type,
        location: form.location.trim() || undefined,
        cost: form.cost ? Number(form.cost) : undefined,
      })
      setForm({ code: '', name: '', type: 'hardware', location: '', cost: '' })
      app.notify('资产已登记')
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const changeStatus = async () => {
    if (!orgId || !selected || !nextStatus) return
    setBusy(true)
    try {
      await api.post(`/assets/${selected.id}/status?organizationId=${orgId}`, { status: nextStatus })
      app.notify(`资产状态更新为 ${ASSET_STATUS[nextStatus] ?? nextStatus}`)
      setSelected(null)
      setNextStatus('')
      await load()
    } catch (cause) {
      app.notify(describe(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const assignLicense = async (license: License) => {
    if (!orgId) return
    setBusy(true)
    try {
      await api.post(`/licenses/${license.id}/assign?organizationId=${orgId}`, { userId: app.user?.id })
      app.notify('许可证已分配给当前用户')
      await load()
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
          <div className="crumb">资产中心</div>
          <h1>资产、许可证与证书</h1>
        </div>
        <div className="row">
          <select value={type} onChange={(event) => setType(event.target.value)}>
            <option value="">全部类型</option>
            <option value="hardware">硬件</option>
            <option value="software">软件</option>
            <option value="cloud">云资源</option>
            <option value="domain">域名</option>
            <option value="database">数据库</option>
            <option value="service_account">服务账号</option>
          </select>
          <button onClick={() => void load()} disabled={loading}>刷新</button>
        </div>
      </div>

      {error && <div className="banner danger">{error}</div>}

      <div className="stat-grid">
        <div className="stat"><span className="muted small">资产总数</span><strong>{stats?.total ?? total}</strong></div>
        <div className="stat"><span className="muted small">资产成本</span><strong>{stats?.totalCost ?? 0}</strong></div>
        <div className="stat"><span className="muted small">许可证使用</span><strong>{stats?.licenses?.usedSeats ?? 0}/{stats?.licenses?.totalSeats ?? 0}</strong></div>
        <div className="stat"><span className="muted small">30 天内到期证书</span><strong>{stats?.certificates?.expiring30 ?? 0}</strong></div>
        <div className="stat"><span className="muted small">7 天内到期证书</span><strong>{stats?.certificates?.expiring7 ?? 0}</strong></div>
      </div>

      <div className="card">
        <div className="row"><strong>登记资产</strong><span className="muted small">生命周期由后端状态机校验</span></div>
        <div className="form-grid">
          <label>资产编号<input value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} placeholder="AST-0001" /></label>
          <label>名称<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="构建服务器" /></label>
          <label>
            类型
            <select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
              <option value="hardware">硬件</option>
              <option value="software">软件</option>
              <option value="cloud">云资源</option>
              <option value="domain">域名</option>
              <option value="database">数据库</option>
              <option value="service_account">服务账号</option>
            </select>
          </label>
          <label>位置<input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} placeholder="可选" /></label>
          <label>成本<input value={form.cost} onChange={(event) => setForm({ ...form, cost: event.target.value })} placeholder="可选" /></label>
        </div>
        <div className="row right">
          <button onClick={() => void createAsset()} disabled={busy || !form.code.trim() || !form.name.trim()}>登记资产</button>
        </div>
      </div>

      {loading ? (
        <div className="empty"><span className="spinner" /> 正在加载资产…</div>
      ) : assets.length === 0 ? (
        <div className="empty">还没有资产</div>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead><tr><th>编号</th><th>名称</th><th>类型</th><th>状态</th><th>位置</th><th>操作</th></tr></thead>
            <tbody>
              {assets.map((asset) => (
                <tr key={asset.id}>
                  <td className="mono">{asset.code}</td>
                  <td>{asset.name}</td>
                  <td>{asset.type}</td>
                  <td><span className="status-in">{ASSET_STATUS[asset.status] ?? asset.status}</span></td>
                  <td>{asset.location ?? '—'}</td>
                  <td>
                    <button
                      onClick={() => {
                        setSelected(asset)
                        setNextStatus(NEXT_STATUS[asset.status]?.[0] ?? '')
                      }}
                    >
                      流转
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <div className="card">
          <div className="row">
            <strong>{selected.code} · {selected.name}</strong>
            <button className="muted" onClick={() => setSelected(null)}>关闭</button>
          </div>
          <div className="form-grid">
            <label>
              目标状态
              <select value={nextStatus} onChange={(event) => setNextStatus(event.target.value)}>
                {(NEXT_STATUS[selected.status] ?? []).map((status) => (
                  <option key={status} value={status}>{ASSET_STATUS[status] ?? status}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="row right">
            <button onClick={() => void changeStatus()} disabled={busy || !nextStatus}>提交</button>
          </div>
        </div>
      )}

      <div className="split">
        <div className="card">
          <div className="row"><strong>许可证</strong><span className="muted small">超配分配会被后端拒绝</span></div>
          {licenses.length === 0 ? <div className="empty">暂无许可证</div> : (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>名称</th><th>供应商</th><th>使用/总量</th><th>操作</th></tr></thead>
                <tbody>
                  {licenses.map((license) => (
                    <tr key={license.id}>
                      <td>{license.name}</td>
                      <td>{license.vendor ?? '—'}</td>
                      <td>{license.usedSeats}/{license.totalSeats}</td>
                      <td>
                        <button onClick={() => void assignLicense(license)} disabled={busy || license.usedSeats >= license.totalSeats}>
                          分配给我
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="row"><strong>证书到期</strong><span className="muted small">90 天内</span></div>
          {certificates.length === 0 ? <div className="empty">暂无临近到期证书</div> : (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>域名</th><th>签发方</th><th>到期时间</th></tr></thead>
                <tbody>
                  {certificates.map((certificate) => (
                    <tr key={certificate.id}>
                      <td>{certificate.domain}</td>
                      <td>{certificate.issuer ?? '—'}</td>
                      <td className="small">{certificate.expiresAt ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
