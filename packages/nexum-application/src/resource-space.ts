import { realpath } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, isAbsolute, relative, resolve } from "node:path"
import type { NexumResourceSpaceDecision, NexumResourceSpacePort, NexumSessionService, ToolRequest } from "@nexum/core"

const networkCommandPattern = /\b(?:curl|wget|nc|netcat|ssh|scp|sftp|ftp)\b/i
const dynamicShellPattern = /(?:\$\w+|\$\{[^}]+\}|\$\([^)]*\)|`[^`]*`)/
const pathCandidatePattern = /(?:^|[\s"'`()<>|;&])((?:~\/|\/|\.\.?\/)[^\s"'`()<>|;&]*)/g

export interface NexumResourceSpaceOptions {
  readonly sessions: NexumSessionService
}

export function createNexumResourceSpacePort(options: NexumResourceSpaceOptions): NexumResourceSpacePort {
  return {
    async classify(request): Promise<NexumResourceSpaceDecision> {
      if (typeof request.input.attachmentID === "string" && request.input.attachmentID.trim()) {
        return { space: "file-space", requiresExplicitConsent: false }
      }
      if (request.toolName === "web_search" || request.toolName === "web_fetch" || request.action.startsWith("web.") || request.toolName.startsWith("browser_")) {
        return { space: "external", requiresExplicitConsent: true }
      }
      const session = await options.sessions.get(request.sessionID)
      if (!session) return { space: "external", requiresExplicitConsent: true }
      const root = await realpath(session.directory).catch(() => resolve(session.directory))
      const candidates = resourceCandidates(request)
      if (candidates.some((candidate) => isDynamicShellCandidate(request, candidate))) {
        return { space: "external", requiresExplicitConsent: true }
      }
      const outside = await Promise.all(candidates.map((candidate) => isOutsideRoot(root, candidate)))
      return outside.some(Boolean)
        ? { space: "external", requiresExplicitConsent: true }
        : { space: "workspace", requiresExplicitConsent: false }
    },
  }
}

function resourceCandidates(request: ToolRequest): readonly string[] {
  const cwd = typeof request.input.cwd === "string" ? [request.input.cwd] : []
  if (request.action === "shell" || request.toolName.includes("shell")) {
    const command = typeof request.input.command === "string" ? request.input.command : request.resource
    return [...cwd, ...shellPathCandidates(command)]
  }
  if (request.action === "read" || request.action === "write" || request.action === "edit" || request.toolName.startsWith("filesystem_")) {
    return [...cwd, request.resource]
  }
  return cwd
}

function shellPathCandidates(command: string): readonly string[] {
  if (networkCommandPattern.test(command) || dynamicShellPattern.test(command)) return ["/__nexum_external_command__"]
  return [...command.matchAll(pathCandidatePattern)].map((match) => match[1]!).filter(Boolean)
}

function isDynamicShellCandidate(request: ToolRequest, candidate: string): boolean {
  return (request.action === "shell" || request.toolName.includes("shell")) && candidate === "/__nexum_external_command__"
}

async function isOutsideRoot(root: string, candidate: string): Promise<boolean> {
  const normalized = candidate.trim().replaceAll("\\", "/")
  if (!normalized) return false
  if (/^[A-Za-z]:\//.test(normalized)) return true
  const path = normalized === "~" || normalized.startsWith("~/")
    ? resolve(homedir(), normalized === "~" ? "." : normalized.slice(2))
    : isAbsolute(normalized)
      ? resolve(normalized)
      : resolve(root, normalized)
  const canonical = await nearestExistingPath(path)
  return !isWithin(root, canonical)
}

async function nearestExistingPath(path: string): Promise<string> {
  const canonical = await realpath(path).catch(() => undefined)
  if (canonical) return canonical
  const parent = dirname(path)
  if (parent === path) return path
  return nearestExistingPath(parent)
}

function isWithin(root: string, target: string): boolean {
  const path = relative(root, target)
  return path === "" || (path !== ".." && !path.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) && !isAbsolute(path))
}
