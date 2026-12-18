package com.nexum.workos.service;

import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * 组织成员身份同步。
 *
 * <p>成员加入组织后，需要补齐其在组织下全部默认工作空间的成员关系。此处统一使用单条
 * INSERT ... SELECT 批量写入，避免按工作空间循环访问数据库。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Service
public class MembershipSyncService {
  private final NamedParameterJdbcTemplate jdbc;

  /**
   * 构造成员身份同步服务。
   *
   * @param jdbc 参数化 JDBC 模板
   */
  public MembershipSyncService(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /**
   * 为新加入组织的成员批量补齐默认工作空间成员关系。
   *
   * @param organizationId 组织 ID
   * @param userId 用户 ID
   * @return 实际新增的工作空间成员关系数量
   */
  public int syncDefaultWorkspaces(UUID organizationId, UUID userId) {
    // 单条 SQL 完成"缺失才补齐"，已存在的关系由冲突子句跳过
    return jdbc.update("""
        insert into workspace_members (workspace_id, user_id, role_code)
        select w.id, :userId, 'member'
          from workspaces w
         where w.organization_id = :orgId
           and w.deleted_at is null
           and not exists (
             select 1 from workspace_members wm where wm.workspace_id = w.id and wm.user_id = :userId
           )
        on conflict do nothing
        """, Map.of("orgId", organizationId, "userId", userId));
  }

  /**
   * 移除成员在组织内所有工作空间的成员关系。
   *
   * @param organizationId 组织 ID
   * @param userId 用户 ID
   * @return 实际删除的关系数量
   */
  public int removeFromOrganizationWorkspaces(UUID organizationId, UUID userId) {
    // 单条 DELETE ... IN 子查询批量清理，避免逐个工作空间删除
    return jdbc.update("""
        delete from workspace_members
         where user_id = :userId
           and workspace_id in (select id from workspaces where organization_id = :orgId)
        """, Map.of("orgId", organizationId, "userId", userId));
  }
}
