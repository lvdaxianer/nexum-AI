import { dirname, relative, resolve } from "node:path"

const root = resolve(".")
const locales = [
  { suffix: "", label: "English" },
  { suffix: ".zh-CN", label: "简体中文" },
  { suffix: ".ja-JP", label: "日本語" },
  { suffix: ".ko-KR", label: "한국어" },
  { suffix: ".es", label: "Español" },
  { suffix: ".pt-BR", label: "Português (Brasil)" },
  { suffix: ".zh-TW", label: "繁體中文" },
]

const canonicalFiles = [
  "QUICKSTART.md",
  "apis/nexum.md",
  "docs/headless-core-poc.md",
  ...glob("docs/architecture/*.md"),
  ...glob("docs/capabilities/*.md"),
  ...glob("docs/ui/*.md"),
  ...glob("docs/examples/*.md"),
  ...glob("docs/modules/*.md"),
].filter((file) => {
  const name = file.split("/").at(-1) ?? ""
  return !name.startsWith("README") && !/\.(?:zh-CN|ja-JP|ko-KR|es|pt-BR|zh-TW)\.md$/.test(name)
})

for (const canonicalFile of canonicalFiles) {
  const canonical = canonicalFile.replace(/\.md$/, "")
  const legacyChinese = findLegacyChinese(canonicalFile)
  const englishText = await readText(canonicalFile)
  const chineseText = legacyChinese ? await readText(legacyChinese) : englishText

  for (const locale of locales) {
    const target = locale.suffix ? `${canonical}${locale.suffix}.md` : canonicalFile
    const source = locale.suffix === ".zh-CN" ? chineseText : englishText
    const nav = languageNavigation(target, canonical)
    const sourcePath = locale.suffix === ".zh-CN" && legacyChinese ? legacyChinese : canonicalFile
    const content = withNavigation(relocateLinks(source, sourcePath, target), nav)
    await Bun.write(resolve(root, target), content)
  }

  if (legacyChinese) {
    const legacySource = await readText(legacyChinese)
    await Bun.write(resolve(root, legacyChinese), withNavigation(legacySource, languageNavigation(legacyChinese, canonical)))
  }
}

console.log(`generated multilingual navigation for ${canonicalFiles.length} documentation stems`)

function glob(pattern: string) {
  return [...new Bun.Glob(pattern).scanSync({ cwd: root, onlyFiles: true })]
}

async function readText(file: string) {
  if (await Bun.file(resolve(root, file)).exists()) return Bun.file(resolve(root, file)).text()
  const result = Bun.spawnSync(["git", "show", `HEAD:${file}`])
  if (result.exitCode !== 0) throw new Error(`Cannot read tracked file: ${file}`)
  return new TextDecoder().decode(result.stdout)
}

function findLegacyChinese(canonicalFile: string) {
  if (canonicalFile === "QUICKSTART.md") return "QUICKSTART.zh-CN.md"
  if (canonicalFile.startsWith("apis/")) return canonicalFile.replace(/^apis\//, "apis/zh-CN/")
  if (!canonicalFile.startsWith("docs/")) return undefined
  const legacy = canonicalFile.replace(/^docs\//, "docs/zh-CN/")
  return tracked(legacy) ? legacy : undefined
}

function tracked(file: string) {
  return Bun.spawnSync(["git", "cat-file", "-e", `HEAD:${file}`]).exitCode === 0
}

function languageNavigation(target: string, canonical: string) {
  const targetDir = dirname(target)
  return locales
    .map((locale) => {
      const variant = `${canonical}${locale.suffix}.md`
      const href = relative(targetDir, variant) || "./"
      return `[${locale.label}](${href})`
    })
    .join(" · ")
}

function withNavigation(source: string, navigation: string) {
  const lines = source.replace(/^\uFEFF/, "").split("\n")
  const headingIndex = lines.findIndex((line) => /^#\s+/.test(line))
  if (headingIndex < 0) return `${navigation}\n\n${source}`

  let cursor = headingIndex + 1
  while (cursor < lines.length && lines[cursor].trim() === "") cursor += 1
  if (cursor < lines.length && isLanguageNavigation(lines[cursor])) cursor += 1
  while (cursor < lines.length && lines[cursor].trim() === "") cursor += 1

  return [
    ...lines.slice(0, headingIndex + 1),
    "",
    navigation,
    "",
    ...lines.slice(cursor),
  ].join("\n").replace(/\n{3,}/g, "\n\n").replace(/\n+$/, "\n")
}

function relocateLinks(source: string, from: string, to: string) {
  if (from === to) return source
  return source.replace(/(!?\[[^\]]*\])\(([^)\s]+)([^)]*)\)/g, (match, label, target, suffix) => {
    if (!target || target.startsWith("#") || target.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(target)) return match
    const pathTarget = target.split(/[?#]/, 1)[0]
    const targetSuffix = target.slice(pathTarget.length)
    const absolute = resolve(root, dirname(from), pathTarget)
    const moved = relative(dirname(resolve(root, to)), absolute) || "./"
    return `${label}(${moved}${targetSuffix}${suffix})`
  })
}

function isLanguageNavigation(line: string) {
  return /\[(?:English|中文|简体中文|日本語|한국어|Español|Português(?: \(Brasil\))?|繁體中文)\]/.test(line)
}
