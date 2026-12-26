import { existsSync, mkdtempSync } from "node:fs"
import { join, relative } from "node:path"
import { tmpdir } from "node:os"
import {
  artifactRoot,
  declarationPath,
  outputPath,
  publicEntries,
  publicSubpaths,
  releasePackageName,
  releasePackageTag,
  releasePackageVersion,
} from "./nexum-package"

const failures: string[] = []
const promptResourceRoots = [
  "packages/nexum-core/src/prompts",
  "packages/nexum-application/src/prompts",
] as const

function fail(message: string) {
  failures.push(message)
}

if (!existsSync(artifactRoot)) {
  fail(`缺少发布产物目录: ${relative(process.cwd(), artifactRoot)}`)
}

const manifestPath = join(artifactRoot, "package.json")
if (!existsSync(manifestPath)) {
  fail("缺少 artifacts/nexum/package.json")
} else {
  const manifest = await Bun.file(manifestPath).json()
  if (manifest.name !== releasePackageName) fail(`发布包名必须是 ${releasePackageName}，当前为 ${String(manifest.name)}`)
  if (manifest.version !== releasePackageVersion) {
    fail(`发布包版本必须是 ${releasePackageVersion}，当前为 ${String(manifest.version)}`)
  }
  if (manifest.engines?.bun !== ">=1.4.4") fail("发布包必须声明 Bun >=1.4.4")
  if (manifest.publishConfig?.tag !== releasePackageTag) fail(`发布包必须使用 ${releasePackageTag} dist-tag`)
  if (manifest.private === true) fail("发布包不能标记为 private")
  if (manifest.dependencies && Object.keys(manifest.dependencies).some((name) => name.startsWith("@nexum/"))) {
    fail("发布 dependencies 不能包含 @nexum/*")
  }
  if (manifest.dependencies && Object.values(manifest.dependencies).some((version) => String(version).startsWith("workspace:"))) {
    fail("发布 dependencies 不能包含 workspace: 版本")
  }
  const exports = manifest.exports ?? {}
  for (const subpath of publicSubpaths) {
    const entry = publicEntries[subpath as keyof typeof publicEntries]
    const configured = exports[subpath]
    if (!configured) {
      fail(`exports 缺少 ${subpath}`)
      continue
    }
    const jsTarget = typeof configured === "string" ? configured : configured.default
    const typesTarget = typeof configured === "string" ? undefined : configured.types
    if (jsTarget !== `./dist/${entry.output}.js`) fail(`${subpath} 的 JS export 不指向 dist/${entry.output}.js`)
    if (typesTarget !== `./dist/${entry.output}.d.ts`) fail(`${subpath} 的 types export 不指向 dist/${entry.output}.d.ts`)
    if (!existsSync(outputPath(entry))) fail(`缺少 ${relative(process.cwd(), outputPath(entry))}`)
    if (!existsSync(declarationPath(entry))) fail(`缺少 ${relative(process.cwd(), declarationPath(entry))}`)
  }
  if (exports["./chat-surface/styles.css"] !== "./dist/chat-surface.css") {
    fail("./chat-surface/styles.css 没有指向 dist/chat-surface.css")
  }
  if ("./surfaces" in exports || "./surfaces/styles.css" in exports) fail("发布 manifest 不能包含内部 surfaces 入口")
  if (!existsSync(join(artifactRoot, "dist", "chat-surface.css"))) fail("缺少 dist/chat-surface.css")
  const sourcePromptResources = (
    await Promise.all(
      promptResourceRoots.map(async (sourceRoot) =>
        (await Array.fromAsync(new Bun.Glob("**/*.txt").scan({ cwd: sourceRoot, onlyFiles: true }))).map((file) => ({
          file,
          source: join(sourceRoot, file),
          artifact: join(artifactRoot, "dist", "prompts", file),
        })),
      ),
    )
  ).flat()
  const artifactPromptResources = await Array.fromAsync(
    new Bun.Glob("dist/prompts/**/*.txt").scan({ cwd: artifactRoot, onlyFiles: true }),
  )
  const expectedPromptPaths = new Set(sourcePromptResources.map((resource) => `dist/prompts/${resource.file}`))
  for (const resource of sourcePromptResources) {
    if (!existsSync(resource.artifact)) {
      fail(`缺少 ${relative(process.cwd(), resource.artifact)}`)
      continue
    }
    if ((await Bun.file(resource.artifact).text()) !== (await Bun.file(resource.source).text())) {
      fail(`${relative(process.cwd(), resource.artifact)} 与源码资源不一致`)
    }
  }
  for (const artifactPromptPath of artifactPromptResources) {
    if (!expectedPromptPaths.has(artifactPromptPath)) {
      fail(`发布目录包含未登记的提示词资源: ${artifactPromptPath}`)
    }
  }
  if (existsSync(join(artifactRoot, "dist", "surfaces.js")) || existsSync(join(artifactRoot, "dist", "surfaces.css"))) {
    fail("发布目录不能包含内部 surfaces 产物")
  }
}

