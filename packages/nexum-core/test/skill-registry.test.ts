import { expect, test } from "bun:test"
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createLocalSkillSource } from "../../nexum-integrations/src/local-skill-source.ts"
import { createNexumSkillRegistry } from "../../nexum-application/src/index.ts"

async function makeSkill(root: string, directory: string, name = directory) {
  const skillRoot = join(root, directory)
  await mkdir(join(skillRoot, "references"), { recursive: true })
  await mkdir(join(skillRoot, "scripts"), { recursive: true })
  await writeFile(
    join(skillRoot, "SKILL.md"),
    `---\nname: ${name}\ndescription: A test skill\nversion: 0.1.0\n---\n\n# ${name}\n\nUse the registered workflow.\n`,
  )
  await writeFile(join(skillRoot, "references", "contract.md"), "contract")
  await writeFile(join(skillRoot, "scripts", "check.py"), "print('ok')\n")
  return skillRoot
}

async function makeManagedSkill(root: string, directory: string, name = directory) {
  return makeSkill(join(root, ".nexum", "skills"), directory, name)
}

test("discovers a complete directory skill with a stable digest and safe file manifest", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-source-"))
  const source = await makeSkill(sourceRoot, "example-skill")
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-managed-"))
  const registry = createNexumSkillRegistry({
    builtins: [{ name: "example-skill", path: source }],
    skillRoot: root,
  })

  await registry.refresh()
  const [summary] = await registry.list()
  const skill = await registry.get("example-skill")

  expect(summary).toMatchObject({
    id: "example-skill",
    name: "example-skill",
    description: "A test skill",
    version: "0.1.0",
    status: "ready",
    fileCount: 3,
    sourceKind: "builtin",
  })
  expect(summary?.files).toEqual(["SKILL.md", "references/contract.md", "scripts/check.py"])
  expect(summary?.digest).toMatch(/^[a-f0-9]{64}$/)
  expect(skill).toBeDefined()
  await expect(skill?.read("SKILL.md")).resolves.toContain("Use the registered workflow")
  expect(JSON.stringify(summary)).not.toContain(root)
})

test("keeps external registrations distinct from built-in Skills", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-external-"))
  const skillRoot = await makeSkill(sourceRoot, "external-skill")
  const registry = createNexumSkillRegistry({ skillRoot: sourceRoot })

  await expect(registry.register(skillRoot)).resolves.toMatchObject({ sourceKind: "registered" })
})

test("installs built-in Skills into the managed global namespace", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-builtin-source-"))
  const source = await makeSkill(sourceRoot, "bundled-skill")
  const managedRoot = await mkdtemp(join(tmpdir(), "nexum-skill-builtin-managed-"))
  const registry = createNexumSkillRegistry({
    builtins: [{ name: "bundled-skill", path: source }],
    skillRoot: managedRoot,
  })

  const [summary] = await registry.list()

  expect(summary).toMatchObject({ id: "bundled-skill", sourceKind: "builtin", status: "ready" })
  expect(await Bun.file(join(managedRoot, ".nexum", "skills", "bundled-skill", "SKILL.md")).exists()).toBe(true)
  expect(await Bun.file(join(source, "SKILL.md")).exists()).toBe(true)

  const restored = createNexumSkillRegistry({ skillRoot: managedRoot })
  await expect(restored.list()).resolves.toMatchObject([{ id: "bundled-skill", sourceKind: "builtin", status: "ready" }])
})

test("defaults discovered custom source candidates to external ownership", async () => {
  const candidate = {
    id: "custom-source-skill",
    name: "custom-source-skill",
    description: "custom source",
    digest: "custom-digest",
    fileCount: 1,
    files: ["SKILL.md"],
    status: "ready" as const,
    diagnostics: [],
    sourceType: "local-directory" as const,
    address: "/custom/source",
    read: async () => "# Custom source\n",
  }
  const source = {
    discover: async () => [candidate],
    scan: async () => candidate,
    normalizeAddress: (address: string) => address,
  }
  const registry = createNexumSkillRegistry({ source })

  await registry.refresh()

  await expect(registry.list()).resolves.toMatchObject([{ id: "custom-source-skill", sourceKind: "registered" }])
})

test("marks an incomplete or symlink-escaping skill invalid without exposing its path", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-"))
  const invalid = join(root, ".nexum", "skills", "broken")
  await mkdir(invalid, { recursive: true })
  await writeFile(join(invalid, "README.md"), "missing SKILL.md")
  const outside = await mkdtemp(join(tmpdir(), "nexum-skill-outside-"))
  await makeSkill(outside, "outside")
  await symlink(join(outside, "outside", "references"), join(invalid, "references"))

  const registry = createNexumSkillRegistry({ skillRoot: root })
  await registry.refresh()
  const [summary] = await registry.list()

  expect(summary?.status).toBe("invalid")
  expect(summary?.diagnostics.join(" ")).not.toContain(root)
  expect(await registry.get("broken")).toBeUndefined()
})

