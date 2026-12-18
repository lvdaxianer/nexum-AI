package com.nexum.workos.service;

import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.TraceIdFilter;
import com.nexum.workos.domain.AuditLog;
import com.nexum.workos.repo.AuditLogRepository;
import com.nexum.workos.security.RequestContext;
import java.util.UUID;
import org.springframework.stereotype.Service;

@Service
public class AuditService {
  private final AuditLogRepository repo;

  public AuditService(AuditLogRepository repo) {
    this.repo = repo;
  }

  public void log(UUID organizationId, CurrentUser actor, String module, String action, String objectType, Object objectId, String result) {
    AuditLog log = new AuditLog();
    log.setOrganizationId(organizationId);
    if (actor != null) {
      log.setActorId(actor.id());
      log.setActorName(actor.username());
    }
    log.setModule(module);
    log.setAction(action);
    log.setObjectType(objectType);
    log.setObjectId(objectId == null ? null : objectId.toString());
    RequestContext ctx = RequestContext.get();
    log.setIp(ctx.ip());
    log.setUserAgent(ctx.userAgent());
    log.setRequestId(TraceIdFilter.current());
    log.setResult(result);
    repo.save(log);
  }
}
