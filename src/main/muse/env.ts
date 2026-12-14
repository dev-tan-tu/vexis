// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

export function museProfileDir(userData: string, profile: string | undefined): string | undefined {
  const clean = profile?.trim().replace(/[^a-zA-Z0-9._-]/g, '')
  if (!clean || clean === 'default') return undefined
  const dir = join(userData, 'muse', 'profiles', clean)
  mkdirSync(dir, { recursive: true })
  return dir
}

export interface Muse2ApiEnvOverride {
  configDir: string
  apiKey: string
}

export function buildMuseEnv(
  base: NodeJS.ProcessEnv,
  userData: string,
  proxyUrl: string | undefined,
  profile: string | undefined,
  muse2api?: Muse2ApiEnvOverride | undefined
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base }
  if (muse2api) {
    env.XDG_CONFIG_HOME = muse2api.configDir
    env.MUSE_HOME = muse2api.configDir
    env.META_API_KEY = muse2api.apiKey
    env.NO_PROXY = '127.0.0.1,localhost'
    env.no_proxy = '127.0.0.1,localhost'
    delete env.HTTPS_PROXY
    delete env.HTTP_PROXY
    delete env.ALL_PROXY
    delete env.https_proxy
    delete env.http_proxy
    delete env.all_proxy
    return env
  }
  const proxy = proxyUrl?.trim()
  if (proxy) {
    env.HTTPS_PROXY = proxy
    env.HTTP_PROXY = proxy
    env.ALL_PROXY = proxy
    env.https_proxy = proxy
    env.http_proxy = proxy
    env.all_proxy = proxy
  }
  const profDir = museProfileDir(userData, profile)
  if (profDir) {
    env.XDG_CONFIG_HOME = profDir
    env.MUSE_HOME = profDir
    env.MUSE_AUTH_PATH = join(profDir, 'muse', 'auth.json')
  }
  return env
}
