// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
/**
 * #2: Filesystem Checkpoints & 1-Click File Rewind
 *
 * Maintains an isolated shadow Git object store per workspace under
 * `<dataDir>/checkpoints/<sha1(cwd)>.git` (using `GIT_DIR` + `GIT_WORK_TREE`)
 * so checkpoints NEVER pollute the user's real `.git` history, branches, or
 * staging area — and also work in plain non-git folders.
 */
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export interface FsCheckpoint {
  id: string
  sessionId: string
  cwd: string
  commitHash: string
  treeHash: string
  label: string
  createdAt: number
  fileCount: number
}

export interface FsCheckpointDiff {
  checkpointId: string
  stat: string
  changedFiles: string[]
}

export interface FsCheckpointRestoreResult {
  ok: boolean
  checkpointId: string
  dryRun: boolean
  safetyCheckpointId?: string | undefined
  restoredFiles: string[]
  removedFiles: string[]
  error?: string | undefined
}

const DEFAULT_EXCLUDES = [
  '.git/',
  'node_modules/',
  'dist/',
  'out/',
  '.next/',
  '.nuxt/',
  'build/',
  'target/',
  '__pycache__/',
  '.venv/',
  'venv/',
  '.DS_Store'
]

export class CheckpointStore {
  private readonly rootDir: string
  private readonly indexPath: string
  private records: FsCheckpoint[] = []

  constructor(dataDir: string) {
    this.rootDir = join(dataDir, 'checkpoints')
    this.indexPath = join(this.rootDir, 'index.json')
    mkdirSync(this.rootDir, { recursive: true })
    this.loadIndex()
  }

  private loadIndex(): void {
    try {
      if (existsSync(this.indexPath)) {
        const parsed = JSON.parse(readFileSync(this.indexPath, 'utf8')) as FsCheckpoint[]
        if (Array.isArray(parsed)) this.records = parsed
      }
    } catch {
      this.records = []
    }
  }

  private saveIndex(): void {
    mkdirSync(this.rootDir, { recursive: true })
    writeFileSync(this.indexPath, JSON.stringify(this.records, null, 2), 'utf8')
  }

  private shadowGitDir(cwd: string): string {
    const hash = createHash('sha1').update(resolve(cwd)).digest('hex').slice(0, 16)
    return join(this.rootDir, `${hash}.git`)
  }

  private gitEnv(gitDir: string, cwd: string): NodeJS.ProcessEnv {
    return {
      ...process.env,
      GIT_DIR: gitDir,
      GIT_WORK_TREE: resolve(cwd),
      GIT_INDEX_FILE: join(gitDir, 'index'),
      GIT_AUTHOR_NAME: 'ShanFlow Checkpoint',
      GIT_AUTHOR_EMAIL: 'checkpoint@shanflow.local',
      GIT_COMMITTER_NAME: 'ShanFlow Checkpoint',
      GIT_COMMITTER_EMAIL: 'checkpoint@shanflow.local'
    }
  }

  private runGit(gitDir: string, cwd: string, args: string[]): string {
    return execFileSync('git', args, {
      cwd: resolve(cwd),
      env: this.gitEnv(gitDir, cwd),
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe']
    }).trim()
  }

  private ensureShadowRepo(cwd: string): string {
    const gitDir = this.shadowGitDir(cwd)
    if (!existsSync(join(gitDir, 'HEAD'))) {
      mkdirSync(gitDir, { recursive: true })
      execFileSync('git', ['init', '--bare', gitDir], { stdio: 'ignore' })
      const excludePath = join(gitDir, 'info', 'exclude')
      mkdirSync(join(gitDir, 'info'), { recursive: true })
      writeFileSync(excludePath, `${DEFAULT_EXCLUDES.join('\n')}\n`, 'utf8')
    }
    return gitDir
  }

