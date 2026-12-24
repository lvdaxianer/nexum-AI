# 你的插件又拖垮主流程了？——Nexum 插件体系的"不粘锅"哲学

> 演示文章（blogcraft 流程产物）

## 钩子（开头）
- 扎心场景：主流程启动要初始化一堆插件，其中一个慢了/挂了，全员陪等——这是谁家的"插件"，明明是"债主"

## 一、为什么插件体系最容易写成灾难
- 插件三大坑：启动阻塞、故障传染、上下文泄漏
- 传统做法：启动时全量加载 + await 全部完成，一个慢全员慢
- 关键转折：插件是"客人"不是"股东"，宿主没有义务等客人到齐再开饭

## 二、Nexum 怎么设计：四个"不粘锅"原则
- 原则 1：异步加载，Server 永不等待（AGENTS.md 规则：handlers never await Plugin.awaitActivation，不 retry、不 timeout 变 503，冷启动列表为空是"预期行为"不是 bug）
- 原则 2：可用性由调用方保证——长连接客户端订阅 `plugin.updated` 事件，一次性客户端自己轮询 `plugin.list`（CLI 的 plugin-startup）
- 原则 3：Hook 是观察员不是参与者——`nexum.plugin-hook.v1`，只能看不能改，失败隔离不影响主运行
- 原则 4：Session 级作用域 + 权限边界——registered → activate → active → deactivate，激活走 PermissionPort
- 配图 1：插件生命周期 + 事件流转图（lifecycle 模式）

## 三、带来的好处
- 冷启动快：服务端永远即时应答
- 故障隔离：Hook 崩了 Agent 照常跑（"一个 Hook 失败不会让其他 Hook 失败"）
- 职责清晰：Nexum 管信封/激活/透传，业务语义（tenant/计费/token 统计）全归插件——附职责边界表

## 四、怎么用：四步接入一个 Hook 插件
1. Manifest 声明 Hook 导出（真实 JSON 示例）
2. 入口 `mount` 返回 hooks（真实代码）
3. 创建 Session 传 `extensionContext`（真实代码）
4. `handle` 消费事件（事件信封结构）
- 配图 2：接入流程图（workflow 模式）
- 提及两种命中方式（@crm 显式 vs 自然语言路由）和稳定 errorCode
- 发布前检查清单摘要

## 五、小结
- 一句话：把插件当客人——不等、不背锅、不越界
- GitHub 引流 + star 呼吁

## 配图计划
1. `plugin-lifecycle.lifecycle.json` — 插件激活生命周期（registered→active/failed→deactivate）
2. `plugin-onboarding.workflow.json` — 四步接入流程

## 封面
- 复用 blogcraft 封面模板，标题用主标题
