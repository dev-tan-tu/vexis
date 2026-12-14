// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Send, Stop } from '../icons'
import { ComposerSnow } from './ComposerSnow'
import { MenuPopover, menuLen } from './MenuPopover'
import { BurnForecast } from './BurnForecast'
import { ControlPills } from './ControlPills'
import { TrustPill } from './TrustPill'
import { QuotaPill } from './QuotaPill'
import { AddMenu } from './AddMenu'
import { RichInput } from './RichInput'
import { PageNotesChip } from './PageNotesChip'
import { usePageNotes } from './usePageNotes'
import { RefPeek } from './RefPeek'
import { RefTip, useRefTip } from './RefTip'
import { TermPeek } from './TermPeek'
import { FileChip } from '../lib/FileChip'
import { useStore } from '../../store'
import { StartFixSeat, startFixKind } from '../newsession/StartFix'
import { type ComposerVM } from './useComposer'
import { chordLabel, keyTip } from '../lib/chords'
import { openFileFromEvent } from '../lib/openFile'
import { useT } from '../../i18n'
import { TEST_IDS } from '../../testids'


function Peeks({ refPeek, termPeek }: Pick<ComposerVM, 'refPeek' | 'termPeek'>) {
  if (termPeek.tag) return <TermPeek tag={termPeek.tag} onClose={termPeek.close} />
  if (!refPeek.block) return null
  return (
    <RefPeek
      block={refPeek.block}
      editable
      onChange={refPeek.edit}
      onUnfold={refPeek.unfold}
      onClose={refPeek.close}
    />
  )
}

function TurnGlyph({ running }: { running: boolean }) {
  const armed = useStore((s) => !!s.activeId && s.escStopFor === s.activeId)
  if (!running) return <Send />
  return armed ? <span className="esc">Esc</span> : <Stop />
}

interface SendSeatProps {
  newSession: boolean
  running: boolean
  empty: boolean
  onSend: () => void
  onStop: () => void
}

function SendSeat({ newSession, running, empty, onSend, onStop }: SendSeatProps) {
  const t = useT()
  const fix = useStore((s) => (newSession ? startFixKind(s) : null))
  if (fix) return <StartFixSeat kind={fix} />
  const label = t(running ? 'common.stop' : newSession ? 'composer.send.startSession' : 'common.send')
  return (
    <>
      {newSession && <span className="start-hint">{t('composer.send.startHint', { chord: chordLabel('send') })}</span>}
      <button
        className={`action-btn${running ? ' stopping' : ''}`}
        data-testid={TEST_IDS.composerAction}
        data-tip-delay="2000"
        data-tip={label}
        {...keyTip(running ? 'stop' : 'send')}
        aria-label={t(running ? 'composer.send.stopAgent' : newSession ? 'composer.send.startTheSession' : 'common.send')}
        onClick={running ? onStop : onSend}
        disabled={!running && empty}
      >
        <TurnGlyph running={running} />
      </button>
    </>
  )
}

export function ComposerView({ cx }: { cx: ComposerVM }): React.JSX.Element {
  const t = useT()
  const {
    rich,
    cbarRef,
    fileInput,
    text,
    newSession,
    newProjectId,
    localRunning,
    placeholder,
    pillMenu,
    setPillMenu,
    picker,
    attach,
    refPeek,
    termPeek,
    handleInput,
    onKey,
    onPaste,
    onBlur,
    onCompositionStart,
    onCompositionEnd,
    onSend,
    onStop,
    onUndo
  } = cx
  const marks = usePageNotes(newSession)
  const activeId = useStore((s) => s.activeId)
  const nothingToSend =
    !text.trim() &&
    attach.images.length === 0 &&
    attach.files.length === 0 &&
    marks === 0
  const refTip = useRefTip(refPeek.find, !!refPeek.block)
  const listed = menuLen(picker.menu) > 0
  return (
    <div className={`composer-wrap${newSession ? ' in-landing' : ''}`} data-region="composer" tabIndex={-1}>
      <div className="composer">
        <BurnForecast />
        <div className="cbox-wrap">
          {picker.menu && (
            <MenuPopover
              menu={picker.menu}
              hi={picker.hi}
              onPick={picker.selectItem}
              setHi={picker.setHi}
              refreshing={picker.refreshing}
            />
          )}
          <Peeks refPeek={refPeek} termPeek={termPeek} />
          {refTip.tip && <RefTip tip={refTip.tip} />}
          <div
            className="cbox"
            data-testid={TEST_IDS.composerBox}
            onDrop={attach.dropFiles}
            onDragOver={(e) => e.preventDefault()}
            onMouseOver={refTip.onMouseOver}
            onMouseOut={refTip.onMouseOut}
          >
            <ComposerSnow text={text} />
            {attach.error && <div className="img-error">{attach.error}</div>}
            {attach.images.length > 0 && (
              <div className="attachments">
                {attach.images.map((a) => (
                  <div
                    className="thumb"
                    key={a.id}
                    style={{ backgroundImage: `url(${a.url})` }}
                    onClick={() => refPeek.open(a.id)}
                  >
                    <span className="nm">{a.name}</span>
                    <button
                      type="button"
                      className="rm"
                      data-tip={t('common.remove')}
                      aria-label={t('composer.removeNamed', { name: a.name })}
                      onClick={(e) => {
                        e.stopPropagation()
                        attach.removeImage(a.id)
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            {attach.files.length > 0 && (
              <div className="attachments file-chips">
                {attach.files.map((f) => (
                  <FileChip
                    key={f.id}
                    name={f.name}
                    size={f.size}
                    onRemove={() => attach.removeFile(f.id)}
                    onOpen={f.path ? (e) => openFileFromEvent(e, f.path!) : undefined}
                  />
                ))}
              </div>
            )}
            {marks > 0 && activeId && <PageNotesChip sessionId={activeId} />}
            <RichInput
              ref={rich}
              placeholder={placeholder}
              ariaExpanded={!!picker.menu}
              ariaControls={listed ? 'composer-menu' : undefined}
              ariaActiveDescendant={listed ? `mention-opt-${picker.hi}` : undefined}
              onInput={handleInput}
              onKeyDown={onKey}
              onPaste={onPaste}
              onRefClick={refPeek.open}
              onTermClick={termPeek.open}
              onBlur={onBlur}
              onCompositionStart={onCompositionStart}
              onCompositionEnd={onCompositionEnd}
              onUndo={onUndo}
            />
            {text.length > 0 && (
              <span
                className={`char-count${text.length > 8000 ? ' over' : text.length > 5000 ? ' near' : ''}`}
              >
                {text.length}
              </span>
            )}
            {}
            <div
              className="cbar"
              ref={cbarRef}
              onMouseDown={(e) => {
                if ((e.target as Element).closest('button')) e.preventDefault()
              }}
            >
              <AddMenu pillMenu={pillMenu} setPillMenu={setPillMenu} onAttach={attach.openFilePicker} newProjectId={newProjectId} />
              <input
                ref={fileInput}
                type="file"
                multiple
                style={{ display: 'none' }}
                onChange={attach.onPickFiles}
              />

              <ControlPills pillMenu={pillMenu} setPillMenu={setPillMenu} />
              <div className="spacer" />
              <QuotaPill />
              <TrustPill pillMenu={pillMenu} setPillMenu={setPillMenu} />
              <SendSeat newSession={newSession} running={localRunning} empty={nothingToSend || attach.staging} onSend={onSend} onStop={onStop} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
