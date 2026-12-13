import { dirname, normalize, resolve } from "node:path"

const root = resolve(".")
const labels = ["English", "简体中文", "日本語", "한국어", "Español", "Português (Brasil)", "繁體中文"]
const suffixes = ["", ".zh-CN", ".ja-JP", ".ko-KR", ".es", ".pt-BR", ".zh-TW"]
const stems = [
  "QUICKSTART",
  "apis/nexum",
  "docs/headless-core-poc",
  ...glob("docs/architecture/*.md"),
  ...glob("docs/capabilities/*.md"),
  ...glob("docs/ui/*.md"),
  ...glob("docs/examples/*.md"),
  ...glob("docs/modules/*.md"),
].filter((file) => {
  const name = file.split("/").at(-1) ?? ""
  return !name.startsWith("README") && !/\.(?:zh-CN|ja-JP|ko-KR|es|pt-BR|zh-TW)\.md$/.test(name)
}).map((file) => file.replace(/\.md$/, ""))

const files = new Set([
  ...new TextDecoder().decode(Bun.spawnSync(["git", "ls-files"]).stdout).trim().split("\n").filter(Boolean),
  ...glob("QUICKSTART*.md"),
  ...glob("apis/**/*.md"),
  ...glob("docs/*.md"),
  ...glob("docs/architecture/*.md"),
  ...glob("docs/capabilities/*.md"),
  ...glob("docs/ui/*.md"),
  ...glob("docs/examples/*.md"),
  ...glob("docs/modules/*.md"),
])
const failures: string[] = []
const readmeDirs = [...new Set([...files]
  .filter((file) => /(^|\/)README\.md$/.test(file) && !file.includes("/zh-CN/") && !file.startsWith("openspec/") && !file.startsWith("docs/superpowers/"))
  .map((file) => dirname(file)))]

for (const stem of stems) {
  for (const suffix of suffixes) {
    const file = `${stem}${suffix}.md`
    if (!files.has(file)) failures.push(`missing locale file: ${file}`)
  }
}

for (const directory of readmeDirs) {
  for (const suffix of suffixes) {
    const file = `${directory === "." ? "" : `${directory}/`}README${suffix}.md`
    if (!files.has(file)) failures.push(`missing README locale: ${file}`)
  }
}

for (const file of files) {
  if (!isPublicDocument(file)) continue
  const text = await readText(file)
  const navigation = text.split("\n").slice(0, 8).find((line) => labels.every((label) => line.includes(`[${label}]`) || line.includes(label)))
  if (!navigation) failures.push(`incomplete language navigation: ${file}`)
  checkLinks(file, text)
}

if (failures.length) {
  console.log(failures.join("\n"))
  process.exit(1)
}

console.log(`documentation locale verification passed (${stems.length} stems, ${files.size} files)`)

function glob(pattern: string) {
  return [...new Bun.Glob(pattern).scanSync({ cwd: root, onlyFiles: true })]
}

function isPublicDocument(file: string) {
  return /(^|\/)README(?:\.[^.]+)?\.md$/.test(file) && !file.startsWith("openspec/") && !file.startsWith("docs/superpowers/") || /^(?:QUICKSTART(?:\.[^.]+)?\.md|apis\/(?:zh-CN\/)?nexum(?:\.[^.]+)?\.md|docs\/(?:architecture|capabilities|ui|examples|modules)\/.*\.md)$/.test(file)
}

async function readText(file: string) {
  if (await Bun.file(resolve(root, file)).exists()) return Bun.file(resolve(root, file)).text()
  const result = Bun.spawnSync(["git", "show", `HEAD:${file}`])
  return new TextDecoder().decode(result.stdout)
}

function checkLinks(file: string, text: string) {
  const links = /!?(?:\[[^\]]*\])\(([^)]+)\)/g
  const documentText = text.replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, "")
  for (const match of documentText.matchAll(links)) {
    const target = match[1].split(" ")[0].replace(/^<|>$/g, "")
    if (!target || target.startsWith("#") || target.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//")) continue
    const clean = target.split("#")[0].split("?")[0].replace(/\/+$/, "")
    if (!clean) continue
    const candidate = normalize(clean.startsWith("/") ? clean.slice(1) : `${dirname(file)}/${clean}`)
    if (!files.has(candidate) && ![...files].some((entry) => entry.startsWith(`${candidate}/`))) {
      failures.push(`broken link: ${file} -> ${target} (${candidate})`)
    }
  }
}
