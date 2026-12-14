// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine } from '@shared/protocol'
import type { PermissionPolicy } from '../../store/policies'

export interface PolicyEvaluationContext {
  projectPath: string
  toolName: string
  input?: Record<string, unknown> | undefined
  engine?: AgentEngine | undefined
}

const TOOL_ALIASES: Record<string, string> = {
  bash: 'bash',
  shell: 'bash',
  execute: 'bash',
  command: 'bash',
  run_command: 'bash',
  terminal: 'bash',
  read: 'read',
  read_file: 'read',
  view_file: 'read',
  edit: 'edit',
  write: 'edit',
  edit_file: 'edit',
  write_file: 'edit',
  replace_file_content: 'edit',
  apply_patch: 'edit',
  delete: 'delete',
  remove_file: 'delete'
}

export function canonicalToolName(toolName: string): string {
  const lower = toolName.trim().toLowerCase()
  return TOOL_ALIASES[lower] ?? lower
}

export function extractPolicyTarget(toolName: string, input: Record<string, unknown> | undefined): string {
  if (!input) return ''
  const canonical = canonicalToolName(toolName)
  if (canonical === 'bash') {
    for (const key of ['command', 'cmd', 'script']) {
      if (typeof input[key] === 'string' && input[key].trim()) return input[key].trim()
    }
  }
  for (const key of ['file_path', 'path', 'filePath', 'target_file', 'filename', 'url']) {
    if (typeof input[key] === 'string' && input[key].trim()) return input[key].trim()
  }
  return ''
}

function globToRegex(glob: string): RegExp {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '::DOUBLE::').replace(/\*/g, '[^/]*').replace(/::DOUBLE::/g, '.*').replace(/\?/g, '.')
  return new RegExp(`^${escaped}$`, 'i')
}

export function parsePolicyRule(rawRule: string): { tool: string; argGlob?: string | undefined } {
  const trimmed = rawRule.trim()
  const m = /^([A-Za-z0-9_:*.-]+)\((.+)\)$/.exec(trimmed)
  if (!m) return { tool: trimmed }
  return { tool: m[1]!, argGlob: m[2]!.trim() }
}

export function matchesPolicy(policy: PermissionPolicy, ctx: PolicyEvaluationContext): boolean {
  if (policy.projectPath !== '*' && policy.projectPath !== ctx.projectPath) return false
  if (policy.engine && policy.engine !== 'all' && ctx.engine && policy.engine !== ctx.engine) return false

  const parsed = parsePolicyRule(policy.toolName)
  const ruleTool = parsed.tool
  const toolMatches =
    ruleTool === '*' ||
    ruleTool.toLowerCase() === ctx.toolName.toLowerCase() ||
    canonicalToolName(ruleTool) === canonicalToolName(ctx.toolName)
  if (!toolMatches) return false

  if (!parsed.argGlob) return true
  const target = extractPolicyTarget(ctx.toolName, ctx.input)
  if (!target) return false
  // For shell commands, '*' should match across slashes too (e.g., `npm test*` or `rm -rf *`).
  const isCommand = canonicalToolName(ctx.toolName) === 'bash'
  const re = isCommand
    ? new RegExp(`^${parsed.argGlob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i')
    : globToRegex(parsed.argGlob)
  return re.test(target)
}

/**
 * Evaluates policies with precedence:
 * 1. Explicit deny beats allow.
 * 2. Project-specific rule beats global ('*') rule.
 * 3. Argument-scoped rule (e.g. Bash(npm test*)) beats bare tool rule (Bash) and wildcard (*).
 */
export function evaluateUnifiedPolicies(
  policies: readonly PermissionPolicy[],
  ctx: PolicyEvaluationContext
): PermissionPolicy | undefined {
  const matched = policies.filter((p) => matchesPolicy(p, ctx))
  if (!matched.length) return undefined

  const score = (p: PermissionPolicy): number => {
    const parsed = parsePolicyRule(p.toolName)
    let s = 0
    if (p.decision === 'deny') s += 1000
    if (p.projectPath !== '*') s += 100
    if (p.engine && p.engine !== 'all') s += 50
    if (parsed.argGlob) s += 20
    if (parsed.tool !== '*') s += 10
    return s
  }

  return matched.sort((a, b) => score(b) - score(a))[0]
}
