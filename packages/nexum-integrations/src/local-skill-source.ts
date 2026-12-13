/** 本地 Skill 目录的发现、校验和文件读取实现。 */

import { createHash, randomUUID } from "node:crypto"
import { cp, lstat, mkdir, readFile, readdir, rename, rm } from "node:fs/promises"
import type { Dirent } from "node:fs"
import { homedir } from "node:os"
import { basename, dirname, isAbsolute, join, posix, resolve, sep } from "node:path"
import { redactNexumSensitiveText } from "@nexum/core"
import type {
  NexumSkillCandidate,
  NexumSkillOwner,
  NexumSkillRegistration,
  NexumSkillSource,
  NexumSkillSourceType,
  NexumSkillStatus,
  NexumSkillToolDeclaration,
} from "@nexum/core"

const defaultMaxFileBytes = 512 * 1024
const localSourceType: NexumSkillSourceType = "local-directory"
const skillIDPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** 本地 Skill 来源的配置。 */
export interface LocalSkillSourceOptions {
  readonly skillRoot?: string
  readonly maxFileBytes?: number
}

/** 创建本地 Skill 目录来源。 */
export function createLocalSkillSource(options: LocalSkillSourceOptions = {}): NexumSkillSource {
  const managedRoot = requireManagedRoot(options.skillRoot ?? homedir())
  const globalRoot = globalDirectory(managedRoot)
  const maxFileBytes = options.maxFileBytes ?? defaultMaxFileBytes
  return {
    discover: async () => {
      await assertManagedRoot()
      return scanRoot(globalRoot, maxFileBytes)
    },
    scan: async (registration) => scanSkillDirectory(registration.address, basename(registration.address) || "registered-skill", maxFileBytes, registration),
    normalizeAddress,
    isConfiguredAddress: (address) => findDirectRoot(normalizeAddress(address)) !== undefined,
    remove: removeSkillDirectory,
    managed: {
      managedRoot,
      copyToManaged,
      installBuiltin,
      discoverOwned,
      removeOwned,
    },
  }

  async function copyToManaged(owner: NexumSkillOwner, address: string, skillID?: string): Promise<string> {
    await assertManagedRoot()
    const normalizedAddress = normalizeAddress(address)
    const source = await inspectCopySource(normalizedAddress, skillID)
    const targetID = skillID ?? source.id
    return copyDirectoryToManaged(normalizedAddress, ownerDirectory(owner), targetID)
  }

  async function installBuiltin(address: string, skillID: string): Promise<string> {
    if (!managedRoot) throw new Error("Skill managed root 未配置")
    await assertManagedRoot()
    const normalizedAddress = normalizeAddress(address)
    await inspectCopySource(normalizedAddress, skillID)
    return copyDirectoryToManaged(normalizedAddress, globalDirectory(managedRoot), skillID)
  }

  async function inspectCopySource(normalizedAddress: string, skillID?: string): Promise<NexumSkillCandidate> {
    const sourceMetadata = await lstat(normalizedAddress).catch(() => undefined)
    if (!sourceMetadata?.isDirectory() || sourceMetadata.isSymbolicLink()) throw new Error("Skill 源目录必须是实际目录")
    const source = await scanSkillDirectory(normalizedAddress, basename(normalizedAddress) || "registered-skill", maxFileBytes)
    if (source.status !== "ready") throw new Error("Skill 源目录无效")
    if (skillID && source.id !== skillID) throw new Error("Skill name 与源目录不匹配")
    return source
  }

  async function copyDirectoryToManaged(normalizedAddress: string, targetRoot: string, targetID: string): Promise<string> {
    if (!skillIDPattern.test(targetID)) throw new Error("Skill ID 无效")
    const target = resolve(targetRoot, targetID)
    if (dirname(target) !== resolve(targetRoot)) throw new Error("Skill 路径越界")
    if (resolve(normalizedAddress) === target) return target
    if (isWithin(normalizedAddress, target) || isWithin(target, normalizedAddress)) throw new Error("Skill 源目录与受控目标不能互相嵌套")
    await mkdir(dirname(target), { recursive: true })
    const temporary = join(dirname(target), `.${targetID}.${randomUUID()}.tmp`)
    const backup = join(dirname(target), `.${targetID}.${randomUUID()}.bak`)
    try {
      await cp(normalizedAddress, temporary, { recursive: true, force: false, errorOnExist: true })
    } catch (error) {
      await rm(temporary, { recursive: true, force: true }).catch(() => {})
      throw error
    }
    const existing = await lstat(target).catch(() => undefined)
    if (existing && (!existing.isDirectory() || existing.isSymbolicLink())) {
      await rm(temporary, { recursive: true, force: true })
      throw new Error("受控 Skill 目标必须是实际目录")
    }
    try {
      if (existing) await rename(target, backup)
      await rename(temporary, target)
    } catch (error) {
      await rm(temporary, { recursive: true, force: true })
      if (existing) {
        await rm(target, { recursive: true, force: true }).catch(() => {})
        await rename(backup, target).catch(() => {})
      }
      throw error
    }
    if (existing) await rm(backup, { recursive: true, force: true }).catch(() => {})
    return target
  }

  async function discoverOwned(owner: NexumSkillOwner): Promise<readonly NexumSkillCandidate[]> {
    await assertManagedRoot()
    const root = ownerDirectory(owner)
    return scanRoot(root, maxFileBytes)
  }

  async function removeOwned(owner: NexumSkillOwner, skillID: string): Promise<void> {
    if (!skillIDPattern.test(skillID)) throw new Error("Skill ID 无效")
    await assertManagedRoot()
    const target = ownedSkillPath(owner, skillID)
    const metadata = await lstat(target).catch(() => undefined)
    if (!metadata) return
    if (!metadata.isDirectory() || metadata.isSymbolicLink()) throw new Error("Skill 目录必须是实际目录")
    await rm(target, { recursive: true, force: false })
  }

  function ownerDirectory(owner: NexumSkillOwner): string {
    if (!managedRoot) throw new Error("Skill managed root 未配置")
    if (owner.namespace === "global") return globalDirectory(managedRoot)
    if (!owner.sessionID || owner.sessionID === "." || owner.sessionID === ".." || owner.sessionID.includes("/") || owner.sessionID.includes("\\") || owner.sessionID.includes("\0")) throw new Error("Session ID 无效")
    const sessionsRoot = resolve(managedRoot, ".nexum", "sessions")
    const directory = resolve(sessionsRoot, owner.sessionID, "skills")
    if (!isWithin(sessionsRoot, directory)) throw new Error("Session Skill 路径越界")
    return directory
  }

  function globalDirectory(root: string): string {
    return join(root, ".nexum", "skills")
  }

  function ownedSkillPath(owner: NexumSkillOwner, skillID: string): string {
    const root = ownerDirectory(owner)
    const target = resolve(root, skillID)
    if (dirname(target) !== resolve(root)) throw new Error("Skill 路径越界")
    return target
  }

  /**
   * 删除受控全局目录下的真实直接子目录。
   *
   * @param address - Skill 源目录地址
   * @author lvdaxianer@yeah.net
   * @date 2026-11-28
   */
  async function removeSkillDirectory(address: string): Promise<void> {
    const normalizedAddress = normalizeAddress(address)
    const root = findDirectRoot(normalizedAddress)
    if (!root) throw new Error("Skill 源目录不在受控全局目录的直接子目录中")
    await assertManagedRoot()
    const rootMetadata = await lstat(root).catch(() => undefined)
    if (!rootMetadata?.isDirectory() || rootMetadata.isSymbolicLink()) throw new Error("Skill 受控 Global 目录必须是实际目录")
    const metadata = await lstat(normalizedAddress).catch((error) => {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined
      throw error
    })
    if (!metadata) return
    if (!metadata.isDirectory() || metadata.isSymbolicLink()) throw new Error("Skill 源目录必须是实际目录")
    await rm(normalizedAddress, { recursive: true, force: false })
  }

  function findDirectRoot(address: string): string | undefined {
    return dirname(address) === globalRoot ? globalRoot : undefined
  }

  /**
   * 校验受控 Skill 根目录不是符号链接或普通文件。
   *
   * @returns 根目录存在时的安全校验结果
   * @author lvdaxianer@yeah.net
   * @date 2026-12-13
   */
  async function assertManagedRoot(): Promise<void> {
    const metadata = await lstat(managedRoot).catch(() => undefined)
    if (metadata && (!metadata.isDirectory() || metadata.isSymbolicLink())) throw new Error("Skill managed root 必须是实际目录")
  }

  function isWithin(root: string, candidate: string): boolean {
    const normalizedRoot = resolve(root)
    const normalizedCandidate = resolve(candidate)
    return normalizedCandidate === normalizedRoot || normalizedCandidate.startsWith(`${normalizedRoot}${sep}`)
  }
}

