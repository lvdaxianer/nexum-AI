import { useCallback, useEffect, useState } from 'react'
import { api, formatDate, formatTime, type Member, type Organization as Org, type Workspace } from '../api'
import { useApp } from '../state'

type Department = { id: string; name: string; code?: string; parent_id?: string; member_count?: number }
type Team = { id: string; name: string; description?: string; department_id?: string; member_count?: number }
type StatisticsPoint = { department: string; members: number; org_tasks: number }

const ROLES = [
  { code: 'owner', label: '所有者' },
  { code: 'admin', label: '管理员' },
  { code: 'manager', label: '经理' },
  { code: 'member', label: '成员' },
  { code: 'guest', label: '访客' },
]

export default function Organization() {
  const app = useApp()
  const [detail, setDetail] = useState<Org | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [stats, setStats] = useState<StatisticsPoint[]>([])
  const [invite, setInvite] = useState({ identifier: '', roleCode: 'member' })
  const [dept, setDept] = useState({ name: '', code: '' })
  const [team, setTeam] = useState({ name: '', description: '', departmentId: '' })
  const [workspace, setWorkspace] = useState({ name: '', code: '', description: '' })
  const [newOrg, setNewOrg] = useState({ name: '', code: '', industry: '' })
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'members' | 'structure' | 'workspaces' | 'stats'>('members')

  const orgId = app.organization?.id

  const load = useCallback(async () => {
    if (!orgId) return
    setError(null)
    try {
      const [org, memberList, deptList, teamList, statList] = await Promise.all([
        api.get<Org>(`/organizations/${orgId}`),
        api.get<Member[]>(`/organizations/${orgId}/members`),
        api.get<Department[]>(`/organizations/${orgId}/departments`).catch(() => [] as Department[]),
        api.get<Team[]>(`/organizations/${orgId}/teams`).catch(() => [] as Team[]),
        api.get<StatisticsPoint[]>(`/organizations/${orgId}/statistics`).catch(() => [] as StatisticsPoint[]),
      ])
      setDetail(org)
      setMembers(memberList)
      setDepartments(deptList)
      setTeams(teamList)
      setStats(statList)
    } catch (cause) {
      setError((cause as Error).message)
    }
  }, [orgId])

  useEffect(() => {
    void load()
  }, [load])

  const createOrganization = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    try {
      await api.post<Org>('/organizations', {
        name: newOrg.name,
        code: newOrg.code,
        industry: newOrg.industry || null,
      })
      setNewOrg({ name: '', code: '', industry: '' })
      await app.refresh()
      app.notify('组织已创建')
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  if (!orgId) {
    return (
      <div className="page">
        <header className="page-head">
          <div>
            <h1>组织</h1>
            <p className="muted">尚未加入任何组织</p>
          </div>
        </header>
        {error && <div className="banner error">{error}</div>}
        <form className="card form-grid" onSubmit={createOrganization}>
          <h2 className="span-2">创建你的组织</h2>
          <label>
            组织名称
            <input value={newOrg.name} onChange={(event) => setNewOrg({ ...newOrg, name: event.target.value })} required />
          </label>
          <label>
            组织编码
            <input value={newOrg.code} onChange={(event) => setNewOrg({ ...newOrg, code: event.target.value.toLowerCase() })} required placeholder="如 nexum" />
          </label>
          <label className="span-2">
            所属行业
            <input value={newOrg.industry} onChange={(event) => setNewOrg({ ...newOrg, industry: event.target.value })} placeholder="如 software" />
          </label>
          <div className="span-2 row end">
            <button className="primary" type="submit">创建组织</button>
          </div>
          <p className="muted small span-2">创建后会自动生成默认工作空间，你将成为组织所有者。</p>
        </form>
      </div>
    )
  }

  const inviteMember = async (event: React.FormEvent) => {
    event.preventDefault()
    try {
      await api.post(`/organizations/${orgId}/members/invite`, invite)
      setInvite({ identifier: '', roleCode: 'member' })
      app.notify('邀请已发送')
      await load()
      await app.refresh()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  const removeMember = async (userId: string) => {
    if (!window.confirm('确认移除该成员？')) return
    try {
      await api.del(`/organizations/${orgId}/members/${userId}`)
      await load()
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{detail?.name ?? app.organization?.name}</h1>
          <p className="muted">
            编码 {detail?.code} · {detail?.plan ?? '—'} 套餐 · {members.length} 位成员 · 创建于 {formatDate((detail as unknown as { createdAt?: string })?.createdAt ?? null)}
          </p>
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}

      <details className="card">
        <summary>＋ 创建新的组织</summary>
        <form className="form-grid" onSubmit={createOrganization}>
          <label>
            组织名称
            <input value={newOrg.name} onChange={(event) => setNewOrg({ ...newOrg, name: event.target.value })} required />
          </label>
          <label>
            组织编码
            <input value={newOrg.code} onChange={(event) => setNewOrg({ ...newOrg, code: event.target.value.toLowerCase() })} required />
          </label>
          <label>
            所属行业
            <input value={newOrg.industry} onChange={(event) => setNewOrg({ ...newOrg, industry: event.target.value })} />
          </label>
          <div className="row end" style={{ alignItems: 'flex-end' }}>
            <button className="primary" type="submit">创建</button>
          </div>
        </form>
      </details>

      <div className="tabs">
        <button className={tab === 'members' ? 'tab active' : 'tab'} onClick={() => setTab('members')}>成员</button>
        <button className={tab === 'structure' ? 'tab active' : 'tab'} onClick={() => setTab('structure')}>部门与团队</button>
        <button className={tab === 'workspaces' ? 'tab active' : 'tab'} onClick={() => setTab('workspaces')}>工作空间</button>
        <button className={tab === 'stats' ? 'tab active' : 'tab'} onClick={() => setTab('stats')}>活跃统计</button>
      </div>

      {tab === 'members' && (
        <>
          <form className="card row" onSubmit={inviteMember}>
            <input placeholder="用户名 / 邮箱" value={invite.identifier} onChange={(event) => setInvite({ ...invite, identifier: event.target.value })} required />
            <select value={invite.roleCode} onChange={(event) => setInvite({ ...invite, roleCode: event.target.value })}>
              {ROLES.map((role) => (
                <option key={role.code} value={role.code}>{role.label}</option>
              ))}
            </select>
            <button className="primary" type="submit">邀请成员</button>
          </form>
          <section className="card">
            <table className="table">
              <thead>
                <tr><th>成员</th><th>邮箱</th><th>角色</th><th>状态</th><th>加入时间</th><th /></tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.userId}>
                    <td>
                      <strong>{member.nickname}</strong>
                      <span className="muted small"> @{member.username}</span>
                    </td>
                    <td className="muted">{member.email ?? '—'}</td>
                    <td>{ROLES.find((role) => role.code === member.roleCode)?.label ?? member.roleCode}</td>
                    <td><span className="chip active">{member.status === 'disabled' ? '已停用' : '正常'}</span></td>
                    <td className="muted small">{(member as unknown as { joinedAt?: string }).joinedAt ? formatTime((member as unknown as { joinedAt: string }).joinedAt) : '—'}</td>
                    <td>
                      <button className="ghost small" onClick={() => void removeMember(member.userId)}>移除</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}

      {tab === 'structure' && (
        <div className="split">
          <section className="card">
            <h2>部门</h2>
            <form className="row" onSubmit={async (event) => {
              event.preventDefault()
              try {
                await api.post(`/organizations/${orgId}/departments`, dept)
                setDept({ name: '', code: '' })
                await load()
              } catch (cause) {
                setError((cause as Error).message)
              }
            }}>
              <input placeholder="部门名称" value={dept.name} onChange={(event) => setDept({ ...dept, name: event.target.value })} required />
              <input placeholder="编码" value={dept.code} onChange={(event) => setDept({ ...dept, code: event.target.value })} />
              <button className="ghost" type="submit">新增</button>
            </form>
            <ul className="list">
              {departments.map((item) => (
                <li key={item.id}>
                  <span className="dot" />
                  <div><strong>{item.name}</strong><div className="muted small">{item.code ?? '—'}</div></div>
                </li>
              ))}
              {departments.length === 0 && <p className="empty small">暂无部门</p>}
            </ul>
          </section>

          <section className="card">
            <h2>团队</h2>
            <form className="row" onSubmit={async (event) => {
              event.preventDefault()
              try {
                await api.post(`/organizations/${orgId}/teams`, {
                  name: team.name,
                  description: team.description || null,
                  departmentId: team.departmentId || null,
                })
                setTeam({ name: '', description: '', departmentId: '' })
                await load()
              } catch (cause) {
                setError((cause as Error).message)
              }
            }}>
              <input placeholder="团队名称" value={team.name} onChange={(event) => setTeam({ ...team, name: event.target.value })} required />
              <select value={team.departmentId} onChange={(event) => setTeam({ ...team, departmentId: event.target.value })}>
                <option value="">不归属部门</option>
                {departments.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
              <button className="ghost" type="submit">新增</button>
            </form>
            <ul className="list">
              {teams.map((item) => (
                <li key={item.id}>
                  <span className="dot" />
                  <div><strong>{item.name}</strong><div className="muted small">{item.description ?? '—'}</div></div>
                </li>
              ))}
              {teams.length === 0 && <p className="empty small">暂无团队</p>}
            </ul>
          </section>
        </div>
      )}

      {tab === 'workspaces' && (
        <>
          <form className="card row" onSubmit={async (event) => {
            event.preventDefault()
            try {
              await api.post(`/workspaces?organizationId=${orgId}`, workspace)
              setWorkspace({ name: '', code: '', description: '' })
              await app.refresh()
              app.notify('工作空间已创建')
            } catch (cause) {
              setError((cause as Error).message)
            }
          }}>
            <input placeholder="工作空间名称" value={workspace.name} onChange={(event) => setWorkspace({ ...workspace, name: event.target.value })} required />
            <input placeholder="编码" value={workspace.code} onChange={(event) => setWorkspace({ ...workspace, code: event.target.value.toUpperCase() })} required />
            <input placeholder="描述" value={workspace.description} onChange={(event) => setWorkspace({ ...workspace, description: event.target.value })} />
            <button className="primary" type="submit">新建</button>
          </form>
          <div className="project-grid">
            {app.workspaces.map((item: Workspace) => (
              <div key={item.id} className="project-card">
                <div className="project-card-head">
                  <strong>{item.name}</strong>
                  {item.isDefault && <span className="chip active">默认</span>}
                </div>
                <p className="muted small">{item.code} · {item.description || '暂无描述'}</p>
              </div>
            ))}
            {app.workspaces.length === 0 && <p className="empty">还没有工作空间</p>}
          </div>
        </>
      )}

      {tab === 'stats' && (
        <section className="card">
          <h2>部门维度统计</h2>
          <p className="muted small">按部门统计成员数量与组织内任务总量</p>
          {stats.length === 0 ? (
            <p className="empty">还没有部门数据，请先在「部门与团队」中创建部门。</p>
          ) : (
            <table className="table">
              <thead><tr><th>部门</th><th>成员数</th><th>组织任务数</th></tr></thead>
              <tbody>
                {stats.map((point) => (
                  <tr key={point.department}>
                    <td>{point.department}</td>
                    <td>{point.members}</td>
                    <td>{point.org_tasks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  )
}
