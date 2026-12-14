// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { AgentEngine, ProcessTelemetrySnapshot, SessionId, SessionResourceSample } from '@shared/protocol'

const execFileAsync = promisify(execFile)
const MAX_BUFFER = 16 * 1024 * 1024

export interface ProcessMetricRow {
  pid: number
  ppid: number
  pgid: number
  cpuPercent: number
  rssKb: number
}

const PS_METRIC_ARGS = ['-A', '-o', 'pid=,ppid=,pgid=,%cpu=,rss=']
const PS_METRIC_ROW = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s*$/

export function parsePsMetricOutput(stdout: string): ProcessMetricRow[] {
  const rows: ProcessMetricRow[] = []
  for (const line of stdout.split('\n')) {
    const m = PS_METRIC_ROW.exec(line)
    if (!m) continue
    rows.push({
      pid: Number(m[1]),
      ppid: Number(m[2]),
      pgid: Number(m[3]),
      cpuPercent: Number(m[4]),
      rssKb: Number(m[5])
    })
  }
  return rows
}

export async function listProcessMetrics(): Promise<ProcessMetricRow[]> {
  if (process.platform === 'win32') return []
  try {
    const { stdout } = await execFileAsync('/bin/ps', PS_METRIC_ARGS, {
      env: { ...process.env, LC_ALL: 'C' },
      maxBuffer: MAX_BUFFER
    })
    return parsePsMetricOutput(stdout)
  } catch {
    return []
  }
}

export function aggregateSubtreeMetrics(
  rootPid: number,
  rows: readonly ProcessMetricRow[]
): { processCount: number; rssMb: number; cpuPercent: number } {
  const byPid = new Map<number, ProcessMetricRow>()
  const children = new Map<number, number[]>()
  for (const r of rows) {
    byPid.set(r.pid, r)
    const list = children.get(r.ppid)
    if (list) list.push(r.pid)
    else children.set(r.ppid, [r.pid])
  }
  const visited = new Set<number>()
  const queue = [rootPid]
  let rssKb = 0
  let cpu = 0
  while (queue.length > 0) {
    const pid = queue.shift()!
    if (visited.has(pid)) continue
    visited.add(pid)
    const row = byPid.get(pid)
    if (row) {
      rssKb += row.rssKb
      cpu += row.cpuPercent
    }
    for (const child of children.get(pid) ?? []) {
      if (!visited.has(child)) queue.push(child)
    }
  }
  const present = [...visited].filter((pid) => byPid.has(pid)).length
  return {
    processCount: present,
    rssMb: Math.round((rssKb / 1024) * 10) / 10,
    cpuPercent: Math.round(cpu * 10) / 10
  }
}

export interface SessionPidEntry {
  sessionId: SessionId
  engine: AgentEngine
  pid: number
}

export async function sampleProcessTelemetry(
  tracked: readonly SessionPidEntry[],
  readMetrics: () => Promise<ProcessMetricRow[]> = listProcessMetrics
): Promise<ProcessTelemetrySnapshot> {
  const rows = await readMetrics()
  const sessions: SessionResourceSample[] = []
  let totalChildren = 0
  for (const entry of tracked) {
    if (!Number.isInteger(entry.pid) || entry.pid <= 1) continue
    const agg = aggregateSubtreeMetrics(entry.pid, rows)
    if (agg.processCount === 0) continue
    totalChildren += agg.processCount
    sessions.push({
      sessionId: entry.sessionId,
      engine: entry.engine,
      pid: entry.pid,
      processCount: agg.processCount,
      rssMb: agg.rssMb,
      cpuPercent: agg.cpuPercent
    })
  }
  const appRssMb = Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10
  return {
    appRssMb,
    totalChildren,
    sessions,
    sampledAt: Date.now()
  }
}

export function killSubtree(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) return false
  try {
    if (process.platform !== 'win32') {
      try {
        process.kill(-pid, 'SIGTERM')
      } catch {
        /* process may not be group leader */
      }
    }
    process.kill(pid, 'SIGTERM')
    return true
  } catch {
    return false
  }
}
