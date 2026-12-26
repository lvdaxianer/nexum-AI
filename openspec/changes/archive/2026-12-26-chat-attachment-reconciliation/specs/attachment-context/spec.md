# Spec Delta

## MODIFIED Requirements

### Requirement: Attachment context SHALL classify common text and document formats

附件解析 SHALL 将常见文本、配置、代码、表格和文档格式归一化为带来源边界的文本；普通文本文件 SHALL 在不需要全文资源检索时使用有界快速读取路径；未注册的二进制文件 SHALL 保留为资源但不得伪装成图片。

#### Scenario: Parse a properties file

- **WHEN** 用户选择 `application-dev.properties`
- **THEN** 系统按文本文件解析其内容，并将文件名和正文边界保留给模型

#### Scenario: Parse a source or configuration file

- **WHEN** 用户选择 JSON、YAML、TOML、XML、HTML、CSS、JavaScript、TypeScript、Vue、Java、Python、SQL 或支持的源代码文件
- **THEN** 系统按文本上下文或附件资源方式处理，不因扩展名未列入图片白名单而拒绝

#### Scenario: Use the fast path for a bounded text attachment

- **WHEN** 用户选择大小和 token 预算均在内联预算内的 HTML、Vue 或其他普通文本文件
- **THEN** 系统直接生成有界文本上下文，不先执行完整资源索引或工作区检索

#### Scenario: Keep a large text attachment out of Prompt context

- **WHEN** 用户选择超过内联预算的普通文本文件
- **THEN** 系统上传为附件资源并只向 Prompt 提供文件元信息和资源引用，正文通过有界读取能力按需获取

#### Scenario: Parse an archive family

- **WHEN** 用户选择 ZIP、TAR、TAR.GZ 或 TGZ
- **THEN** 系统保存并解析压缩包目录，按内部文件类型提取可支持内容，并遵守附件资源安全限制
