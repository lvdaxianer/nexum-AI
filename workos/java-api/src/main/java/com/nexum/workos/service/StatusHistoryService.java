package com.nexum.workos.service;

import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.domain.Task;
import com.nexum.workos.domain.TaskStatusHistory;
import com.nexum.workos.repo.TaskStatusHistoryRepository;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * 任务状态历史写入。
 *
 * <p>所有状态变化（普通更新、批量更新、审批、创建）都会留下一条历史，SLA 与审批耗时统计只读这张表，
 * 避免在统计接口里扫描 tasks 的当前状态而丢失时间维度。</p>
 *
 * <p>排序一律以数据库单调序列 {@code seq} 为准，不用 {@code created_at}：多实例或宿主机 NTP 微调时
 * 墙钟可能出现毫秒级回拨，按时间排序会取到错误的历史行（长时演练中已观测到 1 例时间倒挂）。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Service
public class StatusHistoryService {
  private final TaskStatusHistoryRepository history;
  private final NamedParameterJdbcTemplate jdbc;

  public StatusHistoryService(TaskStatusHistoryRepository history, NamedParameterJdbcTemplate jdbc) {
    this.history = history;
    this.jdbc = jdbc;
  }

  /**
   * 记录一次状态变化。
   *
   * @param task 任务（需已带 projectId / organizationId）
   * @param from 变更前状态，首次创建时为 null
   * @param to 变更后状态
   * @param actor 操作者，系统任务可为 null
   * @param reason 原因
   * @param source 来源：create / manual / bulk / approval
   */
  public void record(Task task, String from, String to, CurrentUser actor, String reason, String source) {
    TaskStatusHistory row = new TaskStatusHistory();
    row.setOrganizationId(task.getOrganizationId());
    row.setProjectId(task.getProjectId());
    row.setTaskId(task.getId());
    row.setFromStatus(from);
    row.setToStatus(to);
    if (actor != null) {
      row.setActorId(actor.id());
      row.setActorName(actor.username());
    }
    row.setReason(reason);
    row.setSource(source == null ? "manual" : source);
    history.save(row);
  }

  /**
   * 查询任务最近一次状态变化前的状态，用于「恢复完成」回退到进入完成状态之前的状态。
   *
   * @param taskId 任务 ID
   * @return 最近一条历史的 from_status，没有历史返回 null
   */
  public String lastFromStatus(UUID taskId) {
    List<String> rows = jdbc.query("""
        select from_status from task_status_history
         where task_id = :taskId and from_status is not null
         order by seq desc limit 1
        """, Map.of("taskId", taskId), (rs, i) -> rs.getString(1));
    return rows.isEmpty() ? null : rows.get(0);
  }

  /**
   * 查询任务进入某状态的时间点，用于计算审批/阻塞耗时。
   *
   * @param taskId 任务 ID
   * @param status 状态
   * @return 最近一次进入该状态的历史记录，找不到返回 null
   */
  public Instant lastEnteredAt(UUID taskId, String status) {
    List<Instant> rows = jdbc.query("""
        select created_at from task_status_history
         where task_id = :taskId and to_status = :status
         order by seq desc limit 1
        """, Map.of("taskId", taskId, "status", status),
        (rs, i) -> rs.getTimestamp("created_at").toInstant());
    return rows.isEmpty() ? null : rows.get(0);
  }
}