test("reports duplicate skill IDs as conflicts instead of silently overriding a source", async () => {
  const first = await mkdtemp(join(tmpdir(), "nexum-skill-first-"))
  const second = await mkdtemp(join(tmpdir(), "nexum-skill-second-"))
  await makeManagedSkill(first, "first", "shared")
  await makeManagedSkill(second, "second", "shared")
  const firstLocalSource = createLocalSkillSource({ skillRoot: first })
  const secondLocalSource = createLocalSkillSource({ skillRoot: second })
  const source = {
    ...firstLocalSource,
    discover: async () => [...await firstLocalSource.discover(), ...await secondLocalSource.discover()],
    scan: async (registration: Parameters<typeof firstLocalSource.scan>[0]) => firstLocalSource.scan(registration),
  }
  const registry = createNexumSkillRegistry({ source })

  await registry.refresh()
  const summaries = await registry.list()

  expect(summaries).toHaveLength(1)
  expect(summaries[0]).toMatchObject({ id: "shared", status: "conflict" })
  expect(summaries[0]?.diagnostics).toContain("duplicate skill id")
  expect(await registry.get("shared")).toBeUndefined()
})

test("does not expose credential-shaped metadata in validation diagnostics", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-"))
  const skillRoot = join(root, ".nexum", "skills", "secret-skill")
  await mkdir(skillRoot, { recursive: true })
  await writeFile(
    join(skillRoot, "SKILL.md"),
    "---\nname: secret-skill\ndescription: token=should-not-leak\n---\n",
  )
  const registry = createNexumSkillRegistry({ skillRoot: root })

  await registry.refresh()
  const [summary] = await registry.list()

  expect(JSON.stringify(summary)).not.toContain("should-not-leak")
  expect(summary?.description).toBe("token=[REDACTED]")
})

test("registers an address and restores the Skill after a new registry is created", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-source-"))
  const skillRoot = await makeSkill(sourceRoot, "persisted-skill")
  const dataRoot = await mkdtemp(join(tmpdir(), "nexum-skill-data-"))
  const filePath = join(dataRoot, "skills.json")
  const first = createNexumSkillRegistry({ filePath, skillRoot: dataRoot })

  await expect(first.register(skillRoot)).resolves.toMatchObject({ id: "persisted-skill", status: "ready" })
  expect(JSON.parse(await readFile(filePath, "utf8")).registrations).toHaveLength(1)

  const second = createNexumSkillRegistry({ filePath, skillRoot: dataRoot })
  await second.refresh()
  await expect(second.list()).resolves.toMatchObject([{ id: "persisted-skill", status: "ready" }])
})

test("re-registering an address is idempotent", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-source-"))
  const skillRoot = await makeSkill(sourceRoot, "idempotent-skill")
  const dataRoot = await mkdtemp(join(tmpdir(), "nexum-skill-data-"))
  const filePath = join(dataRoot, "skills.json")
  const registry = createNexumSkillRegistry({ filePath, skillRoot: dataRoot })

  await registry.register(skillRoot)
  await registry.register(`${skillRoot}/.`)

  await expect(registry.list()).resolves.toHaveLength(1)
  expect(JSON.parse(await readFile(filePath, "utf8")).registrations).toHaveLength(1)
})

test("unregisters a Skill without deleting its source directory", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-source-"))
  const skillRoot = await makeSkill(sourceRoot, "removable-skill")
  const dataRoot = await mkdtemp(join(tmpdir(), "nexum-skill-data-"))
  const filePath = join(dataRoot, "skills.json")
  const skillFile = join(skillRoot, "SKILL.md")
  const original = await readFile(skillFile, "utf8")
  const registry = createNexumSkillRegistry({ filePath, skillRoot: dataRoot })

  await registry.register(skillRoot)
  await registry.unregister("removable-skill")

  await expect(registry.list()).resolves.toEqual([])
  await expect(readFile(skillFile, "utf8")).resolves.toBe(original)
  expect(JSON.parse(await readFile(filePath, "utf8")).registrations).toEqual([])
})

test("rejects unregistering a built-in Skill", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-built-in-source-"))
  const source = await makeSkill(sourceRoot, "built-in-skill")
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-built-in-managed-"))
  const registry = createNexumSkillRegistry({
    builtins: [{ name: "built-in-skill", path: source }],
    skillRoot: root,
  })

  await registry.refresh()

  await expect(registry.unregister("built-in-skill")).rejects.toMatchObject({ code: "builtin" })
  await expect(registry.list()).resolves.toMatchObject([{ id: "built-in-skill", sourceKind: "builtin" }])
})

