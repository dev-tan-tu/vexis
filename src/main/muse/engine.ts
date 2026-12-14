// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { posix, win32 } from 'node:path'
import { MUSE_FALLBACK_MODELS, MUSE_INSTALL_CMD } from '@shared/muse'
import { MUSE_INSTALL_FAILED, type EngineTerminalRun } from '@shared/protocol'
import { parseAgyProfile } from '../antigravity/acp/agy-profile'
import type { McpServerSpec } from '../antigravity/step-types'
import { MUSE_CODEC, type BinaryLocation } from '../acp/codec'
import { GenericAcpEngine } from '../acp/generic-engine'
import type { ProcessTable } from '../platform/process-table'
import type { AnsweredQuestionEntry, AppToolHost, PtyCommand } from '../ports'
import { buildMuseEnv, museProfileDir } from './env'
import { Muse2ApiBridge } from './muse2api-bridge'
import { WsProxyBridge, isWsProxyUrl } from './ws-proxy-bridge'
import profileRaw from './muse-profile.json'

export { buildMuseEnv, museProfileDir }

export const MUSE_PROFILE_DEFAULTS = parseAgyProfile(profileRaw)

export interface MuseEngineDeps {
  userData: string
  packaged: boolean
  appVersion: string
  env: NodeJS.ProcessEnv
  appTools: AppToolHost
  binarySetting?: (() => string | undefined) | undefined
  proxySetting?: (() => string | undefined) | undefined
  proxyTokenSetting?: (() => string | undefined) | undefined
  profileSetting?: (() => string | undefined) | undefined
  muse2apiSetting?: (() => { baseUrl?: string | undefined; apiKey?: string | undefined } | undefined) | undefined
  extraMcpServers?: ((cwd: string) => McpServerSpec[]) | undefined
  answeredQuestions?: ((agentSessionId: string) => AnsweredQuestionEntry[]) | undefined
  processTable?: ProcessTable | undefined
  platformName?: NodeJS.Platform | undefined
}

export function museSetupCommand(platform: NodeJS.Platform, home: string): PtyCommand {
  if (platform === 'win32') {
    const musePath = win32.join(home, '.local', 'bin', 'muse.exe')
    const lines = [
      `$m = '${musePath.replace(/'/g, "''")}'`,
      `Write-Host '> ${MUSE_INSTALL_CMD.windows}'`,
      `try { ${MUSE_INSTALL_CMD.windows} } catch { Write-Host $_ }`,
      `if (-not (Test-Path $m)) { exit ${MUSE_INSTALL_FAILED} }`,
      `Write-Host '> muse'`,
      `& $m`
    ]
    return { file: 'powershell.exe', args: ['-NoProfile', '-Command', lines.join('; ')] }
  }
  const musePath = posix.join(home, '.local', 'bin', 'muse')
  const lines = [
    `echo '$ ${MUSE_INSTALL_CMD.posix}'`,
    MUSE_INSTALL_CMD.posix,
    `[ -x "$1" ] || command -v muse >/dev/null 2>&1 || exit ${MUSE_INSTALL_FAILED}`,
    `echo '$ muse'`,
    `exec muse`
  ]
  return { file: '/bin/bash', args: ['-c', lines.join('\n'), 'bash', musePath] }
}

function museSignInCommand(
  located: BinaryLocation,
  run: EngineTerminalRun,
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  home: string
): PtyCommand | undefined {
  if (located.kind !== 'found') {
    return run === 'login' ? { ...museSetupCommand(platform, home), env } : undefined
  }
  if (run === 'logout') return { file: located.path, args: ['logout'], env }
  if (run === 'verify') return { file: located.path, args: ['exec', 'Reply with OK'], env }
  return { file: located.path, args: ['login'], env }
}

