package com.nexum.workos.servicedesk;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.PageResult;
import com.nexum.workos.security.AuthInterceptor;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 客户服务台 REST 接口：客户、联系人、合同、SLA 策略、工单、SLA 时间线与统计。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
@RestController
@RequestMapping("/api")
public class TicketController {
  private final TicketService tickets;

  public TicketController(TicketService tickets) {
    this.tickets = tickets;
  }

  public record CustomerRequest(String name, String code, String industry, Integer healthScore, UUID ownerId,
      String status) {}

  public record ContactRequest(String name, String email, String phone, String title, Boolean primary,
      Boolean portalEnabled) {}

  public record ContractRequest(UUID customerId, String contractNo, String level,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate, Integer responseMinutes,
      Integer resolveMinutes, String status) {}

  public record SlaPolicyRequest(String name, String priority, Integer responseMinutes, Integer resolveMinutes,
      Object calendar, Boolean enabled) {}

  public record TicketRequest(String title, String description, UUID customerId, UUID contactId, String source,
      String type, String priority, UUID assigneeId, String queue) {}

  public record AssignRequest(UUID assigneeId, String comment) {}

  public record StatusRequest(String status, String comment) {}

  public record CloseRequest(Integer satisfactionScore, String satisfactionComment) {}

  @PostMapping("/customers")
  public ApiResponse<Map<String, Object>> createCustomer(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody CustomerRequest request) {
    return ApiResponse.ok(tickets.createCustomer(user, organizationId, request.name(), request.code(),
        request.industry(), request.healthScore(), request.ownerId(), request.status()));
  }

  @GetMapping("/customers")
  public ApiResponse<PageResult<Map<String, Object>>> listCustomers(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) String keyword, @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(tickets.listCustomers(user, organizationId, keyword, page, size));
  }

  @GetMapping("/customers/{id}")
  public ApiResponse<Map<String, Object>> customerDetail(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(tickets.customerDetail(user, organizationId, id));
  }

  @PatchMapping("/customers/{id}")
  public ApiResponse<Map<String, Object>> updateCustomer(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(tickets.updateCustomer(user, organizationId, id, patch));
  }

  @PostMapping("/customers/{id}/contacts")
  public ApiResponse<Map<String, Object>> addContact(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody ContactRequest request) {
    return ApiResponse.ok(tickets.addContact(user, organizationId, id, request.name(), request.email(),
        request.phone(), request.title(), request.primary(), request.portalEnabled()));
  }

  @GetMapping("/customers/{id}/contacts")
  public ApiResponse<List<Map<String, Object>>> listContacts(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(tickets.listContacts(user, organizationId, id));
  }

  @PostMapping("/contracts")
  public ApiResponse<Map<String, Object>> createContract(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody ContractRequest request) {
    return ApiResponse.ok(tickets.createContract(user, organizationId, request.customerId(), request.contractNo(),
        request.level(), request.startDate(), request.endDate(), request.responseMinutes(),
        request.resolveMinutes(), request.status()));
  }

  @GetMapping("/contracts")
  public ApiResponse<List<Map<String, Object>>> listContracts(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) UUID customerId) {
    return ApiResponse.ok(tickets.listContracts(user, organizationId, customerId));
  }

  @PostMapping("/sla-policies")
  public ApiResponse<Map<String, Object>> createSlaPolicy(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody SlaPolicyRequest request) {
    return ApiResponse.ok(tickets.createSlaPolicy(user, organizationId, request.name(), request.priority(),
        request.responseMinutes(), request.resolveMinutes(), request.calendar(), request.enabled()));
  }

  @GetMapping("/sla-policies")
  public ApiResponse<List<Map<String, Object>>> listSlaPolicies(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(tickets.listSlaPolicies(user, organizationId));
  }

  @PostMapping("/tickets")
  public ApiResponse<Map<String, Object>> createTicket(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestBody TicketRequest request) {
    return ApiResponse.ok(tickets.createTicket(user, organizationId, request.title(), request.description(),
        request.customerId(), request.contactId(), request.source(), request.type(), request.priority(),
        request.assigneeId(), request.queue()));
  }

  @GetMapping("/tickets")
  public ApiResponse<PageResult<Map<String, Object>>> listTickets(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @RequestParam(required = false) String status, @RequestParam(required = false) String priority,
      @RequestParam(required = false) UUID assigneeId, @RequestParam(required = false) UUID customerId,
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return ApiResponse.ok(tickets.listTickets(user, organizationId, status, priority, assigneeId, customerId,
        page, size));
  }

  @GetMapping("/tickets/{id}")
  public ApiResponse<Map<String, Object>> ticketDetail(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(tickets.ticketDetail(user, organizationId, id));
  }

  @PatchMapping("/tickets/{id}")
  public ApiResponse<Map<String, Object>> updateTicket(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody Map<String, Object> patch) {
    return ApiResponse.ok(tickets.updateTicket(user, organizationId, id, patch));
  }

  @PostMapping("/tickets/{id}/assign")
  public ApiResponse<Map<String, Object>> assign(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody AssignRequest request) {
    return ApiResponse.ok(tickets.assign(user, organizationId, id, request.assigneeId(), request.comment()));
  }

  @PostMapping("/tickets/{id}/status")
  public ApiResponse<Map<String, Object>> changeStatus(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody StatusRequest request) {
    return ApiResponse.ok(tickets.changeStatus(user, organizationId, id, request.status(), request.comment()));
  }

  @PostMapping("/tickets/{id}/close")
  public ApiResponse<Map<String, Object>> close(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id, @RequestBody CloseRequest request) {
    return ApiResponse.ok(tickets.close(user, organizationId, id, request.satisfactionScore(),
        request.satisfactionComment()));
  }

  @GetMapping("/tickets/{id}/timeline")
  public ApiResponse<List<Map<String, Object>>> timeline(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId,
      @PathVariable UUID id) {
    return ApiResponse.ok(tickets.timeline(user, organizationId, id));
  }

  @GetMapping("/service-desk/statistics")
  public ApiResponse<Map<String, Object>> statistics(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @RequestParam UUID organizationId) {
    return ApiResponse.ok(tickets.statistics(user, organizationId));
  }
}
