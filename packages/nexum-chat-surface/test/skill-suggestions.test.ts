import { expect, test } from "bun:test"
import { mergeSkillSuggestions } from "../src/chat-surface"
import type { NexumSessionSkill, NexumSkill } from "../src/index"

function skill(id: string, namespace: "global" | "session" = "global"): NexumSkill {
  return {
    id,
    name: id,
    description: `${id} skill`,
    digest: `digest-${id}`,
    fileCount: 1,
    files: ["SKILL.md"],
    status: "ready",
    diagnostics: [],
    namespace,
  }
}

function binding(value: NexumSkill): NexumSessionSkill {
  return {
    skillID: value.id,
    skillDigest: value.digest,
    status: "enabled",
    updatedAt: "2026-12-13T00:00:00.000Z",
    skill: value,
  }
}

test("includes Session-only Skills in @ suggestions", () => {
  const global = skill("global-review")
  const session = skill("session-review", "session")

  expect(mergeSkillSuggestions([global], [binding(session)])).toEqual([global, session])
})

test("Session Skill takes precedence over a same-name Global Skill", () => {
  const global = skill("review")
  const session = skill("review", "session")

  expect(mergeSkillSuggestions([global], [binding(session)])).toEqual([session])
})
