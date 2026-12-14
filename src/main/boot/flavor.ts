// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export type Flavor = 'prime' | 'shanflow' | 'dev'

const PRODUCT_NAME: Record<Flavor, string> = {
  prime: 'Vexis Prime',
  shanflow: 'Vexis',
  dev: 'Vexis Dev'
}

const SHARED_USER_DATA_DIR = 'ShanFlow'

export const LEGACY_SHARED_DIRS = ['ClaudeCoffee', 'ClaudeCoffeeDev', 'Claude Code Coffee', 'claude-code-ui']
export const LEGACY_DEV_DIRS = ['ClaudeCoffee-Dev']

export function resolveFlavor(isPackaged: boolean, baked: string | undefined): Flavor {
  if (!isPackaged) return 'dev'
  return baked === 'shanflow' ? 'shanflow' : 'prime'
}

export function productNameFor(flavor: Flavor): string {
  return PRODUCT_NAME[flavor]
}

export function sharedUserDataDir(): string {
  return SHARED_USER_DATA_DIR
}

export function devUserDataDir(): string {
  return `${SHARED_USER_DATA_DIR}-Dev`
}

const DEV_SEED_DROP_KEYS: readonly string[] = [
  'sessions',
  'groups',
  'workspaces',
  'workspaceTabs',
  'hiddenAgentSessionIds'
]

export function seedDevStore(shared: Record<string, unknown>): Record<string, unknown> {
  const drop = new Set(DEV_SEED_DROP_KEYS)
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(shared)) {
    if (!drop.has(key)) out[key] = value
  }
  return out
}
