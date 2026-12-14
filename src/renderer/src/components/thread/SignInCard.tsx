// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import { AGY_SIGN_IN_TITLE, AGY_VERIFY_TITLE, CLAUDE_SIGNED_OUT_TITLE, CODEX_SIGN_IN_TITLE, MUSE_SIGN_IN_TITLE, NO_CREDITS_TITLE, PAST_DUE_TITLE, subscriptionPastDue } from '@shared/sign-in-title'
import { useStore, type ThreadItem } from '../../store'
import { userPrompt } from '../../store/composer-return'
import { claudeSignedOut, liveSignInCard, type SignInCardKind } from '../../store/sign-in-state'
import type { SignInTarget } from '../../store/slices/sign-in'
import type { State } from '../../store/types'
import { CODEX_NOTE } from '../engines/engine-copy'
import { ChevronRight } from '../icons'
import { DcHead, DcRecord, DecisionCard, type DcKind } from './gates/DecisionCard'
import { useThreadSession } from './thread-engine'
import type { MessageKey } from '@shared/i18n'
import { useT } from '../../i18n'
import { Button } from '../controls'

interface SignInAction {
  label?: MessageKey
  tip: MessageKey
  open: (s: State) => void
}

const signIn = (target: SignInTarget) => (s: State): void => s.openSignIn('thread', target)

const ACTION: Record<SignInCardKind, SignInAction> = {
  'claude': { label: 'thread.report.signIn', tip: 'thread.signIn.claudeTip', open: signIn({ engine: 'claude' }) },
  'signed-out': { label: 'thread.report.signIn', tip: 'thread.signIn.codexTip', open: signIn({ engine: 'codex' }) },
  'expired': { label: 'thread.report.signIn', tip: 'thread.signIn.codexTip', open: signIn({ engine: 'codex' }) },
  'key': { tip: 'thread.signIn.keyTip', open: signIn({ engine: 'codex', tab: 'apiKey' }) },
  'agy-google': { label: 'thread.report.signIn', tip: 'thread.signIn.agyTip', open: signIn({ engine: 'antigravity' }) },
  'agy-verify': { label: 'thread.signIn.verify', tip: 'thread.signIn.verifyTip', open: signIn({ engine: 'antigravity', verify: true }) },
  'muse-meta': { label: 'thread.report.signIn', tip: 'thread.signIn.museTip', open: (s) => s.openSettings('muse') }
}

function titleOf(kind: SignInCardKind): string {
  if (kind === 'claude') return CLAUDE_SIGNED_OUT_TITLE
  if (kind === 'agy-verify') return AGY_VERIFY_TITLE
  if (kind === 'muse-meta') return MUSE_SIGN_IN_TITLE
  return kind === 'agy-google' ? AGY_SIGN_IN_TITLE : CODEX_SIGN_IN_TITLE[kind]
}

function stillOut(kind: SignInCardKind, s: State): boolean {
  if (kind === 'claude') return claudeSignedOut(s)
  if (kind === 'agy-google') return s.engineAuth.antigravity?.state !== 'ready'
  if (kind === 'agy-verify') return true
  if (kind === 'muse-meta') return s.engineAuth.muse?.state !== 'ready'
  return !s.codexFreshLogin && !(kind === 'signed-out' && s.engineAuth.codex?.state === 'ready')
}

export function SignInCard({ id, kind, message }: { id: string; kind: SignInCardKind; message: string }) {
  const t = useT()
  const sessionId = useThreadSession()
  const live = useStore((s) => liveSignInCard(s.threads[sessionId]) === id)
  const signedOut = useStore((s) => stillOut(kind, s))
  const retry = useRetry(sessionId)
  const title = titleOf(kind)
  if (!live) return <DcRecord kind="lock">{title}</DcRecord>
  const act = ACTION[kind]
  return (
    <DecisionCard className="signin-card">
      <EngineSaid message={message}>{title}</EngineSaid>
      <div className="dc-acts">
        {signedOut && (
          <Button variant="primary" data-tip={t(act.tip)} onClick={() => act.open(useStore.getState())}>
            {act.label ? t(act.label) : CODEX_NOTE.useAnotherKey}
          </Button>
        )}
        {retry && (
          <Button variant={signedOut ? 'secondary' : 'primary'} tip={t('thread.fail.sendAgain')} onClick={retry}>
            {t('common.retry')}
          </Button>
        )}
      </div>
    </DecisionCard>
  )
}

export function EngineSaid({ message, kind = 'lock', children }: { message: string; kind?: DcKind; children: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const chev = (
    <button type="button" className="si-more" aria-expanded={open} data-tip={t('thread.signIn.engineSaid')} onClick={() => setOpen((o) => !o)}>
      <ChevronRight className={`ctx-chev${open ? ' open' : ''}`} />
    </button>
  )
  return (
    <>
      <DcHead kind={kind} after={chev}>
        {children}
      </DcHead>
      {open && <div className="ctx-body">{message}</div>}
    </>
  )
}

type UserItem = Extract<ThreadItem, { role: 'user' }>

function lastPrompt(thread: readonly ThreadItem[] | undefined): UserItem | undefined {
  return [...(thread ?? [])].reverse().find((it): it is UserItem => it.role === 'user')
}

export function useRetry(sessionId: string): (() => void) | undefined {
  const send = useStore((s) => s.sendComposed)
  const prompt = useStore((s) => lastPrompt(s.threads[sessionId]))
  return prompt && (() => void send({ sessionId, ...userPrompt(prompt), terminalOutput: prompt.terminalOutput }))
}

interface BillingCopy {
  title: string
  pay: { label: MessageKey; tip: MessageKey; url: string }
  other: { label: MessageKey; tip: MessageKey }
}

const NO_CREDITS: BillingCopy = {
  title: NO_CREDITS_TITLE,
  pay: { label: 'thread.billing.addCredits', tip: 'thread.billing.addCreditsTip', url: 'https://platform.claude.com/settings/billing' },
  other: { label: 'thread.billing.usePlan', tip: 'thread.billing.usePlanTip' }
}

const PAST_DUE: BillingCopy = {
  title: PAST_DUE_TITLE,
  pay: { label: 'thread.billing.pay', tip: 'thread.billing.payTip', url: 'https://claude.ai/settings/billing' },
  other: { label: 'thread.billing.useApi', tip: 'thread.billing.useApiTip' }
}

export function BillingCard({ id, message }: { id: string; message: string }) {
  const t = useT()
  const sessionId = useThreadSession()
  const live = useStore((s) => liveSignInCard(s.threads[sessionId], undefined, 'billing') === id)
  const openSignIn = useStore((s) => s.openSignIn)
  const retry = useRetry(sessionId)
  const copy = subscriptionPastDue(message) ? PAST_DUE : NO_CREDITS
  if (!live) return <DcRecord kind="lock">{copy.title}</DcRecord>
  return (
    <DecisionCard className="signin-card">
      <EngineSaid message={message}>{copy.title}</EngineSaid>
      <div className="dc-acts">
        <Button variant="primary" data-tip={t(copy.pay.tip)} onClick={() => window.open(copy.pay.url, '_blank')}>
          {t(copy.pay.label)}
        </Button>
        <Button data-tip={t(copy.other.tip)} onClick={() => openSignIn('thread', { engine: 'claude' })}>
          {t(copy.other.label)}
        </Button>
        {retry && (
          <Button data-tip={t('thread.fail.sendAgain')} onClick={retry}>
            {t('common.retry')}
          </Button>
        )}
      </div>
    </DecisionCard>
  )
}
