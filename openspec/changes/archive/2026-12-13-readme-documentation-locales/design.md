# Design

## 文档单元与文件布局

有效文档单元按其英文入口目录划分：根目录、`apis/`、`docs/`、`docs/examples/`、`docs/modules/`、`packages/`、每个 `packages/nexum-*` 目录，以及 `skills/`。每个单元的主文件为 `README.md`，其余语言使用相邻文件：

```text
README.md
README.zh-CN.md
README.ja-JP.md
README.ko-KR.md
README.es.md
README.pt-BR.md
README.zh-TW.md
```

`docs/zh-CN/**` 是已有的中文镜像树，保留其路径兼容性；`openspec/**` 完全排除，不复制、不改写。

## 导航约定

所有相邻语言文件顶部使用固定的七语种导航。当前语言显示为纯文本，其余语言链接到同一文档单元中的对应文件。README 内部的详细文档链接保持现有有效目标；如果某语言没有完整 docs 镜像，链接使用英文或已有中文页面，不伪造路径。

## 翻译策略

先以现有 README 内容为事实源，保留代码块和技术标识，只翻译自然语言。对于当前中文 package README，先将其内容整理成英文主入口，再生成简体中文副本和其他语言版本。长文档按 docs/API、packages、skills 三批处理，每批独立验证和提交。

## 验证策略

一次性脚本遍历有效文档单元，检查七种文件存在、互相导航、所有相对链接和图片目标存在，并比较每个单元的二级标题数量。额外运行仓库已有 docs verifier、lint、OpenSpec 严格验证和敏感信息检查。`openspec/**` 的路径集合必须保持未修改。
