package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.domain.Attachment;
import com.nexum.workos.domain.Project;
import com.nexum.workos.domain.Task;
import com.nexum.workos.repo.AttachmentRepository;
import com.nexum.workos.repo.TaskRepository;
import com.nexum.workos.security.Perm;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 任务附件元数据服务。
 *
 * <p>只登记对象存储键、大小与校验值，不保存二进制；上传由客户端直传对象存储后回调本接口登记。
 * 所有读写都经项目权限校验，删除为软删除并写审计。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Service
public class AttachmentService {
  private final AttachmentRepository attachments;
  private final TaskRepository tasks;
  private final ProjectService projects;
  private final AuditService audit;
  private final NamedParameterJdbcTemplate jdbc;

  public AttachmentService(AttachmentRepository attachments, TaskRepository tasks, ProjectService projects,
      AuditService audit, NamedParameterJdbcTemplate jdbc) {
    this.attachments = attachments;
    this.tasks = tasks;
    this.projects = projects;
    this.audit = audit;
    this.jdbc = jdbc;
  }

  /** 附件元数据视图 */
  public record AttachmentView(UUID id, UUID taskId, String fileName, String mimeType, long sizeBytes,
      String storageKey, String checksumSha256, UUID uploadedBy, Instant createdAt) {}

  /**
   * 登记附件元数据。
   *
   * @param user 当前用户
   * @param taskId 任务 ID
   * @param fileName 文件名
   * @param mimeType MIME 类型
   * @param sizeBytes 字节数
   * @param storageKey 对象存储键
   * @param checksumSha256 SHA-256 校验值
   * @return 附件视图
   */
  @Transactional
  public AttachmentView register(CurrentUser user, UUID taskId, String fileName, String mimeType, long sizeBytes,
      String storageKey, String checksumSha256) {
    Task task = tasks.findByIdAndDeletedAtIsNull(taskId).orElseThrow(() -> ApiException.notFound("任务不存在"));
    Project project = projects.requireProject(user, task.getProjectId(), Perm.TASK_ATTACHMENT);
    if (fileName == null || fileName.isBlank()) {
      throw new ApiException(com.nexum.workos.common.ErrorCode.VALIDATION_FAILED, "文件名不能为空");
    }
    if (sizeBytes <= 0) {
      throw new ApiException(com.nexum.workos.common.ErrorCode.VALIDATION_FAILED, "文件大小必须大于 0");
    }
    if (storageKey == null || storageKey.isBlank()) {
      throw new ApiException(com.nexum.workos.common.ErrorCode.VALIDATION_FAILED, "存储键不能为空");
    }
    Attachment attachment = new Attachment();
    attachment.setOrganizationId(project.getOrganizationId());
    attachment.setTaskId(taskId);
    attachment.setFileName(fileName.trim());
    attachment.setMimeType(mimeType == null || mimeType.isBlank() ? "application/octet-stream" : mimeType);
    attachment.setSizeBytes(sizeBytes);
    attachment.setStorageKey(storageKey);
    attachment.setChecksumSha256(checksumSha256);
    attachment.setUploadedBy(user.id());
    attachments.saveAndFlush(attachment);
    audit.log(project.getOrganizationId(), user, "task", "task.attachment.add", "task", taskId, "success");
    return map(attachment);
  }

  /**
   * 列出任务附件。
   *
   * @param user 当前用户
   * @param taskId 任务 ID
   * @return 附件列表（新到旧）
   */
  public List<AttachmentView> list(CurrentUser user, UUID taskId) {
    Task task = tasks.findByIdAndDeletedAtIsNull(taskId).orElseThrow(() -> ApiException.notFound("任务不存在"));
    projects.requireProject(user, task.getProjectId(), Perm.TASK_VIEW);
    return jdbc.query("""
        select id, task_id, file_name, mime_type, size_bytes, storage_key, checksum_sha256, uploaded_by, created_at
          from attachments where task_id = :taskId and deleted_at is null
         order by created_at desc
        """, Map.of("taskId", taskId), (rs, i) -> new AttachmentView(rs.getObject("id", UUID.class),
        rs.getObject("task_id", UUID.class), rs.getString("file_name"), rs.getString("mime_type"),
        rs.getLong("size_bytes"), rs.getString("storage_key"), rs.getString("checksum_sha256"),
        rs.getObject("uploaded_by", UUID.class), rs.getTimestamp("created_at").toInstant()));
  }

  /**
   * 软删除附件。
   *
   * @param user 当前用户
   * @param attachmentId 附件 ID
   */
  @Transactional
  public void delete(CurrentUser user, UUID attachmentId) {
    Attachment attachment = attachments.findByIdAndDeletedAtIsNull(attachmentId)
        .orElseThrow(() -> ApiException.notFound("附件不存在"));
    Task task = tasks.findByIdAndDeletedAtIsNull(attachment.getTaskId())
        .orElseThrow(() -> ApiException.notFound("任务不存在"));
    Project project = projects.requireProject(user, task.getProjectId(), Perm.TASK_ATTACHMENT);
    attachment.setDeletedAt(Instant.now());
    attachments.saveAndFlush(attachment);
    audit.log(project.getOrganizationId(), user, "task", "task.attachment.delete", "task", task.getId(), "success");
  }

  private AttachmentView map(Attachment a) {
    return new AttachmentView(a.getId(), a.getTaskId(), a.getFileName(), a.getMimeType(), a.getSizeBytes(),
        a.getStorageKey(), a.getChecksumSha256(), a.getUploadedBy(), a.getCreatedAt());
  }
}
