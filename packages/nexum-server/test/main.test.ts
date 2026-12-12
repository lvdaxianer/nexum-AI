import { expect, test } from "bun:test"
import { resolve } from "node:path"
import { createNexumRuntimeOptions } from "../src/main.ts"

test("服务 Runtime 启动配置包含默认受控 Skill root", () => {
  expect(createNexumRuntimeOptions().skillRoot).toBe(resolve(process.cwd()))
})