function requireManagedRoot(value: string): string {
  if (!value.trim() || !isAbsolute(value)) throw new Error("Skill managed root 必须是绝对路径")
  return resolve(value)
}

interface ParsedFrontmatter {
  readonly name?: string
  readonly description?: string
  readonly version?: string
  readonly toolDeclarations?: readonly NexumSkillToolDeclaration[]
  readonly toolsInvalid?: boolean
}

async function scanRoot(root: string, maxFileBytes: number): Promise<NexumSkillCandidate[]> {
  let entries: Dirent[]
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    return []
  }
  const directories = entries.filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
  return Promise.all(directories.map((entry) => scanSkillDirectory(join(root, entry.name), entry.name, maxFileBytes)))
}

async function scanSkillDirectory(
  skillRoot: string,
  fallbackID: string,
  maxFileBytes: number,
  registration?: NexumSkillRegistration,
): Promise<NexumSkillCandidate> {
  const contents = new Map<string, string>()
  const diagnostics: string[] = []
  const files = await loadSkillFiles(skillRoot, contents, maxFileBytes, diagnostics)
  const main = contents.get("SKILL.md")
  const metadata = main === undefined ? undefined : parseFrontmatter(main)
  addMetadataDiagnostics(fallbackID, metadata, main, diagnostics)
  const id = metadata?.name ?? fallbackID
  const status: NexumSkillStatus = diagnostics.length === 0 ? "ready" : "invalid"
  const summary = {
    id,
    name: isSafeMetadata(metadata?.name ?? fallbackID) ? metadata?.name ?? fallbackID : fallbackID,
    description: redactNexumSensitiveText(metadata?.description ?? ""),
    ...(metadata?.version && isSafeMetadata(metadata.version) ? { version: metadata.version } : {}),
    digest: digestFiles(contents),
    fileCount: files.length,
    files,
    status,
    diagnostics,
    ...(metadata?.toolDeclarations ? { toolDeclarations: metadata.toolDeclarations } : {}),
    sourceType: localSourceType,
    sourceKind: registration?.sourceKind ?? "builtin",
    ...(registration?.registeredAt ? { registeredAt: registration.registeredAt } : {}),
    ...(registration ? { updatedAt: registration.updatedAt } : {}),
  }
  return {
    ...summary,
    address: skillRoot,
    read: async (relativePath) => {
      const normalized = normalizeSkillPath(relativePath)
      const content = contents.get(normalized)
      if (content === undefined) throw new Error("Skill 文件不存在")
      return content
    },
  }
}

