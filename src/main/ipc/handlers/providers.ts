// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { HandlerContext, HandlersFor } from '../handler-context'

export function providerHandlers(
  ctx: HandlerContext
): HandlersFor<'listProviders' | 'setProviderKey' | 'clearProviderKey' | 'saveProviderSettings'> {
  const refreshMuseIfMeta = (provider: string) => {
    if (provider === 'meta') void ctx.museEngine?.binaryChanged?.()
  }
  return {
    listProviders: () => ctx.providers.status(),
    setProviderKey: async (provider, key: string) => {
      const res = await ctx.providers.setKey(provider, key)
      refreshMuseIfMeta(provider)
      return res
    },
    clearProviderKey: async (provider) => {
      const res = await ctx.providers.clearKey(provider)
      refreshMuseIfMeta(provider)
      return res
    },
    saveProviderSettings: async (provider, patch) => {
      const res = await ctx.providers.saveProviderSettings(provider, patch)
      refreshMuseIfMeta(provider)
      return res
    }
  }
}