for (const forbidden of ["src", "test", ".turbo", "node_modules", "packages"]) {
  if (existsSync(join(artifactRoot, forbidden))) fail(`发布目录不能包含 ${forbidden}/`)
}

if (existsSync(artifactRoot)) {
  for (const file of await Array.fromAsync(new Bun.Glob("dist/**/*.{js,d.ts,css}").scan({ cwd: artifactRoot, onlyFiles: true }))) {
    const contents = await Bun.file(join(artifactRoot, file)).text()
    if (contents.includes("@nexum/")) fail(`${file} 泄漏了 @nexum/* 引用`)
    if (contents.includes("nexum-ai/persistence/internal/")) fail(`${file} 泄漏了 persistence internal 引用`)
    if (contents.includes("/src/") || contents.includes("packages/")) fail(`${file} 泄漏了源码路径`)
    if (file === "dist/chat-surface.js" && contents.includes("import.meta")) fail(`${file} 不能包含构建运行时 import.meta 语法`)
    if (file === "dist/chat-surface.js" && /^await\s+/m.test(contents)) fail(`${file} 不能包含顶层 await 语法`)
    if (file === "dist/chat-surface.js" && /\?\.(?:[A-Za-z_$]|\[)/.test(contents)) fail(`${file} 不能包含可选链语法`)
    if (file === "dist/chat-surface.js" && /\?\?/.test(contents)) fail(`${file} 不能包含空值合并语法`)
    if (file === "dist/chat-surface.js" && /\bimport\s*\((?!\s*["'](?:@mdgate\/doc|mammoth|pdfjs-dist|xlsx)["'])/.test(contents)) {
      fail(`${file} 只能保留附件解析器的动态 import`)
    }
    if (file === "dist/chat-surface.js" && contents.includes("React.createElement")) {
      fail(`${file} 不能依赖未发布的 React 运行时，Solid Surface 必须使用 Solid JSX runtime`)
    }
    if (file === "dist/chat-surface.js" && /solid-js\/jsx(?:-dev)?-runtime/.test(contents)) {
      fail(`${file} 不能依赖 webpack 4 无法解析的 Solid JSX runtime 子路径`)
    }
    if (file === "dist/chat-surface.js" && /createComponent\(["']/.test(contents)) {
      fail(`${file} 不能将原生标签传给 Solid createComponent，必须使用兼容 JSX dispatcher`)
    }
  }
}

const tarballs = existsSync(artifactRoot)
  ? (await Array.fromAsync(new Bun.Glob("*.tgz").scan({ cwd: artifactRoot, onlyFiles: true }))).map((file) => join(artifactRoot, file))
  : []
if (tarballs.length === 1) await verifyConsumer(tarballs[0])
if (tarballs.length > 1) fail("artifacts/nexum 只能包含一个待验证 tarball")

if (failures.length > 0) {
  console.error(["nexum release verification failed:", ...failures.map((failure) => `- ${failure}`)].join("\n"))
  process.exit(1)
}

console.log(`nexum release verification passed (${publicSubpaths.length} public entrypoints)`)

async function verifyConsumer(tarball: string) {
  const consumer = mkdtempSync(join(tmpdir(), "nexum-consumer-"))
  await Bun.write(
    join(consumer, "package.json"),
    `${JSON.stringify({ type: "module", private: true, dependencies: { [releasePackageName]: `file:${tarball}` }, scripts: { typecheck: "tsc --noEmit" } }, null, 2)}\n`,
  )
  const install = Bun.spawnSync(["bun", "install", "--no-progress"], { cwd: consumer, stdout: "pipe", stderr: "pipe" })
  if (install.exitCode !== 0) {
    fail(`仓库外 consumer 安装失败:\n${new TextDecoder().decode(install.stderr)}`)
    return
  }
  await Bun.write(
    join(consumer, "imports.mjs"),
    `
      await import("${releasePackageName}")
      await import("${releasePackageName}/core")
      await import("${releasePackageName}/core/tools")
      await import("${releasePackageName}/protocol")
      await import("${releasePackageName}/application")
      await import("${releasePackageName}/web")
      await import("${releasePackageName}/persistence")
      await import("${releasePackageName}/persistence/memory")
      await import("${releasePackageName}/persistence/file")
      await import("${releasePackageName}/persistence/sqlite")
      await import("${releasePackageName}/integrations")
      await import("${releasePackageName}/integrations/model-adapters")
      await import("${releasePackageName}/integrations/model-adapters/chat-completions")
      await import("${releasePackageName}/integrations/model-adapters/messages")
      await import("${releasePackageName}/integrations/model-adapters/provider-catalog")
      await import("${releasePackageName}/integrations/model-adapters/providers")
      await import("${releasePackageName}/integrations/model-adapters/responses")
      await import("${releasePackageName}/client")
      await import("${releasePackageName}/server")
      await import("${releasePackageName}/surface-adapter")
      const requirementOrchestration = await import("${releasePackageName}/requirement-orchestration")
      requirementOrchestration.createRequirementOrchestrationPluginSource()
      await import("${releasePackageName}/cli")
      await import("${releasePackageName}/function-calling")
      await import("${releasePackageName}/function-calling/registry")
      await import("${releasePackageName}/function-calling/ports")
      await import("${releasePackageName}/function-calling/resolver")
      await import("${releasePackageName}/function-calling/attachment")
      await import("${releasePackageName}/function-calling/csv")
      await import("${releasePackageName}/function-calling/json")
      await import("${releasePackageName}/function-calling/document")
      await import("${releasePackageName}/function-calling/spreadsheet")
      await import("${releasePackageName}/function-calling/filesystem")
      await import("${releasePackageName}/function-calling/browser")
      await import("${releasePackageName}/function-calling/shell")
      await import("${releasePackageName}/function-calling/orchestration")
    `,
  )
  const imports = Bun.spawnSync(["bun", "run", "imports.mjs"], { cwd: consumer, stdout: "pipe", stderr: "pipe" })
  if (imports.exitCode !== 0) fail(`仓库外 consumer ESM 导入失败:\n${new TextDecoder().decode(imports.stderr)}`)

  await Bun.write(
    join(consumer, "types.ts"),
    `/// <reference types="bun" />\nimport { createEmbeddedRuntime } from "${releasePackageName}/application"\nimport { Nexum } from "${releasePackageName}/client"\nimport { createMemoryPersistence } from "${releasePackageName}/persistence/memory"\nimport { ChatSurface } from "${releasePackageName}/chat-surface"\nimport type { ChatSurfaceProps } from "${releasePackageName}/chat-surface"\nimport { createRequirementOrchestrationPluginSource } from "${releasePackageName}/requirement-orchestration"\nvoid createEmbeddedRuntime\nvoid Nexum\nvoid createMemoryPersistence\nvoid ChatSurface\nvoid createRequirementOrchestrationPluginSource\nconst chatProps: ChatSurfaceProps = { sessionID: "session-1", theme: "light" }\nvoid chatProps\n`,
  )
  const typecheck = Bun.spawnSync(
    ["bunx", "--bun", "tsc", "--noEmit", "--module", "NodeNext", "--moduleResolution", "NodeNext", "--target", "ES2022", "types.ts"],
    { cwd: consumer, stdout: "pipe", stderr: "pipe" },
  )
  if (typecheck.exitCode !== 0) {
    fail(
      `仓库外 consumer TypeScript 检查失败:\n${new TextDecoder().decode(typecheck.stdout)}${new TextDecoder().decode(typecheck.stderr)}`,
    )
  }

  await Bun.write(
    join(consumer, "chat-surface-import.ts"),
    `import { ChatSurface } from "${releasePackageName}/chat-surface"\nimport type { ChatSurfaceProps } from "${releasePackageName}/chat-surface"\nimport "${releasePackageName}/chat-surface/styles.css"\nvoid ChatSurface\nconst props: ChatSurfaceProps = { sessionID: "session-1", theme: "light" }\nvoid props\n`,
  )
  const surfaceBundle = Bun.spawnSync(
    [
      "bun",
      "build",
      "chat-surface-import.ts",
      "--target=browser",
      "--format=esm",
      "--outdir=chat-surface-dist",
      "--external=solid-js",
    ],
    { cwd: consumer, stdout: "pipe", stderr: "pipe" },
  )
  if (surfaceBundle.exitCode !== 0) {
    fail(`仓库外 consumer ChatSurface 浏览器构建失败:\n${new TextDecoder().decode(surfaceBundle.stderr)}`)
  }

  const cli = Bun.spawnSync([join(consumer, "node_modules/.bin/nexum"), "--help"], { cwd: consumer, stdout: "pipe", stderr: "pipe" })
  if (cli.exitCode !== 0) fail(`仓库外 consumer CLI 检查失败:\n${new TextDecoder().decode(cli.stderr)}`)
  if (!existsSync(join(consumer, `node_modules/${releasePackageName}/dist/chat-surface.css`))) fail("仓库外 consumer 缺少 Chat Surface CSS")

  const tar = Bun.spawnSync(["tar", "-tzf", tarball], { stdout: "pipe", stderr: "pipe" })
  if (tar.exitCode !== 0) {
    fail(`tarball 清单读取失败:\n${new TextDecoder().decode(tar.stderr)}`)
    return
  }
  const files = new TextDecoder().decode(tar.stdout).split("\n").filter(Boolean)
  for (const forbidden of ["src/", "test/", ".turbo/", "node_modules/", "packages/", "bun.lock"]) {
    if (files.some((file) => file.includes(`package/${forbidden}`) || file.endsWith(forbidden))) fail(`tarball 包含禁止文件: ${forbidden}`)
  }
  console.log(`external consumer verification passed (${files.length} tarball files)`)
}
