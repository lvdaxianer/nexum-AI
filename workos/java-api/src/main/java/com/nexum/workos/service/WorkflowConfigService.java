package com.nexum.workos.service;

import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.CurrentUser;
import com.nexum.workos.common.ErrorCode;
import com.nexum.workos.domain.Project;
import com.nexum.workos.domain.WorkflowState;
import com.nexum.workos.domain.WorkflowTransition;
import com.nexum.workos.repo.WorkflowStateRepository;
import com.nexum.workos.repo.WorkflowTransitionRepository;
import com.nexum.workos.security.Perm;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 项目工作流配置服务：状态与迁移可配置，审批门禁随迁移一起配置。
 *
 * <p>约束：初始状态必须有且只有一个；终态不能被设为初始状态；审批边只能落在
 * pending_review / pending_acceptance 这两个评审/验收状态上；必须保留 {@code done} 与 {@code cancelled}
 * 两个终态 code，因为任务完成与失败率统计依赖它们。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Service
public class WorkflowConfigService {
  private static final Set<String> RESERVED_FINAL = Set.of("done", "cancelled");
  private static final Set<String> APPROVAL_FROM = Set.of("pending_review", "pending_acceptance");

  private final WorkflowStateRepository states;
  private final WorkflowTransitionRepository transitions;
  private final ProjectService projects;
  private final AuditService audit;

  public WorkflowConfigService(WorkflowStateRepository states, WorkflowTransitionRepository transitions,
      ProjectService projects, AuditService audit) {
    this.states = states;
    this.transitions = transitions;
    this.projects = projects;
    this.audit = audit;
  }

  /** 状态定义 */
  public record StateDef(String code, String name, String color, String category, int sortOrder, boolean initial,
      boolean finalState) {}

  /** 迁移定义 */
  public record TransitionDef(String from, String to, boolean requireComment, boolean requiresApproval,
      String approvalAction) {}

  /** 工作流配置 */
  public record WorkflowDef(List<StateDef> states, List<TransitionDef> transitions) {}

  /**
   * 读取项目工作流。
   *
   * @param user 当前用户
   * @param projectId 项目 ID
   * @return 工作流定义
   */
  public WorkflowDef get(CurrentUser user, UUID projectId) {
    projects.requireProject(user, projectId, Perm.PROJECT_VIEW);
    List<StateDef> stateDefs = states.findByProjectIdOrderBySortOrderAsc(projectId).stream()
        .map(s -> new StateDef(s.getCode(), s.getName(), s.getColor(), s.getCategory(), s.getSortOrder(),
            s.isInitial(), s.isFinalState()))
        .toList();
    List<TransitionDef> transitionDefs = transitions.findByProjectId(projectId).stream()
        .map(t -> new TransitionDef(t.getFromState(), t.getToState(), t.isRequireComment(), t.isRequiresApproval(),
            t.getApprovalAction()))
        .toList();
    return new WorkflowDef(stateDefs, transitionDefs);
  }

  /**
   * 全量替换项目工作流配置。
   *
   * @param user 当前用户
   * @param projectId 项目 ID
   * @param def 新配置
   * @return 保存后的配置
   */
  @Transactional
  public WorkflowDef replace(CurrentUser user, UUID projectId, WorkflowDef def) {
    Project project = projects.requireProject(user, projectId, Perm.PROJECT_MANAGE_WORKFLOW);
    validate(def);
    // 只重建状态与迁移，不动任务：任务的 status 允许暂时指向自定义 code
    transitions.deleteByProjectId(projectId);
    states.deleteByProjectId(projectId);
    List<WorkflowState> saved = new ArrayList<>();
    for (StateDef d : def.states()) {
      WorkflowState state = new WorkflowState();
      state.setProjectId(projectId);
      state.setCode(d.code());
      state.setName(d.name());
      state.setColor(d.color() == null ? "#64748b" : d.color());
      state.setCategory(d.category() == null ? "todo" : d.category());
      state.setSortOrder(d.sortOrder());
      state.setInitial(d.initial());
      state.setFinalState(d.finalState());
      saved.add(states.save(state));
    }
    for (TransitionDef t : def.transitions()) {
      WorkflowTransition transition = new WorkflowTransition();
      transition.setProjectId(projectId);
      transition.setFromState(t.from());
      transition.setToState(t.to());
      transition.setRequireComment(t.requireComment());
      transition.setRequiresApproval(t.requiresApproval());
      transition.setApprovalAction(t.approvalAction());
      transitions.save(transition);
    }
    audit.log(project.getOrganizationId(), user, "project", "workflow.replace", "project", projectId, "success");
    return get(user, projectId);
  }

  private void validate(WorkflowDef def) {
    if (def == null || def.states() == null || def.states().isEmpty()) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "工作流至少需要一个状态");
    }
    long initial = def.states().stream().filter(StateDef::initial).count();
    if (initial != 1) throw new ApiException(ErrorCode.VALIDATION_FAILED, "必须且只能有一个初始状态");
    Set<String> codes = new java.util.HashSet<>();
    for (StateDef s : def.states()) {
      if (s.code() == null || s.code().isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "状态 code 不能为空");
      if (!codes.add(s.code())) throw new ApiException(ErrorCode.VALIDATION_FAILED, "状态 code 重复：" + s.code());
      if (s.initial() && s.finalState()) throw new ApiException(ErrorCode.VALIDATION_FAILED, "初始状态不能是终态");
    }
    if (!codes.containsAll(RESERVED_FINAL)) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "必须保留 done 与 cancelled 两个终态");
    }
    Map<String, StateDef> byCode = new LinkedHashMap<>();
    def.states().forEach(s -> byCode.put(s.code(), s));
    for (TransitionDef t : def.transitions()) {
      if (!codes.contains(t.from()) || !codes.contains(t.to())) {
        throw new ApiException(ErrorCode.VALIDATION_FAILED, "迁移引用了不存在的状态：" + t.from() + " → " + t.to());
      }
      if (t.requiresApproval()) {
        if (!APPROVAL_FROM.contains(t.from())) {
          throw new ApiException(ErrorCode.VALIDATION_FAILED,
              "审批迁移只能从 pending_review / pending_acceptance 出发：" + t.from());
        }
        if (t.approvalAction() == null || t.approvalAction().isBlank()) {
          throw new ApiException(ErrorCode.VALIDATION_FAILED, "审批迁移必须配置 approvalAction");
        }
      }
    }
  }
}
