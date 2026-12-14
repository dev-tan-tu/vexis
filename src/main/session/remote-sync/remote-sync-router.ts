// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RemoteSyncStatus } from '@shared/protocol'
import { capsOf, sessionEngine } from '@shared/engines'
import type { Ports, RemoteOpenFacts } from '../../ports'
import type { TurnConfigResolver } from '../turn/turn-config'
import type { RemoteSyncCoordinator } from './remote-sync-coordinator'

type RouterPorts = Pick<Ports, 'sessionStore' | 'codexEngine' | 'antigravityEngine' | 'museEngine' | 'externalEngines' | 'usage'>
type Route = 'claude' | 'codex' | 'session' | 'none'

const UNSUPPORTED: RemoteSyncStatus = { state: 'error', reason: 'engine-unsupported' }

export function remoteOpenFacts(store: Pick<Ports['sessionStore'], 'getSession'>, config: Pick<TurnConfigResolver, 'resolveTurnConfig'>, sessionId: string): RemoteOpenFacts | undefined {
  const session = store.getSession(sessionId)
  if (session?.agentSessionId === undefined) return undefined
  return { ...config.resolveTurnConfig(session, {}), sessionId, resume: session.agentSessionId }
}

export class RemoteSyncRouter {
  public constructor(
    private readonly claude: Pick<RemoteSyncCoordinator, 'start' | 'stop' | 'status'>,
    private readonly ports: RouterPorts,
    private readonly facts: (sessionId: string) => RemoteOpenFacts | undefined = () => undefined
  ) {}

  public async start(sessionId: string): Promise<RemoteSyncStatus> {
    const codex = this.ports.codexEngine
    switch (this.route(sessionId)) {
      case 'claude':
        return this.claude.start(sessionId)
      case 'codex': {
        const before = codex!.remote.status().state
        const status = await codex!.remote.setWanted(true)
        if (before === 'off' || before === 'error') this.ports.usage?.count('remote.started')
        return status
      }
      case 'session':
        return this.startSession(sessionId)
      case 'none':
        return UNSUPPORTED
    }
  }

  public stop(sessionId: string): Promise<RemoteSyncStatus> {
    switch (this.route(sessionId)) {
      case 'claude':
        return this.claude.stop(sessionId)
      case 'codex':
        return this.ports.codexEngine!.remote.setWanted(false)
      case 'session':
        return this.sessionRemote().stop(sessionId)
      case 'none':
        return Promise.resolve(UNSUPPORTED)
    }
  }

  public status(sessionId: string): RemoteSyncStatus {
    switch (this.route(sessionId)) {
      case 'claude':
        return this.claude.status(sessionId)
      case 'codex':
        return this.ports.codexEngine!.remote.status()
      case 'session':
        return this.sessionRemote().status(sessionId)
      case 'none':
        return UNSUPPORTED
    }
  }

  private route(sessionId: string): Route {
    const session = this.ports.sessionStore.getSession(sessionId)
    const remote = session ? capsOf(sessionEngine(session)).remote : 'claude-bridge'
    if (remote === 'claude-bridge') return 'claude'
    if (remote === 'session-command') return this.ports.antigravityEngine?.sessionRemote ? 'session' : 'none'
    return remote === 'codex-env' && this.ports.codexEngine ? 'codex' : 'none'
  }

  private sessionRemote(): NonNullable<NonNullable<RouterPorts['antigravityEngine']>['sessionRemote']> {
    return this.ports.antigravityEngine!.sessionRemote!
  }

  private async startSession(sessionId: string): Promise<RemoteSyncStatus> {
    const facts = this.facts(sessionId)
    if (!facts) return UNSUPPORTED
    const remote = this.sessionRemote()
    const before = remote.status(sessionId).state
    const status = await remote.start(facts)
    if ((before === 'off' || before === 'error') && status.state === 'connected') this.ports.usage?.count('remote.started')
    return status
  }
}