export class MuseEngine extends GenericAcpEngine {
  private readonly wsBridge: WsProxyBridge
  private readonly muse2apiBridge: Muse2ApiBridge
  private readonly getProxySetting?: (() => string | undefined) | undefined
  private readonly getProxyTokenSetting?: (() => string | undefined) | undefined
  private readonly getMuse2ApiSetting?: (() => { baseUrl?: string | undefined; apiKey?: string | undefined } | undefined) | undefined
  private bridgesReady: Promise<void> | null = null

  public constructor(deps: MuseEngineDeps) {
    const platform = deps.platformName ?? process.platform
    const home = deps.env.HOME ?? process.env.HOME ?? process.env.USERPROFILE ?? ''
    const wsBridge = new WsProxyBridge()
    const muse2apiBridge = new Muse2ApiBridge(deps.userData)
    const effectiveProxy = (): string | undefined => {
      const raw = deps.proxySetting?.()?.trim()
      if (!raw) return undefined
      return isWsProxyUrl(raw) ? wsBridge.localProxyUrl() : raw
    }
    const mergedFor = (base: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
      buildMuseEnv(base, deps.userData, effectiveProxy(), deps.profileSetting?.(), muse2apiBridge.activeEnv())
    const resolvedEnv = new Proxy(deps.env, {
      ownKeys(target) {
        return [...new Set([...Reflect.ownKeys(target), ...Reflect.ownKeys(mergedFor(target))])]
      },
      get(target, prop, receiver) {
        return Reflect.get(mergedFor(target), prop, receiver)
      },
      getOwnPropertyDescriptor(target, prop) {
        return Reflect.getOwnPropertyDescriptor(mergedFor(target), prop)
      }
    })
    super({
      codec: MUSE_CODEC,
      profile: MUSE_PROFILE_DEFAULTS,
      binarySpec: {
        binaryName: 'muse',
        envVar: 'SHANFLOW_MUSE_BIN',
        extraUsualDirs: ({ platform: p, home: h }) =>
          p === 'win32'
            ? [win32.join(h, '.muse', 'bin')]
            : [posix.join(h, '.muse', 'bin'), posix.join(h, '.meta', 'bin')]
      },
      userData: deps.userData,
      packaged: deps.packaged,
      appVersion: deps.appVersion,
      env: resolvedEnv,
      appTools: deps.appTools,
      binarySetting: deps.binarySetting,
      extraMcpServers: (cwd) => {
        muse2apiBridge.mcpServerSpec(cwd)
        return deps.extraMcpServers?.(cwd) ?? []
      },
      fallbackModels: [...MUSE_FALLBACK_MODELS],
      signInCommand: (located, run, env) =>
        museSignInCommand(located, run, mergedFor(env), platform, home),
      answeredQuestions: deps.answeredQuestions,
      processTable: deps.processTable,
      platformName: deps.platformName
    })
    this.wsBridge = wsBridge
    this.muse2apiBridge = muse2apiBridge
    this.getProxySetting = deps.proxySetting
    this.getProxyTokenSetting = deps.proxyTokenSetting
    this.getMuse2ApiSetting = deps.muse2apiSetting
  }

  public async syncBridges(): Promise<void> {
    const m2a = this.getMuse2ApiSetting?.()
    await Promise.all([
      this.muse2apiBridge.configure(m2a?.baseUrl, m2a?.apiKey),
      this.wsBridge.configure(this.getProxySetting?.(), this.getProxyTokenSetting?.())
    ])
  }

  public override async auth(recheck?: 'read' | 'restart'): Promise<Awaited<ReturnType<GenericAcpEngine['auth']>>> {
    if (!this.bridgesReady || recheck === 'restart') {
      this.bridgesReady = this.syncBridges()
    }
    await this.bridgesReady
    return super.auth(recheck)
  }

  public override async binaryChanged(): Promise<Awaited<ReturnType<GenericAcpEngine['binaryChanged']>>> {
    this.bridgesReady = this.syncBridges()
    await this.bridgesReady
    return super.binaryChanged()
  }

  public override async dispose(): Promise<void> {
    await Promise.allSettled([super.dispose(), this.wsBridge.close(), this.muse2apiBridge.close()])
  }
}
