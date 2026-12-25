# Nexum Function Calling

`nexum-function-calling` is the internal implementation module for the public `nexum-ai/function-calling` subpath. Install the single public package with `npm install nexum-ai`.

The package provides protocol-serializable Tool and Tool Group definitions, an explicit Registry, and abstract capability Ports. Importing a module does not inject tools into an Agent; hosts register one Tool or one Group for a Session explicitly.

Read-only groups cover attachments, CSV/JSON datasets, documents, workspace, Git, Browser, and Web. Write/execute groups cover authorized workspace and Git mutations, Shell, and Orchestration. CSV operations are bounded and structured: inspect schema, sample rows, filter/project/paginate, and aggregate without arbitrary SQL.

Public entries include:

- `nexum-ai/function-calling`
- `nexum-ai/function-calling/attachment`
- `nexum-ai/function-calling/csv`
- `nexum-ai/function-calling/json`
- `nexum-ai/function-calling/document`
- `nexum-ai/function-calling/workspace`
- `nexum-ai/function-calling/git`
- `nexum-ai/function-calling/browser`
- `nexum-ai/function-calling/web`
- `nexum-ai/function-calling/shell`
- `nexum-ai/function-calling/orchestration`
