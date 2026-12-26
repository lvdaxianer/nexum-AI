# Nexum Function Calling

`nexum-function-calling` 是公共包 `nexum-ai/function-calling` 的内部实现模块。工具定义、Tool Group、Registry 和 capability Port 都遵循可序列化协议；导入模块不会自动注入工具，宿主必须显式为 Session 注册。

公共 Group 包括附件、CSV/JSON 数据集、文档、只读 filesystem、Browser、Shell 和 Orchestration。Git、Web 和旧 Workspace 不再作为 Function Calling 公共 subpath 发布；独立的 `nexum-web` Runtime 不受影响。

附件专用 Group 可以预先注册，再依据当前 Prompt 的附件资源状态动态显示：ready CSV 显示 `dataset.csv`，ready JSON 显示 `dataset.json`，ready PDF/DOCX/Markdown/TXT 显示 `document.readonly`。上传中、解析失败或不支持的附件只保留通用附件工具，下一次模型请求会重新解析目录。

CSV 工具提供有界的表头/schema、抽样、条件过滤、分页和聚合能力，不接受任意 SQL。大文件留在 Session 附件工作区，由工具按需读取，避免把完整内容塞进模型上下文。
