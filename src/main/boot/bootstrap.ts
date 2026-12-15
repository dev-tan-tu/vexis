// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import {
  resolveFlavor,
  productNameFor,
  sharedUserDataDir,
  devUserDataDir,
  seedDevStore,
  LEGACY_SHARED_DIRS,
  LEGACY_DEV_DIRS
} from './flavor'
import { adoptUserDataDir } from './user-data-dir'
import { loadDotenv } from './load-dotenv'
import { loadModule, ptyHelperPath, runPtyHelper } from './pty-helper'
import { registerDemoScheme } from '../file-viewer/demo-protocol'
import { logger } from '../platform/logger'

registerDemoScheme()

if (process.platform === 'darwin' && process.env.VEXIS_USE_OS_KEYCHAIN !== '1') {
  app.commandLine.appendSwitch('use-mock-keychain')
}

const plog = logger('process')
process.on('uncaughtException', (err) => plog.error('uncaughtException', err))
process.on('unhandledRejection', (reason) => plog.error('unhandledRejection', reason))

const flavor = resolveFlavor(app.isPackaged, __APP_FLAVOR__)

app.setName(productNameFor(flavor))

if (!app.commandLine.hasSwitch('user-data-dir')) {
  const appData = app.getPath('appData')
  if (flavor === 'dev') {
    const devData = adoptUserDataDir(appData, devUserDataDir(), LEGACY_DEV_DIRS)
    if (!existsSync(devData)) {
      mkdirSync(devData, { recursive: true })
      const sharedApp = join(appData, sharedUserDataDir(), 'app.json')
      if (existsSync(sharedApp)) {
        try {
          const shared = JSON.parse(readFileSync(sharedApp, 'utf8')) as Record<string, unknown>
          writeFileSync(join(devData, 'app.json'), JSON.stringify(seedDevStore(shared), null, 2))
        } catch {
        }
      }
    }
    app.setPath('userData', devData)
  } else {
    app.setPath('userData', adoptUserDataDir(appData, sharedUserDataDir(), LEGACY_SHARED_DIRS))
  }
}

const ptyHelper = ptyHelperPath(process.argv)
if (ptyHelper) runPtyHelper(ptyHelper, loadModule, (code) => app.exit(code))
else if (!app.requestSingleInstanceLock()) app.exit(0)

const applied = loadDotenv(join(app.getPath('userData'), '.env'))
if (applied.length) console.log(`[bootstrap] .env applied: ${applied.join(', ')}`)