  public capture(sessionId: string, cwd: string, label = 'Turn checkpoint'): FsCheckpoint {
    const absCwd = resolve(cwd)
    if (!existsSync(absCwd)) throw new Error(`Workspace directory does not exist: ${absCwd}`)
    const gitDir = this.ensureShadowRepo(absCwd)

    // Stage all non-excluded files into the isolated shadow index
    this.runGit(gitDir, absCwd, ['add', '-A'])
    const treeHash = this.runGit(gitDir, absCwd, ['write-tree'])
    const filesRaw = this.runGit(gitDir, absCwd, ['ls-tree', '-r', '--name-only', treeHash])
    const fileCount = filesRaw ? filesRaw.split('\n').filter(Boolean).length : 0

    const prev = this.records.find((r) => resolve(r.cwd) === absCwd)
    const commitArgs = ['commit-tree', treeHash, '-m', `${label} (${sessionId})`]
    if (prev?.commitHash) {
      // Only link parent if commit exists in this shadow repo
      try {
        this.runGit(gitDir, absCwd, ['cat-file', '-e', prev.commitHash])
        commitArgs.push('-p', prev.commitHash)
      } catch {
        /* independent root commit */
      }
    }
    const commitHash = this.runGit(gitDir, absCwd, commitArgs)
    const cp: FsCheckpoint = {
      id: `cp_${randomBytes(6).toString('hex')}`,
      sessionId,
      cwd: absCwd,
      commitHash,
      treeHash,
      label,
      createdAt: Date.now(),
      fileCount
    }
    this.records.unshift(cp)
    // Cap index to 200 most recent checkpoints
    if (this.records.length > 200) this.records = this.records.slice(0, 200)
    this.saveIndex()
    return cp
  }

  public list(sessionId?: string, cwd?: string): FsCheckpoint[] {
    return this.records.filter((r) => {
      if (sessionId && r.sessionId !== sessionId) return false
      if (cwd && resolve(r.cwd) !== resolve(cwd)) return false
      return true
    })
  }

  public get(checkpointId: string): FsCheckpoint | undefined {
    return this.records.find((r) => r.id === checkpointId)
  }

  public diff(checkpointId: string): FsCheckpointDiff {
    const cp = this.get(checkpointId)
    if (!cp) throw new Error(`Checkpoint not found: ${checkpointId}`)
    const gitDir = this.ensureShadowRepo(cp.cwd)
    this.runGit(gitDir, cp.cwd, ['add', '-A'])
    const currentTree = this.runGit(gitDir, cp.cwd, ['write-tree'])
    const stat = this.runGit(gitDir, cp.cwd, ['diff', '--stat', cp.treeHash, currentTree])
    const namesRaw = this.runGit(gitDir, cp.cwd, ['diff', '--name-only', cp.treeHash, currentTree])
    const changedFiles = namesRaw ? namesRaw.split('\n').filter(Boolean) : []
    return { checkpointId, stat, changedFiles }
  }

  public restore(checkpointId: string, opts?: { dryRun?: boolean }): FsCheckpointRestoreResult {
    const cp = this.get(checkpointId)
    if (!cp) {
      return {
        ok: false,
        checkpointId,
        dryRun: !!opts?.dryRun,
        restoredFiles: [],
        removedFiles: [],
        error: `Checkpoint not found: ${checkpointId}`
      }
    }
    const gitDir = this.ensureShadowRepo(cp.cwd)
    // Snapshot current state to compute exact diff (and optionally save safety checkpoint)
    this.runGit(gitDir, cp.cwd, ['add', '-A'])
    const currentTree = this.runGit(gitDir, cp.cwd, ['write-tree'])
    const diffStatusRaw = this.runGit(gitDir, cp.cwd, ['diff', '--name-status', cp.treeHash, currentTree])
    const restoredFiles: string[] = []
    const removedFiles: string[] = []
    for (const line of diffStatusRaw.split('\n')) {
      if (!line.trim()) continue
      const [status, ...rest] = line.split('\t')
      const rel = rest.join('\t').trim()
      if (!rel) continue
      // In diff(cp.treeHash, currentTree): 'A' means added AFTER checkpoint -> must be removed on restore
      if (status?.startsWith('A')) removedFiles.push(rel)
      else restoredFiles.push(rel)
    }

    if (opts?.dryRun) {
      return { ok: true, checkpointId, dryRun: true, restoredFiles, removedFiles }
    }

    const safety = this.capture(cp.sessionId, cp.cwd, `Pre-restore safety (${cp.id})`)
    // Reset shadow index to target checkpoint tree and force checkout into workspace
    this.runGit(gitDir, cp.cwd, ['read-tree', cp.treeHash])
    if (cp.fileCount > 0) {
      this.runGit(gitDir, cp.cwd, ['checkout-index', '-a', '-f'])
    }
    for (const rel of removedFiles) {
      const full = join(cp.cwd, rel)
      try {
        if (existsSync(full)) unlinkSync(full)
      } catch {
        /* ignore locked/missing files */
      }
    }
    return {
      ok: true,
      checkpointId,
      dryRun: false,
      safetyCheckpointId: safety.id,
      restoredFiles,
      removedFiles
    }
  }
}
