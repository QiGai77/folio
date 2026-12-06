import Dexie, { type Table } from 'dexie'
import { nanoid } from 'nanoid'

export type PropType = 'title' | 'text' | 'number' | 'select' | 'multi' | 'status' | 'date' | 'checkbox' | 'url'
export type TagColor = 'gray' | 'blue' | 'green' | 'red' | 'yellow' | 'purple' | 'orange' | 'pink'
export interface PropOption { id: string; name: string; color: TagColor }
export interface PropDef { id: string; name: string; type: PropType; options?: PropOption[] }
export type ViewType = 'table' | 'board' | 'calendar' | 'gallery' | 'timeline' | 'list'
export interface FilterRule { propId: string; op: 'contains' | 'is' | 'isNot' | 'empty' | 'notEmpty' | 'checked' | 'unchecked' | 'before' | 'after' | 'gt' | 'lt'; value?: string }
export interface SortRule { propId: string; dir: 'asc' | 'desc' }
export interface DbView {
  id: string; name: string; type: ViewType
  groupBy?: string; dateProp?: string; endProp?: string
  filters: FilterRule[]; sorts: SortRule[]
  hidden?: string[]
}
export interface Schema { props: PropDef[]; views: DbView[] }

export interface Page {
  id: string
  parentId: string | null       // tree parent (page) ; null = root
  dbId: string | null           // if this page is a database row
  kind: 'page' | 'database'
  title: string
  icon: string                  // emoji or ''
  cover: string                 // data url / url / ''
  content: unknown              // tiptap JSON
  text: string                  // plain text (search / AI context)
  props: Record<string, unknown>// row values
  schema?: Schema               // when kind=database
  order: number
  favorite: 0 | 1
  createdAt: number
  updatedAt: number
  visitedAt: number
  deletedAt: number             // 0 = alive
  aiBy?: string                 // chat id when written by AI
  style?: { vars?: Record<string, string>; css?: string; at?: number } // per-page look (AI or user)
  html?: string                 // when a string, the page is a full-frame HTML page
  htmlPrev?: string             // html before the last AI change (one-step undo)
}
export interface Snapshot { id: string; pageId: string; at: number; title: string; content: unknown }
export interface Chat { id: string; title: string; modelId: string; createdAt: number; updatedAt: number; pageId?: string }
export interface Step { name: string; label: string; status: 'run' | 'done' | 'error'; detail?: string; pageId?: string }
export interface Msg { id: string; chatId: string; role: 'user' | 'assistant' | 'system'; content: string; reasoning?: string; contextPages?: string[]; secs?: number; createdAt: number; error?: string; steps?: Step[]; skillId?: string; workflowId?: string; voice?: boolean }
export interface Skill { id: string; name: string; icon: string; desc: string; prompt: string; tools: ToolGroup[]; builtin?: boolean; order: number }
export type ToolGroup = 'read' | 'page' | 'database' | 'style'
export interface Workflow { id: string; name: string; desc: string; steps: string[]; builtin?: boolean; order: number }
export interface ModelCfg { id: string; name: string; provider: string; baseUrl: string; model: string; apiKey: string; thinking: boolean; builtin?: boolean; order: number }
export interface KV { key: string; value: unknown }

class FolioDB extends Dexie {
  pages!: Table<Page, string>
  snapshots!: Table<Snapshot, string>
  chats!: Table<Chat, string>
  msgs!: Table<Msg, string>
  models!: Table<ModelCfg, string>
  kv!: Table<KV, string>
  skills!: Table<Skill, string>
  workflows!: Table<Workflow, string>
  constructor() {
    super('folio')
    this.version(1).stores({
      pages: 'id, parentId, dbId, kind, updatedAt, visitedAt, deletedAt, favorite',
      snapshots: 'id, pageId, at',
      chats: 'id, updatedAt',
      msgs: 'id, chatId, createdAt',
      models: 'id, order',
      kv: 'key',
    })
    this.version(2).stores({ skills: 'id, order', workflows: 'id, order', chats: 'id, updatedAt, pageId' })
  }
}
export const db = new FolioDB()
export const uid = () => nanoid(12)

export async function getKV<T>(key: string, fallback: T): Promise<T> {
  const r = await db.kv.get(key)
  return (r?.value as T) ?? fallback
}
export const setKV = (key: string, value: unknown) => db.kv.put({ key, value })

