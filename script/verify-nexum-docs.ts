import { existsSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { releasePackageName } from "./nexum-package"

const modules = [
  { package: "nexum-core", subpath: `${releasePackageName}/core`, public: true },
  { package: "nexum-protocol", subpath: `${releasePackageName}/protocol`, public: true },
  { package: "nexum-application", subpath: `${releasePackageName}/application`, public: true },
  { package: "nexum-web", subpath: `${releasePackageName}/web`, public: true },
  { package: "nexum-persistence", subpath: `${releasePackageName}/persistence`, public: true },
  { package: "nexum-persistence-memory", subpath: `${releasePackageName}/persistence/memory`, public: true },
  { package: "nexum-persistence-file", subpath: `${releasePackageName}/persistence/file`, public: true },
  { package: "nexum-persistence-sqlite", subpath: `${releasePackageName}/persistence/sqlite`, public: true },
  { package: "nexum-persistence-postgres", subpath: `${releasePackageName}/persistence/postgres`, public: true },
  { package: "nexum-integrations", subpath: `${releasePackageName}/integrations`, public: true },
  { package: "nexum-client", subpath: `${releasePackageName}/client`, public: true },
  { package: "nexum-server", subpath: `${releasePackageName}/server`, public: true },
  { package: "nexum-surface-adapter", subpath: `${releasePackageName}/surface-adapter`, public: true },
  { package: "nexum-chat-surface", subpath: `${releasePackageName}/chat-surface`, public: true },
  { package: "nexum-cli", subpath: `${releasePackageName}/cli`, public: true },
  { package: "nexum-function-calling", subpath: `${releasePackageName}/function-calling`, public: true },
  { package: "nexum-test", subpath: "Test Workbench", public: false },
] as const

const failures: string[] = []
for (const module of modules) {
  const packageReadme = join(process.cwd(), "packages", module.package, "README.md")
  const moduleDoc = join(process.cwd(), "docs", "modules", `${module.package}.md`)
  if (!existsSync(packageReadme)) failures.push(`缺少 ${packageReadme}`)
  if (!existsSync(moduleDoc)) failures.push(`缺少 ${moduleDoc}`)
  if (!existsSync(packageReadme) || !existsSync(moduleDoc)) continue
  const packageText = await Bun.file(packageReadme).text()
  const moduleText = await Bun.file(moduleDoc).text()
  if (!packageText.includes(module.subpath)) failures.push(`${module.package}/README.md 未说明 ${module.subpath}`)
  if (!moduleText.includes(module.subpath)) failures.push(`docs/modules/${module.package}.md 未说明 ${module.subpath}`)
  if (module.public && !packageText.includes(`npm install ${releasePackageName}`)) {
    failures.push(`${module.package}/README.md 缺少 npm install ${releasePackageName}`)
  }
  if (!module.public && !packageText.includes("内部")) failures.push(`${module.package}/README.md 未标记内部模块`)
}

const locales = ["zh-CN", "zh-TW", "es", "ja-JP", "ko-KR", "pt-BR"] as const
const localizedReadmes: string[] = []
const localizedModuleDocs: string[] = []

for (const module of modules) {
  for (const locale of locales) {
    const readme = join(process.cwd(), "packages", module.package, `README.${locale}.md`)
    const doc = join(process.cwd(), "docs", "modules", `${module.package}.${locale}.md`)
    if (!existsSync(readme)) failures.push(`缺少多语言文档 ${readme}`)
    else localizedReadmes.push(readme)
    if (!existsSync(doc)) failures.push(`缺少多语言模块文档 ${doc}`)
    else localizedModuleDocs.push(doc)
  }
}

for (const indexFile of [join(process.cwd(), "docs", "modules", "README.md"), join(process.cwd(), "docs", "modules", "README.zh-CN.md")]) {
  if (!existsSync(indexFile)) {
    failures.push(`缺少模块索引 ${indexFile}`)
    continue
  }
  const indexText = await Bun.file(indexFile).text()
  for (const module of modules) {
    if (!indexText.includes(module.package)) failures.push(`${indexFile} 未收录 ${module.package}`)
  }
}

for (const filePath of [...localizedReadmes, ...localizedModuleDocs]) {
  const text = await Bun.file(filePath).text()
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const link = match[1]
    if (link.startsWith("http://") || link.startsWith("https://") || link.startsWith("mailto:") || link.startsWith("#")) continue
    const target = link.split("#")[0] ?? ""
    if (!target.endsWith(".md")) continue
    const resolved = resolve(dirname(filePath), target)
    if (!existsSync(resolved)) failures.push(`${filePath} 存在失效链接 ${link}`)
  }
}

if (failures.length > 0) {
  console.error(["nexum docs verification failed:", ...failures.map((failure) => `- ${failure}`)].join("\n"))
  process.exit(1)
}
console.log(`nexum docs verification passed (${modules.length} modules)`)
