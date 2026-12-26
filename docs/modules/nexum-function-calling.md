# Nexum Function Calling

`nexum-function-calling` is the internal implementation module for the public `nexum-ai/function-calling` subpath. Install the single public package with `npm install nexum-ai`.

The package provides protocol-serializable Tool and Tool Group definitions, an explicit Registry, and abstract capability Ports. Importing a module does not inject tools into an Agent; hosts register one Tool or one Group for a Session explicitly.

Read-only groups cover attachments, CSV/JSON datasets, documents, and the protocolized filesystem group. Browser, Shell, and Orchestration remain explicit groups. Git, Web, and legacy Workspace are no longer public Function Calling modules; this does not remove the separate Web Runtime. CSV operations are bounded and structured: inspect schema, sample rows, filter/project/paginate, and aggregate without arbitrary SQL.

Public entries include:

- `nexum-ai/function-calling`
- `nexum-ai/function-calling/attachment`
- `nexum-ai/function-calling/csv`
- `nexum-ai/function-calling/json`
- `nexum-ai/function-calling/document`
- `nexum-ai/function-calling/filesystem`
- `nexum-ai/function-calling/browser`
- `nexum-ai/function-calling/shell`
- `nexum-ai/function-calling/orchestration`
