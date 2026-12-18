package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.security.AuthInterceptor;
import com.nexum.workos.service.InvitationService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

/**
 * 组织邀请接口。
 *
 * <p>组织维度的创建、列表与撤销使用组织路径；成员个人维度的收件箱、接受与拒绝使用
 * {@code /api/invitations} 路径，便于当前登录用户直接操作自己的邀请。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@RestController
@RequestMapping("/api")
public class InvitationController {
  private final InvitationService invitations;

  /**
   * 构造邀请控制器。
   *
   * @param invitations 邀请服务
   */
  public InvitationController(InvitationService invitations) {
    this.invitations = invitations;
  }

  /**
   * 创建邀请请求。
   *
   * @param identifier 被邀请人用户名或邮箱
   * @param roleCode 授予角色
   * @param dataScope 数据范围
   * @param expiresInHours 有效小时数
   */
  public record CreateInvitationRequest(@NotBlank String identifier, String roleCode, String dataScope,
      Integer expiresInHours) {}

  /**
   * 令牌接受请求。
   *
   * @param token 邀请明文令牌
   */
  public record AcceptTokenRequest(@NotBlank String token) {}

  /**
   * 在组织内创建邀请。
   *
   * @param user 当前用户
   * @param orgId 组织 ID
   * @param request 创建请求
   * @return 邀请视图与一次性明文令牌
   */
  @PostMapping("/organizations/{orgId}/invitations")
  public ApiResponse<InvitationService.CreatedInvitation> create(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID orgId,
      @Valid @RequestBody CreateInvitationRequest request) {
    return ApiResponse.ok(invitations.invite(user, orgId, request.identifier(), request.roleCode(),
        request.dataScope(), request.expiresInHours()));
  }

  /**
   * 查询组织邀请列表。
   *
   * @param user 当前用户
   * @param orgId 组织 ID
   * @param status 状态过滤，可选
   * @return 邀请视图列表
   */
  @GetMapping("/organizations/{orgId}/invitations")
  public ApiResponse<List<InvitationService.InvitationView>> list(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID orgId,
      @RequestParam(required = false) String status) {
    return ApiResponse.ok(invitations.list(user, orgId, status));
  }

  /**
   * 撤销邀请。
   *
   * @param user 当前用户
   * @param orgId 组织 ID
   * @param id 邀请 ID
   * @return 空响应
   */
  @DeleteMapping("/organizations/{orgId}/invitations/{id}")
  public ApiResponse<Void> revoke(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @PathVariable UUID orgId, @PathVariable UUID id) {
    invitations.revoke(user, orgId, id);
    return ApiResponse.ok();
  }

  /**
   * 查询当前用户的待处理邀请（收件箱）。
   *
   * @param user 当前用户
   * @return 邀请视图列表
   */
  @GetMapping("/invitations/inbox")
  public ApiResponse<List<InvitationService.InvitationView>> inbox(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user) {
    return ApiResponse.ok(invitations.inbox(user));
  }

  /**
   * 接受邀请。
   *
   * @param user 当前用户
   * @param id 邀请 ID
   * @return 更新后的邀请视图
   */
  @PostMapping("/invitations/{id}/accept")
  public ApiResponse<InvitationService.InvitationView> accept(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(invitations.accept(user, id));
  }

  /**
   * 拒绝邀请。
   *
   * @param user 当前用户
   * @param id 邀请 ID
   * @return 更新后的邀请视图
   */
  @PostMapping("/invitations/{id}/decline")
  public ApiResponse<InvitationService.InvitationView> decline(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    return ApiResponse.ok(invitations.decline(user, id));
  }

  /**
   * 通过邀请链接中的令牌接受邀请。
   *
   * @param user 当前用户
   * @param request 令牌请求体
   * @return 更新后的邀请视图
   */
  @PostMapping("/invitations/accept-token")
  public ApiResponse<InvitationService.InvitationView> acceptByToken(
      @RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @Valid @RequestBody AcceptTokenRequest request) {
    return ApiResponse.ok(invitations.acceptByToken(user, request.token()));
  }
}
