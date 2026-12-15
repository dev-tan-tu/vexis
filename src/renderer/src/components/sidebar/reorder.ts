// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ProjectId, Session, SessionId } from '@shared/protocol'

export const SESSION_MIME = 'application/x-ccc-session'
export const GROUP_MIME = 'application/x-ccc-group'

let dragFrom: ProjectId | null = null

export const MAIN_CHECKOUT = ''
let dragPlace: string | null = null

export function startSessionDrag(e: React.DragEvent, session: Session, place: string): void {
  e.dataTransfer.setData(SESSION_MIME, JSON.stringify({ id: session.id, from: session.projectId }))
  e.dataTransfer.effectAllowed = 'move'
  dragFrom = session.projectId
  dragPlace = place
}

export function endSessionDrag(): void {
  dragFrom = null
  dragPlace = null
}

export const ownSessionDrag = (e: React.DragEvent, projectId: ProjectId, place = MAIN_CHECKOUT): boolean =>
  e.dataTransfer.types.includes(SESSION_MIME) && dragFrom === projectId && dragPlace === place

export const hasSessionDrag = (e: React.DragEvent): boolean => e.dataTransfer.types.includes(SESSION_MIME)

export function readDraggedSessionId(e: React.DragEvent): string | null {
  try {
    const raw = e.dataTransfer.getData(SESSION_MIME)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { id?: unknown }
    return typeof parsed.id === 'string' && parsed.id ? parsed.id : null
  } catch {
    return null
  }
}

const asList = <T>(x: T | readonly T[]): readonly T[] => (Array.isArray(x) ? (x as readonly T[]) : [x as T])

export function dropOrder(
  projSessions: Session[],
  drag: SessionId | readonly SessionId[],
  overId: SessionId,
  after: boolean
): SessionId[] {
  return dropGroupOrder(projSessions.map((s) => s.id), drag, overId, after) as SessionId[]
}

export function dropGroupOrder(ids: string[], drag: string | readonly string[], overId: string, after: boolean): string[] {
  const moving = asList(drag)
  const rest = ids.filter((id) => !moving.includes(id))
  const at = rest.indexOf(overId)
  rest.splice(after ? at + 1 : at, 0, ...moving)
  return rest
}

export function payloadFor(e: React.DragEvent): { id: SessionId; from: ProjectId } | null {
  try {
    return JSON.parse(e.dataTransfer.getData(SESSION_MIME))
  } catch {
    return null
  }
}

export function groupPayloadFor(e: React.DragEvent): { id: string; from: ProjectId } | null {
  try {
    return JSON.parse(e.dataTransfer.getData(GROUP_MIME))
  } catch {
    return null
  }
}
