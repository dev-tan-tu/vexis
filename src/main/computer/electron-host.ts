// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename } from 'node:path'
import { BrowserWindow, Notification, app, globalShortcut } from 'electron'
import type { ComputerHost, RunningApp } from '../ports'

const ESCAPE = 'Escape'
const OWN_IDS = ['com.loimai.shanflow', 'com.loimai.claudecoffee.prime']

export function electronComputerHost(): ComputerHost {
  const ids = new Set([...OWN_IDS, basename(process.execPath)].map((s) => s.toLowerCase()))
  const names = new Set([app.getName(), 'Vexis', 'Vexis Prime', 'ShanFlow', 'ShanFlow Prime'].map((s) => s.toLowerCase()))
  let protecting = false
  app.on('browser-window-created', (_e, win) => {
    if (protecting) win.setContentProtection(true)
  })
  return {
    isOwn: (other: RunningApp) =>
      other.pid === process.pid || ids.has(other.id.toLowerCase()) || names.has(other.name.toLowerCase()),
    protect: (on) => {
      protecting = on
      for (const win of BrowserWindow.getAllWindows()) if (!win.isDestroyed()) win.setContentProtection(on)
    },
    listenEscape: (onEscape) => globalShortcut.register(ESCAPE, onEscape),
    stopEscape: () => globalShortcut.unregister(ESCAPE),
    notify: (title, body) => {
      if (Notification.isSupported()) new Notification({ title, body }).show()
    }
  }
}
