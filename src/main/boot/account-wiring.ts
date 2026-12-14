// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent, EngineAuth } from '@shared/protocol'
import { externalEngines, limitFeed, type AccountIdentity, type EngineAccount, type ExternalEnginePort, type Ports } from '../ports'
import { AccountWatcher } from '../session/plan/account-watcher'
import type { NearLimitMonitor } from '../session/plan/near-limit-monitor'

type EngineHandles = Pick<Ports, 'codexEngine' | 'antigravityEngine' | 'museEngine' | 'externalEngines'>

const SIGNED_IN: ReadonlySet<EngineAuth['state']> = new Set(['ready', 'rejected'])

export function identityOf(auth: EngineAuth): AccountIdentity | undefined {
  if (auth.state === 'signed-out') return { signedIn: false }
  if (!SIGNED_IN.has(auth.state) || auth.account === undefined) return undefined
  const who = auth.email ?? (auth.account === 'google' ? undefined : auth.plan)
  return { signedIn: true, id: `${auth.account}:${who ?? ''}` }
}

const externalAccount = (ports: EngineHandles, e: ExternalEnginePort): EngineAccount => ({
  engine: e.engine,
  onIdentity: (listener) => e.onAuthChanged((auth) => listener(identityOf(auth))),
  forget: () => limitFeed(ports, e.engine)?.forget()
})

export function claudeEngineAccount(
  signIn: { onIdentity(listener: (signedIn: boolean, email?: string) => void): () => void },
  saved: () => { email?: string } | undefined,
  forget: () => void
): EngineAccount {
  const identity = (signedIn: boolean, email?: string): AccountIdentity => (signedIn ? { signedIn, id: email } : { signedIn })
  return {
    engine: 'claude',
    saved: () => {
      const s = saved()
      return s && identity(true, s.email)
    },
    onIdentity: (listener) => signIn.onIdentity((signedIn, email) => listener(identity(signedIn, email))),
    forget
  }
}

export function wireAccounts(ports: EngineHandles, claude: EngineAccount, warnings: Pick<NearLimitMonitor, 'onReadings'>, emit: (e: AgentEvent) => void): void {
  const watcher = new AccountWatcher(warnings, emit)
  watcher.watch(claude)
  for (const e of externalEngines(ports)) watcher.watch(externalAccount(ports, e))
}
