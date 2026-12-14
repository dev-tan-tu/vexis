// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  ActionInboxSnapshot,
  EnginePackInput,
  EnginePackView,
  PipelinePreset,
  PipelineRunRequest,
  PipelineRunView,
  ProcessTelemetrySnapshot,
  SandboxAvailability,
  VerificationSummary
} from '@shared/protocol'
import type { EventHandlers, Slice } from './kit'
import { bestEffort } from '../best-effort'

const api = window.api

export interface OrchestrationSlice {
  actionInbox: ActionInboxSnapshot | null
  verifications: Record<string, VerificationSummary>
  enginePacks: EnginePackView[]
  enginePackTemplates: EnginePackView[]
  enginePacksDir: string
  pipelinePresets: PipelinePreset[]
  pipelineRuns: PipelineRunView[]
  processTelemetry: ProcessTelemetrySnapshot | null
  sandboxAvailability: SandboxAvailability | null
  hibernatedSessions: Record<string, number>
  sessionLastVisited: Record<string, number>

  openInbox(): void
  openRemote(): void
  loadActionInbox(): Promise<void>
  runVerificationGate(sessionId: string): Promise<void>
  loadEnginePacks(): Promise<void>
  saveEnginePack(pack: EnginePackInput): Promise<void>
  deleteEnginePack(packId: string): Promise<void>
  loadPipelines(): Promise<void>
  startPipeline(req: PipelineRunRequest): Promise<PipelineRunView | null>
  cancelPipeline(runId: string): Promise<void>
  loadProcessTelemetry(): Promise<void>
  killSessionProcessTree(sessionId: string): Promise<void>
  loadSandboxAvailability(): Promise<void>
  touchSessionVisit(sessionId: string): void
  hibernateIdleSessions(thresholdMin?: number): number
  wakeSession(sessionId: string): void
}

export const createOrchestrationSlice: Slice<OrchestrationSlice> = (set, get) => ({
  actionInbox: null,
  verifications: {},
  enginePacks: [],
  enginePackTemplates: [],
  enginePacksDir: '',
  pipelinePresets: [],
  pipelineRuns: [],
  processTelemetry: null,
  sandboxAvailability: null,
  hibernatedSessions: {},
  sessionLastVisited: {},

  openInbox: () => {
    set({ view: 'inbox' })
    void get().loadActionInbox()
    void get().loadPipelines()
    void get().loadProcessTelemetry()
  },
  openRemote: () => {
    set({ view: 'remote' })
  },

  loadActionInbox: async () => {
    try {
      const actionInbox = await api.getActionInbox()
      set({ actionInbox })
    } catch {
      /* ignore */
    }
  },

  runVerificationGate: async (sessionId) => {
    try {
      const summary = await api.runVerificationGate(sessionId)
      set((s) => ({ verifications: { ...s.verifications, [sessionId]: summary } }))
    } catch {
      /* ignore */
    }
  },

  loadEnginePacks: async () => {
    try {
      const res = await api.listEnginePacks()
      set({ enginePacks: res.packs, enginePackTemplates: res.templates, enginePacksDir: res.dir })
    } catch {
      /* ignore */
    }
  },

  saveEnginePack: async (pack) => {
    await api.saveEnginePack(pack)
    await get().loadEnginePacks()
  },

  deleteEnginePack: async (packId) => {
    await api.deleteEnginePack(packId)
    await get().loadEnginePacks()
  },

  loadPipelines: async () => {
    try {
      const [pipelinePresets, pipelineRuns] = await Promise.all([api.listPipelinePresets(), api.listPipelineRuns()])
      set({ pipelinePresets, pipelineRuns })
    } catch {
      /* ignore */
    }
  },

  startPipeline: async (req) => {
    try {
      const run = await api.startPipeline(req)
      set((s) => ({ pipelineRuns: [run, ...s.pipelineRuns.filter((r) => r.id !== run.id)] }))
      return run
    } catch {
      return null
    }
  },

  cancelPipeline: async (runId) => {
    bestEffort(api.cancelPipeline(runId), 'cancelPipeline')
  },

  loadProcessTelemetry: async () => {
    try {
      const processTelemetry = await api.getProcessTelemetry()
      set({ processTelemetry })
    } catch {
      /* ignore */
    }
  },

  killSessionProcessTree: async (sessionId) => {
    bestEffort(api.killSessionProcessTree(sessionId), 'killSessionProcessTree')
    setTimeout(() => void get().loadProcessTelemetry(), 300)
  },

  loadSandboxAvailability: async () => {
    try {
      const sandboxAvailability = await api.getSandboxAvailability()
      set({ sandboxAvailability })
    } catch {
      /* ignore */
    }
  },

  touchSessionVisit: (sessionId) => {
    set((s) => {
      const nextHib = { ...s.hibernatedSessions }
      delete nextHib[sessionId]
      return {
        hibernatedSessions: nextHib,
        sessionLastVisited: { ...s.sessionLastVisited, [sessionId]: Date.now() }
      }
    })
  },

  hibernateIdleSessions: (thresholdMin) => {
    const s = get()
    const mins = thresholdMin ?? s.sessionHibernateAfterMin ?? 15
    if (mins <= 0) return 0
    const cutoff = Date.now() - mins * 60_000
    const nextHib = { ...s.hibernatedSessions }
    const nextThreads = { ...s.threads }
    const nextHistory = { ...s.historyState }
    let count = 0
    for (const sid of Object.keys(s.threads)) {
      if (sid === s.activeId) continue
      const sess = s.sessions.find((x) => x.id === sid)
      if (!sess || sess.status === 'running' || sess.status === 'awaiting-permission' || sess.status === 'awaiting-input') continue
      const last = s.sessionLastVisited[sid] ?? sess.lastActiveAt ?? 0
      if (last < cutoff) {
        delete nextThreads[sid]
        delete nextHistory[sid]
        nextHib[sid] = Date.now()
        count++
      }
    }
    if (count > 0) set({ threads: nextThreads, historyState: nextHistory, hibernatedSessions: nextHib })
    return count
  },

  wakeSession: (sessionId) => {
    set((s) => {
      if (!(sessionId in s.hibernatedSessions)) return s
      const nextHib = { ...s.hibernatedSessions }
      delete nextHib[sessionId]
      return { hibernatedSessions: nextHib, sessionLastVisited: { ...s.sessionLastVisited, [sessionId]: Date.now() } }
    })
  }
})

export const orchestrationEvents: EventHandlers<
  'inbox.updated' | 'verification.updated' | 'pipeline.updated' | 'enginePacks.changed'
> = {
  'inbox.updated': (set, _get, e) => {
    set({ actionInbox: e.snapshot })
  },
  'verification.updated': (set, get, e) => {
    set({ verifications: { ...get().verifications, [e.summary.sessionId]: e.summary } })
  },
  'pipeline.updated': (set, get, e) => {
    set({ pipelineRuns: [e.run, ...get().pipelineRuns.filter((r) => r.id !== e.run.id)] })
  },
  'enginePacks.changed': (set, _get, e) => {
    set({ enginePacks: e.packs })
  }
}