async function loadSkillFiles(
  skillRoot: string,
  contents: Map<string, string>,
  maxFileBytes: number,
  diagnostics: string[],
): Promise<string[]> {
  try {
    const rootStat = await lstat(skillRoot)
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
      diagnostics.push("skill root must be a real directory")
      return []
    }
    return collectFiles(skillRoot, "", contents, maxFileBytes, diagnostics)
  } catch {
    diagnostics.push("skill root is not readable")
    return []
  }
}

async function collectFiles(
  root: string,
  relativeDirectory: string,
  contents: Map<string, string>,
  maxFileBytes: number,
  diagnostics: string[],
): Promise<string[]> {
  const entries = await readDirectory(join(root, relativeDirectory), diagnostics)
  const files = await Promise.all(entries.map((entry) => collectEntry(root, relativeDirectory, entry, contents, maxFileBytes, diagnostics)))
  return files.flat().sort()
}

async function readDirectory(directory: string, diagnostics: string[]): Promise<Dirent[]> {
  try {
    return await readdir(directory, { withFileTypes: true })
  } catch {
    diagnostics.push("skill files are not readable")
    return []
  }
}

async function collectEntry(
  root: string,
  relativeDirectory: string,
  entry: Dirent,
  contents: Map<string, string>,
  maxFileBytes: number,
  diagnostics: string[],
): Promise<string[]> {
  const relativePath = toRelativePath(join(relativeDirectory, entry.name))
  if (entry.isSymbolicLink()) {
    diagnostics.push("skill contains a symbolic link")
    return []
  }
  if (entry.isDirectory()) return collectFiles(root, relativePath, contents, maxFileBytes, diagnostics)
  if (!entry.isFile()) {
    diagnostics.push("skill contains an unsupported file type")
    return []
  }
  const content = await readSkillFile(join(root, relativePath), maxFileBytes, diagnostics)
  if (content === undefined) return []
  contents.set(relativePath, content)
  return [relativePath]
}