test("deletes a built-in Skill source only through its configured root", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-built-in-delete-source-"))
  const source = await makeSkill(sourceRoot, "deletable-skill")
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-built-in-delete-managed-"))
  const registry = createNexumSkillRegistry({
    builtins: [{ name: "deletable-skill", path: source }],
    skillRoot: root,
  })

  await registry.refresh()
  await registry.remove("deletable-skill")

  await expect(Bun.file(join(root, ".nexum", "skills", "deletable-skill", "SKILL.md")).exists()).resolves.toBe(false)
  await expect(registry.list()).resolves.toEqual([])
})

test("cleans up a built-in registration when its controlled source is already missing", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-missing-source-"))
  const source = await makeSkill(sourceRoot, "missing-source-skill")
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-missing-managed-"))
  const registry = createNexumSkillRegistry({
    builtins: [{ name: "missing-source-skill", path: source }],
    skillRoot: root,
  })

  await registry.refresh()
  await rm(join(root, ".nexum", "skills", "missing-source-skill"), { recursive: true })

  await expect(registry.remove("missing-source-skill")).resolves.toBeUndefined()
  await expect(registry.list()).resolves.toEqual([])
})

test("deletes a registered Global copy without deleting the original source", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-external-delete-"))
  const skillRoot = await makeSkill(sourceRoot, "protected-skill")
  const managedRoot = await mkdtemp(join(tmpdir(), "nexum-managed-global-delete-"))
  const registry = createNexumSkillRegistry({ skillRoot: managedRoot })

  await registry.register(skillRoot)
  expect(await Bun.file(join(managedRoot, ".nexum", "skills", "protected-skill", "SKILL.md")).exists()).toBe(true)

  await registry.remove("protected-skill")
  await expect(Bun.file(join(skillRoot, "SKILL.md")).exists()).resolves.toBe(true)
  expect(await Bun.file(join(managedRoot, ".nexum", "skills", "protected-skill", "SKILL.md")).exists()).toBe(false)
})

test("rejects deleting a replaced Skill directory and preserves its registration", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-replaced-delete-source-"))
  const source = await makeSkill(sourceRoot, "replaced-skill")
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-replaced-delete-managed-"))
  const registry = createNexumSkillRegistry({
    builtins: [{ name: "replaced-skill", path: source }],
    skillRoot: root,
  })

  await registry.refresh()
  await writeFile(join(root, ".nexum", "skills", "replaced-skill", "SKILL.md"), "---\nname: replacement-skill\ndescription: replacement\n---\n")

  await expect(registry.remove("replaced-skill")).rejects.toMatchObject({ code: "source_not_removable" })
  await expect(Bun.file(join(root, ".nexum", "skills", "replaced-skill", "SKILL.md")).exists()).resolves.toBe(true)
})

test("keeps a built-in registration when source deletion fails", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-delete-failure-source-"))
  const source = await makeSkill(sourceRoot, "failed-delete-skill")
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-delete-failure-managed-"))
  const localSource = createLocalSkillSource({ skillRoot: root })
  const failingSource = {
    ...localSource,
    remove: async () => {
      throw new Error("delete failed")
    },
  }
  const registry = createNexumSkillRegistry({
    builtins: [{ name: "failed-delete-skill", path: source }],
    skillRoot: root,
    source: failingSource,
  })

  await registry.refresh()

  await expect(registry.remove("failed-delete-skill")).rejects.toMatchObject({ code: "source_remove_failed" })
  await expect(registry.list()).resolves.toMatchObject([{ id: "failed-delete-skill", sourceKind: "builtin" }])
})

test("serializes concurrent built-in removal without reviving the registration", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-concurrent-delete-source-"))
  const source = await makeSkill(sourceRoot, "concurrent-delete-skill")
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-concurrent-delete-managed-"))
  const registry = createNexumSkillRegistry({
    builtins: [{ name: "concurrent-delete-skill", path: source }],
    skillRoot: root,
  })

  await registry.refresh()
  await Promise.allSettled([registry.remove("concurrent-delete-skill"), registry.remove("concurrent-delete-skill")])

  await expect(registry.list()).resolves.toEqual([])
})

test("refreshing one registered Skill keeps other registered Skills available", async () => {
  const sourceRoot = await mkdtemp(join(tmpdir(), "nexum-skill-source-"))
  const firstSkill = await makeSkill(sourceRoot, "first-skill")
  const secondSkill = await makeSkill(sourceRoot, "second-skill")
  const dataRoot = await mkdtemp(join(tmpdir(), "nexum-skill-data-"))
  const registry = createNexumSkillRegistry({ filePath: join(dataRoot, "skills.json"), skillRoot: dataRoot })

  await registry.register(firstSkill)
  await registry.register(secondSkill)
  await registry.refresh("first-skill")

  await expect(registry.list()).resolves.toMatchObject([
    { id: "first-skill", status: "ready" },
    { id: "second-skill", status: "ready" },
  ])
})