const now = () => Date.now()

export function blankPage(p: Partial<Page> = {}): Page {
  const t = now()
  return {
    id: uid(), parentId: null, dbId: null, kind: 'page', title: '', icon: '', cover: '',
    content: null, text: '', props: {}, order: t, favorite: 0, createdAt: t, updatedAt: t, visitedAt: t, deletedAt: 0, ...p,
  }
}

export async function createPage(p: Partial<Page> = {}) {
  const page = blankPage(p)
  await db.pages.add(page)
  return page
}

export function defaultSchema(): Schema {
  const title: PropDef = { id: 'title', name: '名称', type: 'title' }
  const status: PropDef = {
    id: uid(), name: '状态', type: 'status', options: [
      { id: uid(), name: '未开始', color: 'gray' }, { id: uid(), name: '进行中', color: 'blue' }, { id: uid(), name: '已完成', color: 'green' },
    ],
  }
  const date: PropDef = { id: uid(), name: '日期', type: 'date' }
  return {
    props: [title, status, date],
    views: [{ id: uid(), name: '表格', type: 'table', filters: [], sorts: [] }],
  }
}

export async function createDatabase(p: Partial<Page> = {}) {
  return createPage({ kind: 'database', schema: defaultSchema(), icon: '', ...p })
}

export async function updatePage(id: string, patch: Partial<Page>) {
  await db.pages.update(id, { ...patch, updatedAt: now() })
}

/** collects id + all descendants (tree children and db rows) */
export async function descendants(id: string): Promise<string[]> {
  const out = [id]
  for (let i = 0; i < out.length; i++) {
    const kids = await db.pages.where('parentId').equals(out[i]).primaryKeys()
    const rows = await db.pages.where('dbId').equals(out[i]).primaryKeys()
    out.push(...kids, ...rows)
  }
  return out
}
export async function trashPage(id: string) {
  const ids = await descendants(id); const t = now()
  await db.pages.bulkUpdate(ids.map(k => ({ key: k, changes: { deletedAt: t } })))
}
export async function restorePage(id: string) {
  const ids = await descendants(id)
  await db.pages.bulkUpdate(ids.map(k => ({ key: k, changes: { deletedAt: 0 } })))
  const p = await db.pages.get(id)
  if (p?.parentId) { const par = await db.pages.get(p.parentId); if (!par || par.deletedAt) await db.pages.update(id, { parentId: null }) }
}
export async function destroyPage(id: string) {
  const ids = await descendants(id)
  await db.transaction('rw', db.pages, db.snapshots, async () => {
    await db.pages.bulkDelete(ids)
    await db.snapshots.where('pageId').anyOf(ids).delete()
  })
}
export async function duplicatePage(id: string) {
  const src = await db.pages.get(id); if (!src) return
  const copy = blankPage({ ...src, id: uid(), title: (src.title || '无标题') + ' 副本', createdAt: now(), updatedAt: now(), order: src.order + 1, favorite: 0 })
  await db.pages.add(copy)
  if (src.kind === 'database') {
    const rows = await db.pages.where('dbId').equals(id).toArray()
    await db.pages.bulkAdd(rows.map(r => ({ ...r, id: uid(), dbId: copy.id })))
  }
  return copy
}

export async function snapshot(pageId: string) {
  const p = await db.pages.get(pageId); if (!p) return
  const last = await db.snapshots.where('pageId').equals(pageId).reverse().sortBy('at')
  const prev = last[0]
  if (prev && now() - prev.at < 5 * 60 * 1000) {
    await db.snapshots.update(prev.id, { at: now(), title: p.title, content: p.content })
  } else {
    await db.snapshots.add({ id: uid(), pageId, at: now(), title: p.title, content: p.content })
  }
  // keep 50 per page
  const all = await db.snapshots.where('pageId').equals(pageId).sortBy('at')
  if (all.length > 50) await db.snapshots.bulkDelete(all.slice(0, all.length - 50).map(s => s.id))
}

export const DEFAULT_MODEL: ModelCfg = {
  id: 'deepseek-flash', name: 'DeepSeek V4.1 Flash', provider: 'deepseek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash',
  apiKey: '', thinking: true, builtin: true, order: 0,
}
export async function ensureDefaults() {
  if (!(await db.models.get(DEFAULT_MODEL.id))) await db.models.put(DEFAULT_MODEL)
}
