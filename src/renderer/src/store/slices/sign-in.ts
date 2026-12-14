// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { EngineState, UsageDimValue } from '@shared/protocol'
import { EXTERNAL_ENGINES } from '@shared/engines'
import type { Slice, StoreGet, StoreSet } from './kit'
import { trace } from '../../components/lib/trace'
import { usage } from '../../usage'
import { signInNeed } from '../sign-in-state'

const api = window.api
const log = trace('store')

export type SignInTarget =
  | { engine: 'claude'; signOut?: true | undefined }
  | { engine: 'codex'; tab?: 'chatgpt' | 'apiKey' | undefined; signOut?: true | undefined }
  | { engine: 'antigravity'; verify?: true | undefined; signOut?: true | undefined }
  | { engine: 'muse'; verify?: true | undefined; signOut?: true | undefined }

export interface SignInSlice {
  claudeSignedIn: boolean | null
  claudeCodeInstalled: boolean
  codexFreshLogin: boolean
  codexKeyRejected: boolean
  signIn: SignInTarget | null
  checkClaudeSignIn(recheck?: 'read'): Promise<boolean | null>
  markClaudeSignedIn(): void
  markCodexSignedIn(): void
  signOut(engine: 'claude' | 'codex'): Promise<boolean>
  openSignIn(entry: UsageDimValue<'entry'>, target?: SignInTarget): void
  closeSignIn(): void
}

const signedIn = (set: StoreSet, get: StoreGet, email?: string, fresh = false): void => {
  const { claudeSignedIn: was, authError } = get()
  const shown = get().account.claude?.email
  set((s) => ({ claudeSignedIn: true, authError: null, signIn: s.signIn?.engine === 'claude' ? null : s.signIn }))
  if (!fresh && was !== false && !authError && !(email && shown && email !== shown)) return
  void get().refreshAccount()
  api
    .getSupportedModels()
    .then((models) => {
      if (models.length > 0) get().setSupportedModels(models)
      return get().refreshAccount()
    })
    .catch((err: unknown) => log.warn('getSupportedModels-failed', { err: String(err) }))
}

let inFlight: Promise<boolean | null> | null = null

export const createSignInSlice: Slice<SignInSlice> = (set, get) => ({
  claudeSignedIn: null,
  claudeCodeInstalled: false,
  codexFreshLogin: false,
  codexKeyRejected: false,
  signIn: null,

  checkClaudeSignIn: (recheck) => {
    inFlight ??= Promise.resolve()
      .then(() => api.getClaudeSignIn(recheck))
      .then((r) => {
        if (!r) return null
        set({ claudeCodeInstalled: r.claudeCode })
        if (r.signedIn) signedIn(set, get, r.email)
        else set({ claudeSignedIn: false })
        return r.signedIn
      })
      .catch((err: unknown) => {
        log.warn('getClaudeSignIn-failed', { err: String(err) })
        return null
      })
      .finally(() => (inFlight = null))
    return inFlight
  },

  markClaudeSignedIn: () => signedIn(set, get, undefined, true),
  markCodexSignedIn: () => {
    set({ codexFreshLogin: true, codexKeyRejected: false, signIn: null })
    void get().loadEngineAuth('read')
  },
  signOut: async (engine) => {
    const out = await (engine === 'claude' ? api.signOutClaude() : api.signOutCodex()).catch((err: unknown) => {
      log.warn('signOut-failed', { engine, err: String(err) })
      return false
    })
    if (engine === 'claude' && out) set({ claudeSignedIn: false })
    if (engine === 'codex') await get().loadEngineAuth('read', 'codex')
    return out
  },
  openSignIn: (entry, target = { engine: 'claude' }) => {
    if (!('signOut' in target)) usage.count('signIn.opened', { engine: target.engine, need: signInNeed(get(), target.engine), entry })
    if (target.engine === 'muse') {
      get().openSettings('muse')
      return
    }
    set({ signIn: target })
  },
  closeSignIn: () => {
    set({ signIn: null })
    void get().checkClaudeSignIn()
    void get().loadEngineAuth('read')
  }
})

const REREAD: ReadonlySet<EngineState | undefined> = new Set(['signed-out', 'rejected', 'unknown'])

let unwatch: (() => void) | null = null

export function watchSignIn(get: StoreGet): void {
  unwatch?.()
  void get().checkClaudeSignIn('read')
  void get().loadEngineAuth('read')
  const onFocus = (): void => {
    if (get().signIn?.engine === 'claude') void get().checkClaudeSignIn()
    if (EXTERNAL_ENGINES.some((e) => REREAD.has(get().engineAuth[e]?.state))) void get().loadEngineAuth('read')
    else if (get().engineAuth.codex?.state === 'ready') void get().loadEngineAuth('read', 'codex')
  }
  window.addEventListener('focus', onFocus)
  unwatch = () => window.removeEventListener('focus', onFocus)
}
