# Proposal

## Why

任务看板回退逻辑在 `ChatSurface` 初始化期间读取了尚未声明的 `subagents` signal，浏览器因此抛出 `Cannot access 'subagents' before initialization`，导致整个聊天页面无法渲染。

## What Changes

- 将任务看板依赖的子代理 signal 声明移动到任务看板 memo 之前。
- 增加源码契约测试，防止未来再次引入同类初始化顺序错误。

## Impact

- 只修改 ChatSurface 前端初始化顺序和回归测试。
- 不修改任务面板数据模型、协议或服务端接口。
