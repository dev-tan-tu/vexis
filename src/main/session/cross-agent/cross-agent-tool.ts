// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z } from 'zod'
import type { AgentEngine } from '@shared/protocol'
import { enginesWith } from '@shared/engines'
import type { AppToolDef, AppToolServer } from '../../ports'
import { MESSAGE_BUS_SERVER } from '../../app-mcp-names'
import type { CrossAgents } from './cross-agents'

export const CROSS_AGENT_TOOL = 'run_cross_engine_agent'

const SHAPE = {
  engine: z.enum(enginesWith((c) => c.subAgents) as [AgentEngine, ...AgentEngine[]]).describe("Another engine than this session's."),
  description: z.string().describe("A short name for the task (3-6 words) in the user's language, shown in the Background tasks list."),
  prompt: z
    .string()
    .describe(
      "The whole task: it starts with none of this conversation. Name the files or area and what to report back, with the file paths and lines you'll need to check it. It reads and searches this folder but can't change files or ask anyone anything."
    ),
  model: z.string().optional().describe("A model id for that engine, only when the user named one. Leave it out for that engine's default."),
  effort: z.enum(['low', 'medium', 'high', 'extra']).optional().describe('Reasoning effort, only when the user named one.'),
  mode: z.enum(['read-only', 'worktree-write']).optional().describe('Defaults to read-only. Use worktree-write only when this session owns an isolated git worktree and the worker should edit files inside it.'),
  allowedCommands: z.array(z.string()).optional().describe('Optional allowlisted command prefixes (e.g. ["npm test", "npm run typecheck"]) for worktree-write workers.')
}

export const CROSS_AGENT_TOOLS: readonly AppToolDef[] = [
  {
    name: CROSS_AGENT_TOOL,
    description:
      'Run a sub-agent on another engine in the background, when the user has asked for that engine\'s help. It starts fresh with your prompt, works read-only in this folder, and shows in the user\'s Background tasks list. Its result comes to you as a task notification when it ends, so carry on and don\'t wait for it or poll. This call\'s reply says whether it started, and if not, why.',
    shape: SHAPE,
    annotations: { title: 'Run sub-agent on another engine', openWorldHint: false }
  }
]

export function crossAgentToolServer(agents: Pick<CrossAgents, 'start'>): AppToolServer {
  return {
    name: MESSAGE_BUS_SERVER,
    tools: CROSS_AGENT_TOOLS,
    call: async (origin, tool, args) => {
      const a = z.object(SHAPE).safeParse(args)
      if (tool !== CROSS_AGENT_TOOL || !a.success) return `Error: invalid arguments for ${tool}.`
      const { engine, description, prompt, model, effort, mode, allowedCommands } = a.data
      return agents.start(origin, { engine, description, prompt, model, effort, mode, allowedCommands })
    }
  }
}
