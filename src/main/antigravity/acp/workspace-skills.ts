// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { access, readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { EngineSkill } from '@shared/protocol'
import { frontmatterField, skillDescription } from '@shared/skill-frontmatter'

export const SKILL_ROOTS: readonly string[] = [
  '.agents/skills',
  '.agent/skills',
  '.claude/skills',
  '.codex/skills',
  '.muse/skills'
]

export function userSkillRoots(home: string = homedir()): string[] {
  return [
    join(home, '.gemini', 'config', 'skills'),
    join(home, '.gemini', 'antigravity', 'skills'),
    join(home, '.gemini', 'antigravity', 'builtin', 'skills'),
    join(home, '.agents', 'skills'),
    join(home, '.claude', 'skills'),
    join(home, '.codex', 'skills'),
    join(home, '.muse', 'skills')
  ]
}

async function searchedFolders(cwd: string): Promise<string[]> {
  const folders: string[] = []
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    folders.push(dir)
    if (await access(join(dir, '.git')).then(() => true, () => false)) return folders
    if (dirname(dir) === dir) return [resolve(cwd)]
  }
}

async function skillAt(
  path: string,
  entry: string,
  scope: 'repo' | 'user',
  plugin?: string
): Promise<EngineSkill | undefined> {
  const text = await readFile(path, 'utf8').catch(() => undefined)
  if (text === undefined || frontmatterField(text, 'description') === undefined) return undefined
  const name = frontmatterField(text, 'name') || entry
  return {
    name,
    description: skillDescription(text),
    scope,
    path,
    enabled: true,
    ...(plugin ? { plugin } : {}),
    readOnly: true
  }
}

async function skillsIn(dir: string, scope: 'repo' | 'user', plugin?: string): Promise<EngineSkill[]> {
  const entries = (await readdir(dir).catch((): string[] => [])).sort()
  const skills = await Promise.all(entries.map((entry) => skillAt(join(dir, entry, 'SKILL.md'), entry, scope, plugin)))
  return skills.filter((s) => s !== undefined)
}

async function pluginSkillsIn(pluginsRoot: string): Promise<EngineSkill[]> {
  const plugins = (await readdir(pluginsRoot).catch((): string[] => [])).sort()
  const batches = await Promise.all(
    plugins.map(async (pluginName) => {
      const skillsDir = join(pluginsRoot, pluginName, 'skills')
      const [direct, nested] = await Promise.all([
        skillAt(join(skillsDir, 'SKILL.md'), pluginName, 'user', pluginName),
        skillsIn(skillsDir, 'user', pluginName)
      ])
      return direct ? [direct, ...nested] : nested
    })
  )
  return batches.flat()
}

export async function workspaceSkills(cwd: string, home: string = homedir()): Promise<EngineSkill[]> {
  const repoDirs = (await searchedFolders(cwd)).flatMap((folder) => SKILL_ROOTS.map((root) => join(folder, root)))
  const userDirs = userSkillRoots(home)
  const [repoList, userList, pluginList] = await Promise.all([
    Promise.all(repoDirs.map((d) => skillsIn(d, 'repo'))).then((a) => a.flat()),
    Promise.all(userDirs.map((d) => skillsIn(d, 'user'))).then((a) => a.flat()),
    pluginSkillsIn(join(home, '.gemini', 'config', 'plugins'))
  ])
  const byName = new Map<string, EngineSkill>()
  for (const skill of [...repoList, ...userList, ...pluginList]) {
    if (!byName.has(skill.name)) byName.set(skill.name, skill)
  }
  return [...byName.values()]
}