async function readSkillFile(absolutePath: string, maxFileBytes: number, diagnostics: string[]): Promise<string | undefined> {
  try {
    const file = await readFile(absolutePath)
    if (file.byteLength > maxFileBytes) {
      diagnostics.push("skill file exceeds the size limit")
      return undefined
    }
    return file.toString("utf8")
  } catch {
    diagnostics.push("skill file is not readable")
    return undefined
  }
}

function addMetadataDiagnostics(
  fallbackID: string,
  metadata: ParsedFrontmatter | undefined,
  main: string | undefined,
  diagnostics: string[],
): void {
  if (main === undefined) diagnostics.push("missing SKILL.md")
  if (main !== undefined && metadata === undefined) diagnostics.push("invalid SKILL.md frontmatter")
  const id = metadata?.name ?? fallbackID
  if (!skillIDPattern.test(id)) diagnostics.push("skill id is invalid")
  if (main !== undefined && !metadata?.description) diagnostics.push("missing skill description")
  if (main !== undefined && metadata?.version && !isSafeMetadata(metadata.version)) diagnostics.push("skill version is invalid")
  if (metadata?.toolsInvalid) diagnostics.push("skill tools declaration is invalid")
}

function parseFrontmatter(content: string): ParsedFrontmatter | undefined {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  if (!match) return undefined
  const lines = match[1]!.split(/\r?\n/)
  const values: Record<string, string> = {}
  let tools: readonly NexumSkillToolDeclaration[] | undefined
  let toolsInvalid = false
  lines.forEach((line) => {
    const separator = line.indexOf(":")
    if (separator <= 0) return
    const key = line.slice(0, separator).trim()
    if (key === "tools" && line === line.trimStart()) return
    const value = line.slice(separator + 1).trim().replace(/^['"]|['"]$/g, "")
    values[key] = value
  })
  if (!values.name || !values.description) return undefined
  const toolsLine = lines.find((line) => /^tools\s*:/u.test(line))
  if (toolsLine) {
    const parsed = parseToolDeclarations(lines, lines.indexOf(toolsLine))
    tools = parsed.declarations
    toolsInvalid = parsed.invalid
  }
  return {
    name: values.name,
    description: values.description,
    ...(values.version ? { version: values.version } : {}),
    ...(tools ? { toolDeclarations: tools } : {}),
    ...(toolsInvalid ? { toolsInvalid: true } : {}),
  }
}

function parseToolDeclarations(lines: readonly string[], toolsIndex: number): {
  readonly declarations: readonly NexumSkillToolDeclaration[]
  readonly invalid: boolean
} {
  const toolsLine = lines[toolsIndex]!.slice(lines[toolsIndex]!.indexOf(":") + 1).trim()
  if (toolsLine === "[]") return { declarations: [], invalid: false }
  if (toolsLine) return { declarations: [], invalid: true }
  const declarations: NexumSkillToolDeclaration[] = []
  let providerID: string | undefined
  let names: string[] | undefined
  let invalid = false
  const flush = () => {
    if (providerID === undefined && names === undefined) return
    if (!providerID || !names || names.length === 0) {
      invalid = true
      return
    }
    declarations.push({ providerID, names: [...names] })
  }
  for (const line of lines.slice(toolsIndex + 1)) {
    if (!line.trim()) continue
    const indentation = line.length - line.trimStart().length
    const item = line.trim()
    if (indentation === 2 && item.startsWith("-")) {
      flush()
      providerID = undefined
      names = undefined
      const value = item.slice(1).trim()
      if (!value.startsWith("provider:")) {
        invalid = true
        continue
      }
      providerID = cleanYamlValue(value.slice("provider:".length))
      continue
    }
    if (indentation === 4 && item.startsWith("names:")) {
      const value = item.slice("names:".length).trim()
      if (!value) {
        names = []
        continue
      }
      const inlineNames = parseInlineNames(value)
      if (!inlineNames) invalid = true
      else names = inlineNames
      continue
    }
    if (indentation >= 6 && item.startsWith("-")) {
      if (!names) {
        invalid = true
        continue
      }
      names.push(cleanYamlValue(item.slice(1)))
      continue
    }
    if (indentation === 0) break
    invalid = true
  }
  flush()
  const seen = new Set<string>()
  if (declarations.some((declaration) => {
    if (!isSafeToolName(declaration.providerID)) return true
    return declaration.names.some((name) => !isSafeToolName(name) || seen.has(name) || !seen.add(name))
  })) invalid = true
  return { declarations: invalid ? [] : declarations, invalid }
}

function parseInlineNames(value: string): string[] | undefined {
  if (!value.startsWith("[") || !value.endsWith("]")) return undefined
  const body = value.slice(1, -1).trim()
  return body ? body.split(",").map(cleanYamlValue).filter(Boolean) : []
}

function cleanYamlValue(value: string): string {
  return value.trim().replace(/^['"]|['"]$/g, "")
}

function isSafeToolName(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_.-]*$/u.test(value)
}

function digestFiles(contents: ReadonlyMap<string, string>): string {
  const hash = createHash("sha256")
  ;[...contents.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .forEach(([relativePath, content]) => {
      hash.update(relativePath)
      hash.update("\0")
      hash.update(content)
      hash.update("\0")
    })
  return hash.digest("hex")
}

function normalizeAddress(value: string): string {
  const address = value.trim()
  if (!address) throw new Error("Skill 地址不能为空")
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(address)) throw new Error("当前仅支持本地 Skill 目录地址")
  return resolve(address)
}

function normalizeSkillPath(value: string): string {
  if (!value || value.includes("\\") || value.includes("\0")) throw new Error("Skill 文件路径无效")
  const normalized = posix.normalize(value)
  if (normalized === "." || normalized.startsWith("../") || normalized.includes("/../") || posix.isAbsolute(normalized)) {
    throw new Error("Skill 文件路径越界")
  }
  return normalized
}

function toRelativePath(value: string): string {
  return value.split("\\").join("/")
}

function isSafeMetadata(value: string): boolean {
  return value.length > 0 && !value.includes("\n") && !value.includes("\r")
}
