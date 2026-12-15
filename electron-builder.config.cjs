// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const { ARCH_NAMES, beforePack: archGuard } = require('./scripts/bytecode-arch-guard.cjs')
const { bundleCodex } = require('./scripts/codex-bundle.cjs')
const { afterAllArtifactBuild } = require('./scripts/notarize-dmg.cjs')

async function beforePack(context) {
  await archGuard(context)
  await bundleCodex(context.electronPlatformName, ARCH_NAMES[context.arch])
}

const codexResources = (platform) => [
  { from: `.cache/codex-bundle/${platform}-\${arch}`, to: 'codex' },
  { from: 'build/LICENSE.codex.txt', to: 'LICENSE.codex.txt' }
]

const flavor = process.env.APP_FLAVOR === 'shanflow' ? 'shanflow' : 'prime'

const IDENTITY = {
  prime: { appId: 'com.loimai.claudecoffee.prime', productName: 'Vexis Prime' },
  shanflow: { appId: 'com.loimai.shanflow', productName: 'Vexis' }
}

const { appId, productName } = IDENTITY[flavor]

const APP_FILES = ['out/**/*', '!out/**/*.map']

module.exports = {
  appId,
  productName,
  beforePack,
  afterAllArtifactBuild,
  directories: {
    output: `release/${flavor}`
  },
  files: APP_FILES,
  forceCodeSigning: process.env.SHANFLOW_FORCE_SIGNING === '1',
  publish: null,
  extraResources: [
    { from: 'build/icon.png', to: 'icon.png' },
    { from: 'build/THIRD-PARTY-NOTICES.txt', to: 'THIRD-PARTY-NOTICES.txt' },
    { from: 'node_modules/electron/dist/LICENSE', to: 'LICENSE.electron.txt' },
    { from: 'node_modules/electron/dist/LICENSES.chromium.html', to: 'LICENSES.chromium.html' }
  ],
  asarUnpack: ['node_modules/@anthropic-ai/claude-agent-sdk-*/**', 'node_modules/node-pty/**'],
  electronFuses: {
    runAsNode: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    resetAdHocDarwinSignature: true
  },
  mac: {
    category: 'public.app-category.developer-tools',
    icon: 'build/icon.icns',
    target: ['dmg', 'zip', 'dir'],
    hardenedRuntime: true,
    timestamp: 'http://timestamp.apple.com/ts01',
    notarize: process.env.VEXIS_SKIP_NOTARIZE !== '1',
    entitlements: 'build/entitlements.mac.plist',
    entitlementsInherit: 'build/entitlements.mac.inherit.plist',
    signIgnore: ['claude-agent-sdk-darwin-[^/]+/claude$'],
    extraResources: codexResources('darwin'),
    files: [...APP_FILES, '!node_modules/node-pty/prebuilds/**'],
    extendInfo: {
      NSAppleEventsUsageDescription: 'Scripts run from your sessions may control other apps.',
      NSLocalNetworkUsageDescription: 'Commands run from your sessions and the Terminal may connect to devices on your local network.'
    }
  },
  dmg: {
    contents: [
      { x: 140, y: 118, type: 'file' },
      { x: 400, y: 118, type: 'link', path: '/Applications' }
    ]
  },
  win: {
    icon: 'build/icon.ico',
    extraResources: codexResources('win32'),
    target: ['nsis']
  },
  linux: {
    icon: 'build/icon.icns',
    category: 'Development',
    target: ['AppImage']
  }
}
