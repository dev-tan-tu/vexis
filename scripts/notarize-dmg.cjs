const { execFileSync } = require('child_process')
const { existsSync } = require('fs')

function readTrimmed(env, key) {
  const raw = env[key]
  return typeof raw === 'string' ? raw.trim() : ''
}

function resolveNotarizeEnv(env = process.env) {
  const appleId = readTrimmed(env, 'APPLE_ID')
  const appleIdPassword = readTrimmed(env, 'APPLE_APP_SPECIFIC_PASSWORD')
  const teamId = readTrimmed(env, 'APPLE_TEAM_ID')
  if (appleId || appleIdPassword) {
    if (!appleId || !appleIdPassword || !teamId) {
      throw new Error(
        'Missing Apple ID notarization credentials: APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, and APPLE_TEAM_ID must all be set.'
      )
    }
    return {
      mode: 'apple-id',
      args: ['--apple-id', appleId, '--password', appleIdPassword, '--team-id', teamId]
    }
  }

  const appleApiKey = readTrimmed(env, 'APPLE_API_KEY')
  const appleApiKeyId = readTrimmed(env, 'APPLE_API_KEY_ID')
  const appleApiIssuer = readTrimmed(env, 'APPLE_API_ISSUER')
  if (appleApiKey || appleApiKeyId || appleApiIssuer) {
    if (!appleApiKey || !appleApiKeyId || !appleApiIssuer) {
      throw new Error(
        'Missing App Store Connect API key credentials: APPLE_API_KEY, APPLE_API_KEY_ID, and APPLE_API_ISSUER must all be set.'
      )
    }
    return {
      mode: 'api-key',
      args: ['--key', appleApiKey, '--key-id', appleApiKeyId, '--issuer', appleApiIssuer]
    }
  }

  const keychainProfile = readTrimmed(env, 'APPLE_KEYCHAIN_PROFILE')
  if (keychainProfile) {
    const keychain = readTrimmed(env, 'APPLE_KEYCHAIN')
    return {
      mode: 'keychain',
      args: [
        '--keychain-profile',
        keychainProfile,
        ...(keychain ? ['--keychain', keychain] : [])
      ]
    }
  }

  return null
}

function defaultListIdentities(keychain) {
  const args = ['find-identity', '-v', '-p', 'codesigning', ...(keychain ? [keychain] : [])]
  return execFileSync('security', args, { encoding: 'utf8' })
}

function resolveDeveloperIdIdentity(env = process.env, listIdentitiesFn = defaultListIdentities) {
  const explicitName = readTrimmed(env, 'CSC_NAME')
  if (explicitName) {
    return explicitName.startsWith('Developer ID Application: ')
      ? explicitName
      : `Developer ID Application: ${explicitName}`
  }

  const keychain = readTrimmed(env, 'CSC_KEYCHAIN') || undefined
  const output = listIdentitiesFn(keychain)
  const match = /"(Developer ID Application: [^"]+)"/.exec(output)
  return match ? match[1] : null
}

function signAndNotarizeDmg(dmgPath, { identity, notaryArgs, keychain }) {
  const codesignArgs = [
    '--force',
    '--sign',
    identity,
    '--timestamp',
    ...(keychain ? ['--keychain', keychain] : []),
    dmgPath
  ]
  execFileSync('codesign', codesignArgs, { stdio: 'inherit' })
  execFileSync(
    'xcrun',
    ['notarytool', 'submit', dmgPath, ...notaryArgs, '--wait', '--timeout', '30m'],
    { stdio: 'inherit' }
  )
  execFileSync('xcrun', ['stapler', 'staple', dmgPath], { stdio: 'inherit' })
  execFileSync('xcrun', ['stapler', 'validate', dmgPath], { stdio: 'inherit' })
  execFileSync(
    'spctl',
    ['-a', '-vv', '-t', 'open', '--context', 'context:primary-signature', dmgPath],
    { stdio: 'inherit' }
  )
}

function missingNotarizeError() {
  return new Error(
    'SHANFLOW_FORCE_SIGNING=1 requires Apple notarization credentials. Set one of:\n' +
      '  1) APPLE_KEYCHAIN_PROFILE (plus optional APPLE_KEYCHAIN)\n' +
      '  2) APPLE_API_KEY, APPLE_API_KEY_ID, and APPLE_API_ISSUER\n' +
      '  3) APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, and APPLE_TEAM_ID'
  )
}

async function afterAllArtifactBuild(buildResult) {
  if (
    process.platform !== 'darwin' ||
    process.env.VEXIS_SKIP_NOTARIZE === '1' ||
    process.env.GITHUB_ACTIONS === 'true' ||
    process.env.CSC_IDENTITY_AUTO_DISCOVERY === 'false'
  ) {
    return []
  }

  const artifactPaths = Array.isArray(buildResult?.artifactPaths) ? buildResult.artifactPaths : []
  const dmgPaths = artifactPaths.filter(
    (p) => typeof p === 'string' && p.toLowerCase().endsWith('.dmg')
  )
  if (dmgPaths.length === 0) {
    return []
  }

  const notary = resolveNotarizeEnv(process.env)
  if (!notary) {
    if (process.env.SHANFLOW_FORCE_SIGNING === '1') {
      throw missingNotarizeError()
    }
    console.log('[notarize-dmg] Skipping DMG notarization: no Apple notarization env vars provided.')
    return []
  }

  const identity = resolveDeveloperIdIdentity(process.env)
  if (!identity) {
    throw new Error(
      'No "Developer ID Application" signing identity found in Keychain (and CSC_NAME is not set).'
    )
  }

  const keychain = readTrimmed(process.env, 'CSC_KEYCHAIN') || undefined
  for (const dmgPath of dmgPaths) {
    console.log(`[notarize-dmg] Signing and notarizing ${dmgPath}...`)
    signAndNotarizeDmg(dmgPath, { identity, notaryArgs: notary.args, keychain })
  }
  return []
}

function runCli(argv) {
  const targets = argv.slice(2)
  if (targets.length === 0) {
    console.error('Usage: node scripts/notarize-dmg.cjs <path/to/app.dmg> [...]')
    return 1
  }
  for (const target of targets) {
    if (!existsSync(target)) {
      console.error(`File not found: ${target}`)
      return 1
    }
  }
  const notary = resolveNotarizeEnv(process.env)
  if (!notary) {
    throw missingNotarizeError()
  }
  const identity = resolveDeveloperIdIdentity(process.env)
  if (!identity) {
    throw new Error(
      'No "Developer ID Application" signing identity found in Keychain (and CSC_NAME is not set).'
    )
  }
  const keychain = readTrimmed(process.env, 'CSC_KEYCHAIN') || undefined
  for (const target of targets) {
    signAndNotarizeDmg(target, { identity, notaryArgs: notary.args, keychain })
  }
  return 0
}

if (require.main === module) {
  process.exitCode = runCli(process.argv)
}

module.exports = {
  resolveNotarizeEnv,
  resolveDeveloperIdIdentity,
  signAndNotarizeDmg,
  afterAllArtifactBuild
}
