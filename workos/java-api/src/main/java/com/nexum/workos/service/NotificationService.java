package com.nexum.workos.service;

import com.nexum.workos.domain.Notification;
import com.nexum.workos.repo.NotificationRepository;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationService {
  private final NotificationRepository notifications;
  private final NamedParameterJdbcTemplate jdbc;

  public NotificationService(NotificationRepository notifications, NamedParameterJdbcTemplate jdbc) {
    this.notifications = notifications;
    this.jdbc = jdbc;
  }

  public record NotificationView(UUID id, String type, String title, String content, String resourceType,
      UUID resourceId, boolean isRead, Instant createdAt) {}

  @Transactional
  public void notify(UUID userId, UUID organizationId, String type, String title, String content,
      String resourceType, UUID resourceId) {
    if (userId == null) return;
    Integer existing = jdbc.queryForObject("""
        select count(*) from notifications
        where user_id = :userId and type = :type and resource_id = :resourceId and is_read = false
        """, Map.of("userId", userId, "type", type, "resourceId", resourceId), Integer.class);
    if (existing != null && existing > 0) return;
    Notification notification = new Notification();
    notification.setUserId(userId);
    notification.setOrganizationId(organizationId);
    notification.setType(type);
    notification.setTitle(title);
    notification.setContent(content);
    notification.setResourceType(resourceType);
    notification.setResourceId(resourceId);
    notifications.save(notification);
  }

  /**
   * 事件型通知：带幂等去重键，同一事件不会重复投递。
   *
   * <p>去重依赖 {@code notifications.dedupe_key} 唯一索引；并发重复投递时后到者被唯一索引拦下并静默丢弃，
   * 等价于「至少一次投递 + 幂等消费」。当前实现是事务内同步写，不在本阶段引入消息队列。</p>
   *
   * @param userId 接收者
   * @param organizationId 组织
   * @param type 通知类型
   * @param title 标题
   * @param content 内容
   * @param resourceType 资源类型
   * @param resourceId 资源 ID
   * @param dedupeKey 事件去重键（全局唯一）
   */
  /**
   * 事件型通知：带幂等去重键，同一事件不会重复投递。
   *
   * <p>用 {@code insert ... on conflict (dedupe_key) do nothing} 实现去重，而不是「先查后插 + 捕获唯一键异常」：
   * 后者会把当前事务标记为 rollback-only，导致外层业务一起回滚。当前实现是事务内同步写，未引入消息队列。</p>
   *
   * @param userId 接收者
   * @param organizationId 组织
   * @param type 通知类型
   * @param title 标题
   * @param content 内容
   * @param resourceType 资源类型
   * @param resourceId 资源 ID
   * @param dedupeKey 事件去重键（全局唯一）
   * @return 是否真正投递（false 表示同一事件已投递过）
   */
  public boolean notifyEvent(UUID userId, UUID organizationId, String type, String title, String content,
      String resourceType, UUID resourceId, String dedupeKey) {
    if (userId == null) return false;
    Map<String, Object> params = new java.util.HashMap<>();
    params.put("userId", userId);
    params.put("orgId", organizationId);
    params.put("type", type);
    params.put("title", title);
    params.put("content", content);
    params.put("resourceType", resourceType);
    params.put("resourceId", resourceId);
    params.put("dedupeKey", dedupeKey);
    int inserted = jdbc.update("""
        insert into notifications (user_id, organization_id, type, title, content, resource_type, resource_id,
                                   is_read, dedupe_key, created_at)
        values (:userId, :orgId, :type, :title, :content, :resourceType, :resourceId, false, :dedupeKey, now())
        on conflict (dedupe_key) where dedupe_key is not null do nothing
        """, params);
    return inserted > 0;
  }

  public List<NotificationView> list(UUID userId, boolean unreadOnly, int page, int size) {
    String filter = unreadOnly ? " and is_read = false" : "";
    return jdbc.query("""
        select id, type, title, content, resource_type, resource_id, is_read, created_at
        from notifications where user_id = :userId""" + filter + """
         order by created_at desc limit :limit offset :offset
        """, Map.of("userId", userId, "limit", size, "offset", page * size), (rs, i) -> new NotificationView(
        rs.getObject("id", UUID.class), rs.getString("type"), rs.getString("title"), rs.getString("content"),
        rs.getString("resource_type"), rs.getObject("resource_id", UUID.class), rs.getBoolean("is_read"),
        rs.getTimestamp("created_at").toInstant()));
  }

  public long unreadCount(UUID userId) {
    return notifications.countByUserIdAndReadFalse(userId);
  }

  @Transactional
  public void markRead(UUID userId, UUID notificationId) {
    jdbc.update("update notifications set is_read = true, read_at = now() where id = :id and user_id = :userId",
        Map.of("id", notificationId, "userId", userId));
  }

  @Transactional
  public int markAllRead(UUID userId) {
    return jdbc.update("update notifications set is_read = true, read_at = now() where user_id = :userId and is_read = false",
        Map.of("userId", userId));
  }
}
