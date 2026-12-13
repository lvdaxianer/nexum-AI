import { expect, test } from "bun:test"
import { lstat, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { createLocalSkillSource } from "../src/local-skill-source.ts"

test("requires an absolute managed Skill root", () => {
  expect(() => createLocalSkillSource({ skillRoot: "./skill-root" })).toThrow("绝对路径")
})

test("defaults the managed Skill root to the current user's home directory", () => {
  expect(createLocalSkillSource().managed?.managedRoot).toBe(homedir())
})

test("removes only a real direct-child Skill directory under a configured root", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-local-skill-root-"))
  const skill = join(root, ".nexum", "skills", "skill")
  await mkdir(skill, { recursive: true })
  const source = createLocalSkillSource({ skillRoot: root })

  expect(source.isConfiguredAddress?.(skill)).toBe(true)
  await source.remove?.(skill)

  await expect(Bun.file(skill).exists()).resolves.toBe(false)
})

test("treats an already-missing direct-child Skill directory as removed", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-local-skill-root-"))
  const globalRoot = join(root, ".nexum", "skills")
  const skill = join(globalRoot, "missing-skill")
  await mkdir(globalRoot, { recursive: true })
  const source = createLocalSkillSource({ skillRoot: root })

  await expect(source.remove?.(skill)).resolves.toBeUndefined()
})

test("rejects removing a root, an outside directory, or a symlink", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-local-skill-root-"))
  const outside = await mkdtemp(join(tmpdir(), "nexum-local-skill-outside-"))
  const globalRoot = join(root, ".nexum", "skills")
  const linked = join(globalRoot, "linked")
  await mkdir(globalRoot, { recursive: true })
  await symlink(outside, linked)
  const source = createLocalSkillSource({ skillRoot: root })

  await expect(source.remove?.(globalRoot)).rejects.toThrow()
  await expect(source.remove?.(outside)).rejects.toThrow()
  await expect(source.remove?.(linked)).rejects.toThrow()
  expect((await lstat(linked)).isSymbolicLink()).toBe(true)
})

test("rejects a configured root that is itself a symlink", async () => {
  const realRoot = await mkdtemp(join(tmpdir(), "nexum-local-skill-real-root-"))
  const linkedRoot = join(tmpdir(), `nexum-local-skill-linked-root-${Date.now()}`)
  await symlink(realRoot, linkedRoot)
  const skill = join(linkedRoot, ".nexum", "skills", "skill")
  await mkdir(skill, { recursive: true })
  const source = createLocalSkillSource({ skillRoot: linkedRoot })

  await expect(source.remove?.(skill)).rejects.toThrow()
  await rm(linkedRoot, { force: true })
  await rm(realRoot, { recursive: true, force: true })
})

test("parses multiple Skill Tool Provider declarations", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-local-skill-tools-"))
  const skill = join(root, ".nexum", "skills", "dip-skill")
  await mkdir(skill, { recursive: true })
  await writeFile(
    join(skill, "SKILL.md"),
    `---
name: dip-skill
description: DIP workflow
tools:
  - provider: dix
    names:
      - dx_create_dip
      - dx_validate_dip
  - provider: mcp
    names:
      - search_docs
---

# DIP workflow
`,
  )
  const [candidate] = await createLocalSkillSource({ skillRoot: root }).discover()

  expect(candidate).toMatchObject({
    status: "ready",
    toolDeclarations: [
      { providerID: "dix", names: ["dx_create_dip", "dx_validate_dip"] },
      { providerID: "mcp", names: ["search_docs"] },
    ],
  })
})

test("changes the Skill digest when Tool declarations change", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-local-skill-digest-"))
  const skill = join(root, ".nexum", "skills", "digest-skill")
  await mkdir(skill, { recursive: true })
  const file = join(skill, "SKILL.md")
  await writeFile(file, `---\nname: digest-skill\ndescription: test\ntools:\n  - provider: dix\n    names:\n      - old_tool\n---\n`)
  const source = createLocalSkillSource({ skillRoot: root })
  const [first] = await source.discover()
  await writeFile(file, `---\nname: digest-skill\ndescription: test\ntools:\n  - provider: dix\n    names:\n      - new_tool\n---\n`)
  const [second] = await source.discover()

  expect(first?.digest).not.toBe(second?.digest)
})

test("rejects a non-array Tool declaration", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-local-skill-invalid-tools-"))
  const skill = join(root, ".nexum", "skills", "invalid-tools")
  await mkdir(skill, { recursive: true })
  await writeFile(join(skill, "SKILL.md"), "---\nname: invalid-tools\ndescription: test\ntools: dix\n---\n")

  const [candidate] = await createLocalSkillSource({ skillRoot: root }).discover()

  expect(candidate?.status).toBe("invalid")
  expect(candidate?.diagnostics).toContain("skill tools declaration is invalid")
})
