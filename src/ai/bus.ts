/** Coordination between the AI agent and open page editors. */
export interface AiEdit { pageId: string; prev: unknown; prevText: string; changed: number[]; at: number; chatId: string }

type Flusher = () => Promise<void>
type Listener = (e: AiEdit) => void

const flushers = new Map<string, Flusher>()
const listeners = new Set<Listener>()
const last = new Map<string, AiEdit>()

export function registerFlusher(pageId: string, f: Flusher) {
  flushers.set(pageId, f)
  return () => { if (flushers.get(pageId) === f) flushers.delete(pageId) }
}
export async function flushPage(pageId: string) { await flushers.get(pageId)?.() }

export function onAiEdit(l: Listener) { listeners.add(l); return () => { listeners.delete(l) } }
export function emitAiEdit(e: AiEdit) {
  const prev = last.get(e.pageId)
  // keep the oldest "prev" while edits stack within one minute, so undo goes back to before the AI started
  if (prev && e.at - prev.at < 60_000) e = { ...e, prev: prev.prev, prevText: prev.prevText, changed: [...new Set([...prev.changed, ...e.changed])] }
  last.set(e.pageId, e)
  listeners.forEach(l => l(e))
}
export const lastAiEdit = (pageId: string) => last.get(pageId)
export const clearAiEdit = (pageId: string) => { last.delete(pageId); listeners.forEach(l => l({ pageId, prev: null, prevText: '', changed: [], at: 0, chatId: '' })) }
