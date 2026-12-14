// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import { useT } from '../../i18n'
import { useStore } from '../../store'
import { CloseButton, SheetFrame } from './SheetFrame'
import { textRecord } from '../../i18n/lazy'
import { Button } from '../controls'

type SignOutEngine = 'claude' | 'codex'

const NAME: Record<SignOutEngine, string> = { claude: 'Claude', codex: 'Codex' }

const SHARED: Record<SignOutEngine, string> = textRecord({
  claude: 'settings.signOut.shared.claude',
  codex: 'settings.signOut.shared.codex'
})

export function SignOutSheet() {
  const target = useStore((s) => s.signIn)
  if (!target || target.engine === 'antigravity' || target.engine === 'muse' || !target.signOut) return null
  return <SignOut engine={target.engine} />
}

function SignOut({ engine }: { engine: SignOutEngine }) {
  const close = useStore((s) => s.closeSignIn)
  const signOut = useStore((s) => s.signOut)
  const [step, setStep] = useState<'before' | 'working' | 'still'>('before')
  const working = step === 'working'
  const t = useT()
  const go = (): void => {
    setStep('working')
    void signOut(engine).then((out) => (out ? close() : setStep('still')))
  }
  return (
    <SheetFrame title={t('settings.signOut.title', { engine: NAME[engine] })} onClose={working ? () => {} : close}>
      <div className="si-body">
        <p>{SHARED[engine]}</p>
        {working && (
          <p className="si-wait" role="status">
            <span className="si-spin" aria-hidden="true" />
            {t('settings.signOut.working')}
          </p>
        )}
        {step === 'still' && <p className="si-fail">{t('settings.signOut.still')}</p>}
      </div>
      <div className="sheet-actions">
        <Button variant="primary" disabled={working} onClick={go}>
          {step === 'still' ? t('settings.tryAgain') : t('settings.signOut.button')}
        </Button>
        <CloseButton label={t('common.cancel')} onClick={close} />
      </div>
    </SheetFrame>
  )
}
