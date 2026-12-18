package com.nexum.workos.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.domain.ExportJob;
import com.nexum.workos.domain.Project;
import com.nexum.workos.repo.ExportJobRepository;
import com.nexum.workos.security.Perm;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.RejectedExecutionException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.task.TaskExecutor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 异步导出服务。
 *
 * <p>导出不把结果放内存：任务在后台线程里用 PG 游标（{@code autoCommit=false} + {@code fetchSize}）逐行取数并写
 * CSV 文件，每 500 行回写一次进度，数据库只保存状态与文件位置。</p>
 *
 * <p>可靠性：状态机 {@code queued → running → succeeded|failed}；失败保留错误信息与尝试次数，允许重试（默认
 * 最多 3 次）。进程重启时遗留的 running/queued 任务由 {@code ExportRecoveryRunner} 标记为 failed，避免永远卡住。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Service
public class ExportService {
  private static final Logger log = LoggerFactory.getLogger(ExportService.class);
  /** 进度回写间隔（行） */
  private static final int PROGRESS_EVERY = 500;
  /** 支持的导出类型 */
  private static final List<String> TYPES = List.of("tasks", "approvals", "audit");

  /** 读取导出任务时的最大重试次数（容忍提交可见性延迟） */
  private static final int FIND_RETRY_TIMES = 5;

  /** 读取导出任务的重试间隔（毫秒） */
  private static final long FIND_RETRY_INTERVAL_MILLIS = 100L;

  private final ExportJobRepository jobs;
  private final ProjectService projects;
  private final AuditService audit;
  private final NamedParameterJdbcTemplate jdbc;
  private final JdbcTemplate plainJdbc;
  private final TransactionTemplate txTemplate;
  private final TransactionTemplate progressTx;
  private final TaskExecutor executor;
  private final ObjectMapper objectMapper;
  private final Path exportDir;
  private final int fetchSize;

  /**
   * 构造导出服务。
   *
   * @param jobs 导出任务仓库
   * @param projects 项目服务
   * @param audit 审计服务
   * @param jdbc 命名参数模板
   * @param plainJdbc 位置参数模板（流式游标）
   * @param txTemplate 事务模板（关闭自动提交以启用游标）
   * @param executor 导出线程池
   * @param objectMapper JSON 序列化
   * @param exportDir 导出目录
   * @param fetchSize JDBC 游标批量
   */
  public ExportService(ExportJobRepository jobs, ProjectService projects, AuditService audit,
      NamedParameterJdbcTemplate jdbc, JdbcTemplate plainJdbc, TransactionTemplate txTemplate,
      org.springframework.transaction.PlatformTransactionManager txManager,
      @Qualifier("exportExecutor") TaskExecutor executor, ObjectMapper objectMapper,
      @Value("${workos.export.dir:artifacts/exports}") String exportDir,
      @Value("${workos.export.fetch-size:500}") int fetchSize) {
    this.jobs = jobs;
    this.projects = projects;
    this.audit = audit;
    this.jdbc = jdbc;
    this.plainJdbc = plainJdbc;
    this.txTemplate = txTemplate;
    this.progressTx = new TransactionTemplate(txManager);
    this.progressTx.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.executor = executor;
    this.objectMapper = objectMapper;
    this.exportDir = Paths.get(exportDir).toAbsolutePath();
    this.fetchSize = fetchSize;
  }

  /** 导出任务视图 */
  public record ExportView(UUID id, UUID projectId, String type, String status, long totalRows, long exportedRows,
      int attempts, int maxAttempts, String errorMessage, Long fileSizeBytes, UUID requestedBy,
      Instant createdAt, Instant startedAt, Instant finishedAt, int progressPercent) {}

