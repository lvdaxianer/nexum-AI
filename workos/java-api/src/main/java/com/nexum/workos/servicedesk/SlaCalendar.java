package com.nexum.workos.servicedesk;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.ErrorCode;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.EnumSet;
import java.util.Set;

/**
 * SLA 工作时间日历。
 *
 * <p>按策略的 {@code calendar} 配置（工作日集合 + 每日工作窗口 + 时区）把「N 分钟」推进为真实截止时间：
 * 跨非工作日时跳过，跨天时只累计窗口内分钟数。实现单调且可解释：给定起点与分钟数，
 * 结果只由日历决定，不依赖系统负载或外部时钟。</p>
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
final class SlaCalendar {
  private static final int MAX_DAYS = 3650;

  private final Set<DayOfWeek> workdays;
  private final LocalTime start;
  private final LocalTime end;
  private final ZoneId zone;

  private SlaCalendar(Set<DayOfWeek> workdays, LocalTime start, LocalTime end, ZoneId zone) {
    this.workdays = workdays;
    this.start = start;
    this.end = end;
    this.zone = zone;
  }

  static SlaCalendar defaultCalendar() {
    return new SlaCalendar(EnumSet.range(DayOfWeek.MONDAY, DayOfWeek.FRIDAY),
        LocalTime.of(9, 0), LocalTime.of(18, 0), ZoneId.of("Asia/Shanghai"));
  }

  /** 解析策略的 jsonb 日历；配置非法时返回 400 而不是静默降级。 */
  static SlaCalendar parse(ObjectMapper mapper, String raw) {
    if (raw == null || raw.isBlank()) return defaultCalendar();
    try {
      JsonNode node = mapper.readTree(raw);
      Set<DayOfWeek> days = EnumSet.noneOf(DayOfWeek.class);
      JsonNode workdays = node.path("workdays");
      if (workdays.isArray()) {
        for (JsonNode day : workdays) {
          int value = day.asInt();
          if (value >= 1 && value <= 7) days.add(DayOfWeek.of(value));
        }
      }
      if (days.isEmpty()) {
        throw new ApiException(ErrorCode.VALIDATION_FAILED, "SLA 日历至少需要配置一个工作日");
      }
      LocalTime from = LocalTime.parse(node.path("start").asText("09:00"));
      LocalTime to = LocalTime.parse(node.path("end").asText("18:00"));
      if (!from.isBefore(to)) {
        throw new ApiException(ErrorCode.VALIDATION_FAILED, "SLA 日历工作时间必须早于结束时间");
      }
      ZoneId zoneId = ZoneId.of(node.path("timezone").asText("Asia/Shanghai"));
      return new SlaCalendar(days, from, to, zoneId);
    } catch (ApiException ex) {
      throw ex;
    } catch (Exception ex) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "SLA 日历格式不合法");
    }
  }

  /** 归一化后的 JSON，写回 jsonb 列，保证同一份配置只有一种字面表示。 */
  String normalizedJson(ObjectMapper mapper) {
    ObjectNode node = mapper.createObjectNode();
    ArrayNode days = node.putArray("workdays");
    workdays.stream().sorted().forEach(day -> days.add(day.getValue()));
    node.put("start", start.toString());
    node.put("end", end.toString());
    node.put("timezone", zone.getId());
    return node.toString();
  }

  /**
   * 从 {@code from} 起推进 {@code minutes} 个工作时分钟。
   *
   * @throws ApiException 日历配置导致无法在合理天数内推进时返回 400
   */
  Instant addWorkingMinutes(Instant from, int minutes) {
    if (minutes <= 0) return from;
    int remaining = minutes;
    java.time.LocalDate date = from.atZone(zone).toLocalDate();
    Instant cursor = from;
    for (int day = 0; day < MAX_DAYS; day++) {
      if (!workdays.contains(date.getDayOfWeek())) {
        date = date.plusDays(1);
        cursor = date.atStartOfDay(zone).toInstant();
        continue;
      }
      ZonedDateTime windowStart = date.atTime(start).atZone(zone);
      ZonedDateTime windowEnd = date.atTime(end).atZone(zone);
      ZonedDateTime current = cursor.atZone(zone);
      if (current.isBefore(windowStart)) current = windowStart;
      if (!current.isBefore(windowEnd)) {
        date = date.plusDays(1);
        cursor = date.atStartOfDay(zone).toInstant();
        continue;
      }
      long available = Duration.between(current, windowEnd).toMinutes();
      if (available <= 0) {
        date = date.plusDays(1);
        cursor = date.atStartOfDay(zone).toInstant();
        continue;
      }
      if (available >= remaining) {
        return current.plusMinutes(remaining).toInstant();
      }
      remaining -= (int) available;
      date = date.plusDays(1);
      cursor = date.atStartOfDay(zone).toInstant();
    }
    throw new ApiException(ErrorCode.VALIDATION_FAILED, "SLA 日历无法在合理工作日内推进，请检查日历配置");
  }
}
