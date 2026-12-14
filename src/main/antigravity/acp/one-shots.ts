// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AcpCodec } from '../../acp/codec'
import { logger } from '../../platform/logger'
import type { ProcessTable } from '../../platform/process-table'
import { acpEnv, AcpProcess, AGY_ACP_ARGV, type LadderTimings, type SpawnAgy } from './process'
import type { InitializeParams } from './wire/types'

export interface OneShotDeps {
  spawn: SpawnAgy
  env: NodeJS.ProcessEnv
  table: ProcessTable
  clientInfo: InitializeParams['clientInfo']
  ladder?: LadderTimings | undefined
  codec?: AcpCodec | undefined
  own?: ((agyId: string) => void) | undefined
}

export interface OneShot {
  ready: Promise<AcpProcess>
  opened(onAbort: () => void): void
  close(): void
}

const log = logger('antigravity/acp-one-shots')

export class AcpOneShots {
  private readonly live = new Set<AcpProcess>()

  public constructor(private readonly deps: OneShotDeps) {}

  public get active(): boolean {
    return this.live.size > 0
  }

  public start(cwd: string, signal: AbortSignal): OneShot {
    const { deps } = this
    const argv = [...(deps.codec?.acpArgv ?? AGY_ACP_ARGV)]
    const proc = new AcpProcess(deps.spawn(argv, acpEnv(deps.env), cwd), { table: deps.table, clientInfo: deps.clientInfo, ...(deps.ladder ? { ladder: deps.ladder } : {}) })
    this.live.add(proc)
    let answer = (): void => void proc.stop()
    const abort = (): void => answer()
    signal.addEventListener('abort', abort, { once: true })
    const ready = proc.conn.initialize(deps.clientInfo).then(
      () => proc,
      (err: unknown) => {
        proc.killTree('SIGKILL')
        log.warn(`agy did not start: ${err instanceof Error ? err.message : String(err)}`, proc.stderrTail().join('\n'))
        throw err
      }
    )
    return {
      ready,
      opened: (onAbort) => {
        answer = onAbort
      },
      close: () => {
        signal.removeEventListener('abort', abort)
        void proc
          .stop()
          .catch((err: unknown) => log.warn(`close failed: ${err instanceof Error ? err.message : String(err)}`))
          .finally(() => this.live.delete(proc))
      }
    }
  }

  public async dispose(): Promise<void> {
    await Promise.all([...this.live].map((p) => p.stop()))
  }
}
