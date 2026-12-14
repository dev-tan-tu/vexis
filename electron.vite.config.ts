// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readFileSync, readdirSync, existsSync } from 'fs'
import { resolve, join } from 'path'
import { load } from 'js-yaml'
import { defineConfig, externalizeDepsPlugin, type UserConfig } from 'electron-vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { yamlPlugin } from './vite-plugins/yaml'
import { commentStripper } from './vite-plugins/strip-comments.mjs'

const PROMPT_MIN_CHARS = 40

const APP_FLAVOR = process.env.APP_FLAVOR === 'shanflow' ? 'shanflow' : 'prime'
const CHANNEL_ENV = process.env.RELEASE_CHANNEL
const RELEASE_CHANNEL = CHANNEL_ENV === 'eap' || CHANNEL_ENV === 'stable' ? CHANNEL_ENV : 'none'
const API_URL = process.env.SHANFLOW_API_URL || 'https://api.shanflow.dev'
const UPDATE_FEED_URL = process.env.SHANFLOW_UPDATE_FEED_URL || 'https://downloads.shanflow.dev/eap/'
const UPDATE_PUBLIC_KEY =
  process.env.SHANFLOW_UPDATE_PUBLIC_KEY ||
  '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAvtoqxEhX/gwtG3PyNYP73ZdxkGFVoFJldCa4JSAtG3A=\n-----END PUBLIC KEY-----\n'

function isShipping(command: string): boolean {
  return command === 'build' && process.env.HARDEN !== '0'
}

function useBytecode(command: string): boolean {
  return isShipping(command) && process.env.BYTECODE !== '0'
}

function promptStrings(): string[] {
  const dir = resolve('src/main/prompts')
  if (!existsSync(dir)) return []
  const found: string[] = []
  const collect = (value: unknown): void => {
    if (typeof value === 'string') {
      if (value.length >= PROMPT_MIN_CHARS) found.push(value)
    } else if (Array.isArray(value)) value.forEach(collect)
    else if (value && typeof value === 'object') Object.values(value).forEach(collect)
  }
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.yaml')))
    collect(load(readFileSync(join(dir, file), 'utf8')))
  return found
}

function shippedBundle(command: string) {
  if (!isShipping(command)) return { minify: false as const, sourcemap: false as const }
  return {
    minify: 'terser' as const,
    sourcemap: 'hidden' as const,
    terserOptions: {
      compress: { toplevel: true },
      mangle: { toplevel: true },
      format: { comments: false }
    }
  }
}

function stripRendererComments(): Plugin {
  const strip = commentStripper(resolve('package.json'))
  return {
    name: 'strip-renderer-comments',
    generateBundle(_, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === 'chunk') file.code = strip(file.fileName, file.code)
        else if (file.fileName.endsWith('.css') && typeof file.source === 'string')
          file.source = strip(file.fileName, file.source)
      }
    }
  }
}

const configFor = (command: string): UserConfig => ({
  main: {
    plugins: [externalizeDepsPlugin(), yamlPlugin()],
    build: {
      ...shippedBundle(command),
      rollupOptions: {
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs',
          minifyInternalExports: true
        }
      },
      bytecode: useBytecode(command) && {
        chunkAlias: 'index',
        transformArrowFunctions: false,
        removeBundleJS: false,
        protectedStrings: promptStrings()
      }
    },
    define: {
      __APP_FLAVOR__: JSON.stringify(APP_FLAVOR),
      __RELEASE_CHANNEL__: JSON.stringify(RELEASE_CHANNEL),
      __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
      __API_URL__: JSON.stringify(API_URL),
      __UPDATE_FEED_URL__: JSON.stringify(UPDATE_FEED_URL),
      __UPDATE_PUBLIC_KEY__: JSON.stringify(UPDATE_PUBLIC_KEY)
    },
    resolve: {
      alias: {
        '@shared': resolve('src/shared')
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      ...shippedBundle(command),
      rollupOptions: {
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs'
        }
      }
    },
    resolve: {
      alias: {
        '@shared': resolve('src/shared')
      }
    }
  },
  renderer: {
    root: 'src/renderer',
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
        '@': resolve('src/renderer/src')
      }
    },
    plugins: [
      react({ babel: { plugins: ['babel-plugin-react-compiler'] } }),
      ...(isShipping(command) ? [stripRendererComments()] : [])
    ],
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
          fileviewer: resolve('src/renderer/fileviewer.html'),
          review: resolve('src/renderer/review.html'),
          'tool-window': resolve('src/renderer/tool-window.html')
        }
      }
    }
  }
})

export default defineConfig(({ command }) => configFor(command))
