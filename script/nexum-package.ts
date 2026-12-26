import { join } from "node:path"

export const artifactRoot = join(process.cwd(), "artifacts", "nexum")
export const releasePackageName = "nexum-ai"
export const releasePackageVersion = process.env.NEXUM_RELEASE_VERSION ?? "0.1.0-beta.0"
export const releasePackageTag = process.env.NEXUM_RELEASE_TAG ?? "beta"
export const releasePackageRegistry = process.env.NEXUM_RELEASE_REGISTRY ?? "https://registry.npmjs.org/"

export const publicEntries = {
  ".": { source: "script/nexum-entry.ts", output: "index" },
  "./core": { source: "packages/nexum-core/src/index.ts", output: "core" },
  "./core/tools": { source: "packages/nexum-core/src/tools.ts", output: "core-tools" },
  "./protocol": { source: "packages/nexum-protocol/src/index.ts", output: "protocol" },
  "./application": { source: "packages/nexum-application/src/index.ts", output: "application" },
  "./web": { source: "packages/nexum-web/src/index.ts", output: "web" },
  "./persistence": { source: "packages/nexum-persistence/src/index.ts", output: "persistence" },
  "./persistence/memory": { source: "packages/nexum-persistence-memory/src/index.ts", output: "persistence-memory" },
  "./persistence/file": { source: "packages/nexum-persistence-file/src/index.ts", output: "persistence-file" },
  "./persistence/sqlite": { source: "packages/nexum-persistence-sqlite/src/index.ts", output: "persistence-sqlite" },
  "./persistence/postgres": { source: "packages/nexum-persistence-postgres/src/index.ts", output: "persistence-postgres" },
  "./integrations": { source: "packages/nexum-integrations/src/index.ts", output: "integrations" },
  "./integrations/model-adapters": { source: "packages/nexum-integrations/src/model-adapters/index.ts", output: "integrations-model-adapters", declarationRoot: "packages/nexum-integrations/src" },
  "./integrations/model-adapters/chat-completions": { source: "packages/nexum-integrations/src/model-adapters/chat-completions.ts", output: "integrations-model-adapters-chat-completions", declarationRoot: "packages/nexum-integrations/src" },
  "./integrations/model-adapters/messages": { source: "packages/nexum-integrations/src/model-adapters/messages.ts", output: "integrations-model-adapters-messages", declarationRoot: "packages/nexum-integrations/src" },
  "./integrations/model-adapters/provider-catalog": { source: "packages/nexum-integrations/src/model-adapters/provider-catalog.ts", output: "integrations-model-adapters-provider-catalog", declarationRoot: "packages/nexum-integrations/src" },
  "./integrations/model-adapters/providers": { source: "packages/nexum-integrations/src/model-adapters/providers.ts", output: "integrations-model-adapters-providers", declarationRoot: "packages/nexum-integrations/src" },
  "./integrations/model-adapters/responses": { source: "packages/nexum-integrations/src/model-adapters/responses.ts", output: "integrations-model-adapters-responses", declarationRoot: "packages/nexum-integrations/src" },
  "./client": { source: "packages/nexum-client/src/index.ts", output: "client" },
  "./server": { source: "packages/nexum-server/src/index.ts", output: "server" },
  "./surface-adapter": { source: "packages/nexum-surface-adapter/src/index.ts", output: "surface-adapter" },
  "./chat-surface": { source: "packages/nexum-chat-surface/src/index.ts", output: "chat-surface" },
  "./requirement-orchestration": {
    source: "packages/nexum-builtin-plugins/src/requirement-orchestration/index.ts",
    output: "requirement-orchestration",
  },
  "./cli": { source: "packages/nexum-cli/src/main.ts", output: "cli" },
  "./function-calling": { source: "packages/nexum-function-calling/src/index.ts", output: "function-calling" },
  "./function-calling/registry": { source: "packages/nexum-function-calling/src/registry.ts", output: "function-calling-registry" },
  "./function-calling/ports": { source: "packages/nexum-function-calling/src/ports.ts", output: "function-calling-ports" },
  "./function-calling/resolver": { source: "packages/nexum-function-calling/src/resolver.ts", output: "function-calling-resolver" },
  "./function-calling/attachment": { source: "packages/nexum-function-calling/src/attachment.ts", output: "function-calling-attachment" },
  "./function-calling/csv": { source: "packages/nexum-function-calling/src/csv.ts", output: "function-calling-csv" },
  "./function-calling/json": { source: "packages/nexum-function-calling/src/json.ts", output: "function-calling-json" },
  "./function-calling/document": { source: "packages/nexum-function-calling/src/document.ts", output: "function-calling-document" },
  "./function-calling/spreadsheet": { source: "packages/nexum-function-calling/src/spreadsheet.ts", output: "function-calling-spreadsheet" },
  "./function-calling/filesystem": { source: "packages/nexum-function-calling/src/filesystem.ts", output: "function-calling-filesystem" },
  "./function-calling/browser": { source: "packages/nexum-function-calling/src/browser.ts", output: "function-calling-browser" },
  "./function-calling/shell": { source: "packages/nexum-function-calling/src/shell.ts", output: "function-calling-shell" },
  "./function-calling/orchestration": { source: "packages/nexum-function-calling/src/orchestration.ts", output: "function-calling-orchestration" },
} as const

export const publicSubpaths = Object.keys(publicEntries)

export const workspacePackageToSubpath = {
  "@nexum/core": `${releasePackageName}/core`,
  "@nexum/protocol": `${releasePackageName}/protocol`,
  "@nexum/application": `${releasePackageName}/application`,
  "@nexum/web": `${releasePackageName}/web`,
  "@nexum/persistence": `${releasePackageName}/persistence`,
  "@nexum/persistence-memory": `${releasePackageName}/persistence/memory`,
  "@nexum/persistence-file": `${releasePackageName}/persistence/file`,
  "@nexum/persistence-sqlite": `${releasePackageName}/persistence/sqlite`,
  "@nexum/persistence-postgres": `${releasePackageName}/persistence/postgres`,
  "@nexum/integrations": `${releasePackageName}/integrations`,
  "@nexum/client": `${releasePackageName}/client`,
  "@nexum/server": `${releasePackageName}/server`,
  "@nexum/surface-adapter": `${releasePackageName}/surface-adapter`,
  "@nexum/chat-surface": `${releasePackageName}/chat-surface`,
  "@nexum/cli": `${releasePackageName}/cli`,
  "@nexum/function-calling": `${releasePackageName}/function-calling`,
} as const

export function outputPath(entry: (typeof publicEntries)[keyof typeof publicEntries]) {
  return join(artifactRoot, "dist", `${entry.output}.js`)
}

export function declarationPath(entry: (typeof publicEntries)[keyof typeof publicEntries]) {
  return join(artifactRoot, "dist", `${entry.output}.d.ts`)
}