  /**
   * 创建导出任务并投递到后台线程池。
   *
   * @param user 当前用户
   * @param projectId 项目 ID
   * @param type tasks / approvals / audit
   * @param from 时间范围起点（可空）
   * @param to 时间范围终点（可空）
   * @param idempotencyKey 幂等键，重复提交返回原任务
   * @return 导出任务视图
   */
  @Transactional
  public ExportView create(CurrentUser user, UUID projectId, String type, Instant from, Instant to,
      String idempotencyKey) {
    Project project = projects.requireProject(user, projectId, Perm.PROJECT_EXPORT);
    String normalized = type == null ? "" : type.trim().toLowerCase();
    if (!TYPES.contains(normalized)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "不支持的导出类型：" + type);
    }
    if (from != null && to != null && !from.isBefore(to)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "时间范围起点必须早于终点");
    }
    if (idempotencyKey != null && !idempotencyKey.isBlank()) {
      ExportJob existing = jobs.findByProjectIdAndIdempotencyKey(projectId, idempotencyKey.trim()).orElse(null);
      if (existing != null) return map(existing);
    }
    ExportJob job = new ExportJob();
    job.setOrganizationId(project.getOrganizationId());
    job.setProjectId(projectId);
    job.setType(normalized);
    job.setFormat("csv");
    job.setStatus("queued");
    job.setParams(toJson(from, to));
    job.setTotalRows(0);
    job.setExportedRows(0);
    job.setAttempts(0);
    job.setMaxAttempts(3);
    job.setRequestedBy(user.id());
    job.setRequestedByName(user.username());
    job.setIdempotencyKey(idempotencyKey == null || idempotencyKey.isBlank() ? null : idempotencyKey.trim());
    try {
      job = jobs.saveAndFlush(job);
    } catch (org.springframework.dao.DataIntegrityViolationException duplicate) {
      return jobs.findByProjectIdAndIdempotencyKey(projectId, idempotencyKey.trim()).map(this::map)
          .orElseThrow(() -> duplicate);
    }
    audit.log(project.getOrganizationId(), user, "project", "export.create", "export", job.getId(), "success");
    submit(job.getId());
    log.info("export created id={} project={} type={} from={} to={}", job.getId(), projectId, normalized, from, to);
    return map(job);
  }

  /**
   * 投递导出任务。
   *
   * <p>{@code create} 与 {@code retry} 都在事务内执行，若直接投递，后台线程可能先于事务提交执行
   * {@code find(jobId)} 而读不到记录，任务会被静默丢弃并永久停在 queued。因此事务内注册
   * {@code afterCommit} 回调，提交成功后再投递；非事务上下文直接投递。</p>
   *
   * @param jobId 导出任务 ID
   */
  private void submit(UUID jobId) {
    if (TransactionSynchronizationManager.isSynchronizationActive()) {
      TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
        @Override
        public void afterCommit() {
          dispatch(jobId);
        }
      });
      return;
    }
    dispatch(jobId);
  }

  /**
   * 把导出任务交给后台线程池执行。
   *
   * <p>队列满时不抛错也不丢标记，只记录告警并保留 {@code queued} 状态：任务本身仍在库中，
   * 客户端可用 {@code POST /exports/{id}/retry} 或下次调度重新排队。</p>
   *
   * @param jobId 导出任务 ID
   */
  private void dispatch(UUID jobId) {
    try {
      executor.execute(() -> run(jobId));
    } catch (RejectedExecutionException rejected) {
      // 队列满：保留 queued 状态，客户端可稍后重试，不吞掉错误
      log.warn("export submit rejected id={} reason=queue_full", jobId);
    }
  }

  /**
   * 执行导出（后台线程调用）。
   *
   * @param jobId 导出任务 ID
   */
  void run(UUID jobId) {
    ExportJob job = findWithRetry(jobId);
    if (job == null) {
      log.error("export job disappeared before execution id={}", jobId);
      return;
    }
    long startedAt = System.nanoTime();
    job.setStatus("running");
    job.setAttempts(job.getAttempts() + 1);
    job.setStartedAt(Instant.now());
    job.setHeartbeatAt(Instant.now());
    job.setErrorMessage(null);
    jobs.saveAndFlush(job);
    Map<String, Instant> range = parseRange(job.getParams());
    Path target = exportDir.resolve(job.getId() + ".csv");
    try {
      Files.createDirectories(exportDir);
      long rows;
      try (BufferedWriter writer = Files.newBufferedWriter(target, StandardCharsets.UTF_8)) {
        rows = switch (job.getType()) {
          case "tasks" -> writeTasks(job, writer, range);
          case "approvals" -> writeApprovals(job, writer, range);
          default -> writeAudit(job, writer, range);
        };
      }
      job.setStatus("succeeded");
      job.setExportedRows(rows);
      job.setTotalRows(rows);
      job.setFilePath(target.toString());
      job.setFileSizeBytes(Files.size(target));
      job.setFinishedAt(Instant.now());
      jobs.saveAndFlush(job);
      log.info("export succeeded id={} type={} rows={} size={} cost_ms={}", job.getId(), job.getType(), rows,
          job.getFileSizeBytes(), (System.nanoTime() - startedAt) / 1_000_000);
    } catch (Exception failure) {
      job.setStatus("failed");
      job.setErrorMessage(truncate(rootMessage(failure), 900));
      job.setFinishedAt(Instant.now());
      jobs.saveAndFlush(job);
      log.error("export failed id={} type={} attempts={} cost_ms={}", job.getId(), job.getType(), job.getAttempts(),
          (System.nanoTime() - startedAt) / 1_000_000, failure);
    }
  }

  private ExportJob find(UUID jobId) {
    return jobs.findById(jobId).orElse(null);
  }

  /**
   * 读取导出任务，容忍极短的提交可见性延迟（afterCommit 与只读副本场景）。
   *
   * @param jobId 导出任务 ID
   * @return 导出任务，重试后仍不存在返回 null
   */
  private ExportJob findWithRetry(UUID jobId) {
    for (int attempt = 0; attempt < FIND_RETRY_TIMES; attempt++) {
      ExportJob job = find(jobId);
      if (job != null) return job;
      try {
        Thread.sleep(FIND_RETRY_INTERVAL_MILLIS);
      } catch (InterruptedException interrupted) {
        Thread.currentThread().interrupt();
        return null;
      }
    }
    return find(jobId);
  }

  private long writeTasks(ExportJob job, BufferedWriter writer, Map<String, Instant> range) throws IOException {
    writeLine(writer, "number,title,status,priority,assignee,milestone,due_at,completed_at,created_at");
    List<Object> args = new ArrayList<>();
    args.add(job.getProjectId());
    StringBuilder sql = new StringBuilder("""
        select t.number, t.title, t.status, t.priority, u.nickname as assignee_name, m.name as milestone_name,
               t.due_at, t.completed_at, t.created_at
          from tasks t
          left join users u on u.id = t.assignee_id
          left join milestones m on m.id = t.milestone_id
         where t.project_id = ? and t.deleted_at is null
        """);
    appendRange(sql, args, range, "t.created_at");
    sql.append(" order by t.created_at asc");
    return stream(job, sql.toString(), args, rs -> writeLine(writer, String.join(",",
        csv(rs.getString("number")), csv(rs.getString("title")), csv(rs.getString("status")),
        csv(rs.getString("priority")), csv(rs.getString("assignee_name")), csv(rs.getString("milestone_name")),
        csv(time(rs, "due_at")), csv(time(rs, "completed_at")), csv(time(rs, "created_at")))));
  }

  private long writeApprovals(ExportJob job, BufferedWriter writer, Map<String, Instant> range) throws IOException {
    writeLine(writer, "task_number,title,action,from_status,to_status,actor,reason,duration_ms,created_at");
    List<Object> args = new ArrayList<>();
    args.add(job.getProjectId());
    StringBuilder sql = new StringBuilder("""
        select t.number, t.title, a.action, a.from_status, a.to_status, a.actor_name, a.reason, a.duration_ms,
               a.created_at
          from approval_records a join tasks t on t.id = a.task_id
         where a.project_id = ?
        """);
    appendRange(sql, args, range, "a.created_at");
    sql.append(" order by a.created_at asc");
    return stream(job, sql.toString(), args, rs -> writeLine(writer, String.join(",",
        csv(rs.getString("number")), csv(rs.getString("title")), csv(rs.getString("action")),
        csv(rs.getString("from_status")), csv(rs.getString("to_status")), csv(rs.getString("actor_name")),
        csv(rs.getString("reason")),
        csv(rs.getObject("duration_ms") == null ? "" : String.valueOf(rs.getLong("duration_ms"))),
        csv(time(rs, "created_at")))));
  }

  private long writeAudit(ExportJob job, BufferedWriter writer, Map<String, Instant> range) throws IOException {
    writeLine(writer, "created_at,actor,module,action,object_type,object_id,result");
    List<Object> args = new ArrayList<>();
    args.add(job.getProjectId());
    StringBuilder sql = new StringBuilder("""
        select l.created_at, l.actor_name, l.module, l.action, l.object_type, l.object_id, l.result
          from audit_logs l
         where l.organization_id = (select organization_id from projects where id = ?)
        """);
    appendRange(sql, args, range, "l.created_at");
    sql.append(" order by l.created_at asc");
    return stream(job, sql.toString(), args, rs -> writeLine(writer, String.join(",",
        csv(time(rs, "created_at")), csv(rs.getString("actor_name")), csv(rs.getString("module")),
        csv(rs.getString("action")), csv(rs.getString("object_type")), csv(rs.getString("object_id")),
        csv(rs.getString("result")))));
  }

  /**
   * 游标式逐行导出：{@code autoCommit=false} + {@code fetchSize} 让 PG 分批返回，堆内存只保留当前批次。
   *
   * @param sql 位置参数 SQL
   * @param args 参数
   * @param rowHandler 行处理（写文件）
   * @return 导出行数
   */
  private long stream(ExportJob job, String sql, List<Object> args, RowHandler rowHandler) {
    long[] count = {0};
    try {
      txTemplate.executeWithoutResult(status -> plainJdbc.query(connection -> {
        PreparedStatement statement = connection.prepareStatement(sql, ResultSet.TYPE_FORWARD_ONLY,
            ResultSet.CONCUR_READ_ONLY);
        statement.setFetchSize(fetchSize);
        for (int i = 0; i < args.size(); i++) statement.setObject(i + 1, args.get(i));
        return statement;
      }, rs -> {
        try {
          rowHandler.handle(rs);
          count[0]++;
          if (count[0] % PROGRESS_EVERY == 0) {
            // 独立事务回写进度，轮询端能立刻看到；与读事务分离，避免污染游标
            progressTx.executeWithoutResult(s -> plainJdbc.update(
                "update export_jobs set exported_rows = ?, heartbeat_at = now() where id = ?", count[0],
                job.getId()));
          }
        } catch (IOException e) {
          throw new UncheckedIOException(e);
        } catch (SQLException e) {
          throw new IllegalStateException("读取导出结果失败", e);
        }
      }));
    } catch (UncheckedIOException wrapped) {
      throw new IllegalStateException("写出导出文件失败", wrapped.getCause());
    }
    return count[0];
  }

  /** 单行处理回调 */
  private interface RowHandler {
    void handle(ResultSet rs) throws IOException, SQLException;
  }

  private void appendRange(StringBuilder sql, List<Object> args, Map<String, Instant> range, String column) {
    if (range.get("from") != null) {
      sql.append(" and ").append(column).append(" >= ?");
      args.add(Timestamp.from(range.get("from")));
    }
    if (range.get("to") != null) {
      sql.append(" and ").append(column).append(" < ?");
      args.add(Timestamp.from(range.get("to")));
    }
  }

  /**
   * 失败任务重试。
   *
   * @param user 当前用户
   * @param jobId 导出任务 ID
   * @return 重新排队后的任务
   */
  @Transactional
  public ExportView retry(CurrentUser user, UUID jobId) {
    ExportJob job = jobs.findById(jobId).orElseThrow(() -> ApiException.notFound("导出任务不存在"));
    projects.requireProject(user, job.getProjectId(), Perm.PROJECT_EXPORT);
    if (!"failed".equals(job.getStatus())) {
      throw new ApiException(ErrorCode.CONFLICT, "只有失败的任务可以重试");
    }
    if (job.getAttempts() >= job.getMaxAttempts()) {
      throw new ApiException(ErrorCode.CONFLICT, "已达到最大重试次数 " + job.getMaxAttempts());
    }
    job.setStatus("queued");
    job.setErrorMessage(null);
    job.setExportedRows(0);
    job.setFinishedAt(null);
    jobs.saveAndFlush(job);
    audit.log(job.getOrganizationId(), user, "project", "export.retry", "export", jobId, "success");
    submit(jobId);
    return map(job);
  }

  /**
   * 查询导出任务详情（含进度）。
   *
   * @param user 当前用户
   * @param jobId 导出任务 ID
   * @return 导出任务视图
   */
  public ExportView detail(CurrentUser user, UUID jobId) {
    ExportJob job = jobs.findById(jobId).orElseThrow(() -> ApiException.notFound("导出任务不存在"));
    projects.requireProject(user, job.getProjectId(), Perm.PROJECT_EXPORT);
    return map(job);
  }

  /**
   * 分页列出项目的导出任务。
   *
   * @param user 当前用户
   * @param projectId 项目 ID
   * @param page 页码
   * @param size 每页数量
   * @return 分页结果
   */
  public PageResult<ExportView> list(CurrentUser user, UUID projectId, int page, int size) {
    projects.requireProject(user, projectId, Perm.PROJECT_EXPORT);
    Long total = jdbc.queryForObject("select count(*) from export_jobs where project_id = :projectId",
        Map.of("projectId", projectId), Long.class);
    List<ExportView> items = jdbc.query("""
        select id, project_id, type, status, total_rows, exported_rows, attempts, max_attempts, error_message,
               file_size_bytes, requested_by, created_at, started_at, finished_at
          from export_jobs where project_id = :projectId
         order by created_at desc limit :limit offset :offset
        """, Map.of("projectId", projectId, "limit", size, "offset", page * size), (rs, i) -> new ExportView(
        rs.getObject("id", UUID.class), rs.getObject("project_id", UUID.class), rs.getString("type"),
        rs.getString("status"), rs.getLong("total_rows"), rs.getLong("exported_rows"), rs.getInt("attempts"),
        rs.getInt("max_attempts"), rs.getString("error_message"),
        rs.getObject("file_size_bytes") == null ? null : rs.getLong("file_size_bytes"),
        rs.getObject("requested_by", UUID.class), rs.getTimestamp("created_at").toInstant(),
        rs.getTimestamp("started_at") == null ? null : rs.getTimestamp("started_at").toInstant(),
        rs.getTimestamp("finished_at") == null ? null : rs.getTimestamp("finished_at").toInstant(),
        percent(rs.getLong("total_rows"), rs.getLong("exported_rows"))));
    return PageResult.of(items, total == null ? 0 : total, page, size);
  }

  /**
   * 下载导出结果文件。
   *
   * @param user 当前用户
   * @param jobId 导出任务 ID
   * @return 文件路径与文件名
   */
  public ExportedFile download(CurrentUser user, UUID jobId) {
    ExportJob job = jobs.findById(jobId).orElseThrow(() -> ApiException.notFound("导出任务不存在"));
    projects.requireProject(user, job.getProjectId(), Perm.PROJECT_EXPORT);
    if (!"succeeded".equals(job.getStatus()) || job.getFilePath() == null) {
      throw new ApiException(ErrorCode.CONFLICT, "导出任务尚未完成或已失败");
    }
    Path path = Paths.get(job.getFilePath());
    if (!Files.exists(path)) throw ApiException.notFound("导出文件已被清理");
    audit.log(job.getOrganizationId(), user, "project", "export.download", "export", jobId, "success");
    return new ExportedFile(path, job.getType() + "-" + job.getId() + ".csv");
  }

  /**
   * 启动恢复：把上次进程留下的 running/queued 任务标记为失败，允许重试。
   *
   * @return 被标记的任务数
   */
  @Transactional
  public int recoverInterrupted() {
    return jdbc.update("""
        update export_jobs set status = 'failed', finished_at = now(),
               error_message = coalesce(error_message, 'interrupted by restart')
         where status in ('running','queued')
        """, Map.of());
  }

  /** 导出文件句柄 */
  public record ExportedFile(Path path, String fileName) {}

  private ExportView map(ExportJob job) {
    return new ExportView(job.getId(), job.getProjectId(), job.getType(), job.getStatus(), job.getTotalRows(),
        job.getExportedRows(), job.getAttempts(), job.getMaxAttempts(), job.getErrorMessage(), job.getFileSizeBytes(),
        job.getRequestedBy(), job.getCreatedAt(), job.getStartedAt(), job.getFinishedAt(),
        percent(job.getTotalRows(), job.getExportedRows()));
  }

  private static int percent(long total, long exported) {
    if (total <= 0) return exported > 0 ? 50 : 0;
    return (int) Math.min(100, Math.round(exported * 100.0 / total));
  }

  private String toJson(Instant from, Instant to) {
    Map<String, Object> params = new LinkedHashMap<>();
    params.put("from", from);
    params.put("to", to);
    try {
      return objectMapper.writeValueAsString(params);
    } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
      throw new IllegalStateException("序列化导出参数失败", e);
    }
  }

  @SuppressWarnings("unchecked")
  private Map<String, Instant> parseRange(String json) {
    try {
      Map<String, Object> raw = objectMapper.readValue(json == null ? "{}" : json, Map.class);
      Map<String, Instant> range = new HashMap<>();
      range.put("from", raw.get("from") == null ? null : Instant.parse(String.valueOf(raw.get("from"))));
      range.put("to", raw.get("to") == null ? null : Instant.parse(String.valueOf(raw.get("to"))));
      return range;
    } catch (Exception e) {
      throw new IllegalStateException("解析导出参数失败", e);
    }
  }

  private static String time(ResultSet rs, String column) throws SQLException {
    Timestamp value = rs.getTimestamp(column);
    return value == null ? "" : value.toInstant().toString();
  }

  private static void writeLine(BufferedWriter writer, String line) throws IOException {
    writer.write(line);
    writer.newLine();
  }

  private static String csv(String raw) {
    if (raw == null) return "";
    String value = raw.replace("\r", " ").replace("\n", " ");
    if (value.contains(",") || value.contains("\"")) {
      return '"' + value.replace("\"", "\"\"") + '"';
    }
    return value;
  }

  private static String truncate(String value, int max) {
    if (value == null) return null;
    return value.length() <= max ? value : value.substring(0, max);
  }

  private static String rootMessage(Throwable failure) {
    Throwable current = failure;
    while (current.getCause() != null && current.getCause() != current) current = current.getCause();
    return current.getClass().getSimpleName() + ": " + current.getMessage();
  }

  /** 预留：进度回写（大批量时可在此处按行告警） */
  void touchHeartbeat(UUID jobId) {
    jdbc.update("update export_jobs set heartbeat_at = now() where id = :id", Map.of("id", jobId));
  }

  /** 预留：ResultSet 元数据列名（调试用） */
  static List<String> columns(ResultSetMetaData meta) throws SQLException {
    List<String> names = new ArrayList<>();
    for (int i = 1; i <= meta.getColumnCount(); i++) names.add(meta.getColumnLabel(i));
    return names;
  }
}
