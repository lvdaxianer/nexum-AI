package com.nexum.workos.web;

import com.nexum.workos.common.ApiResponse;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.security.AuthInterceptor;
import com.nexum.workos.service.TagService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tags")
public class TagController {
  private final TagService tags;

  public TagController(TagService tags) {
    this.tags = tags;
  }

  public record CreateTagRequest(@NotBlank String name, String color, UUID projectId) {}

  @GetMapping
  public ApiResponse<List<TagService.TagView>> list(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId) {
    return ApiResponse.ok(tags.list(user, organizationId));
  }

  @PostMapping
  public ApiResponse<TagService.TagView> create(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user,
      @RequestParam UUID organizationId, @Valid @RequestBody CreateTagRequest request) {
    return ApiResponse.ok(tags.create(user, organizationId, request.projectId(), request.name(), request.color()));
  }

  @DeleteMapping("/{id}")
  public ApiResponse<Void> delete(@RequestAttribute(AuthInterceptor.ATTR_USER) CurrentUser user, @PathVariable UUID id) {
    tags.delete(user, id);
    return ApiResponse.ok();
  }
}
