import { db, uid, createPage, createDatabase, updatePage, snapshot, type Page, type PropDef, type PropType, type TagColor, type ToolGroup } from '../db'
import { nodeToMarkdown, plainFromMarkdown } from '../lib/markdown'
import { mdToDoc } from '../lib/append'
import { flushPage, emitAiEdit } from './bus'

export interface ToolDef { type: 'function'; function: { name: string; description: string; parameters: Record<string, unknown> } }
export interface ToolCtx { chatId: string; confirm?: (msg: string) => Promise<boolean>; allowWrite: boolean }
export interface ToolResult { ok: boolean; text: string; label: string; pageId?: string }

const S = (props: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties: props, required })
const str = (description: string) => ({ type: 'string', description })

export const TOOL_DEFS: Record<string, { group: ToolGroup; def: ToolDef; label: (a: any) => string }> = {
  list_pages: {
    group: 'read', label: a => a.query ? `搜索页面「${a.query}」` : '查看页面列表',
    def: { type: 'function', function: { name: 'list_pages', description: '列出或搜索用户工作空间里的页面和数据库（标题、id、类型）。不知道页面 id 时先调用它。', parameters: S({ query: str('标题或正文里的关键词，可省略') }) } },
  },
  read_page: {
    group: 'read', label: a => `读取《${a._title || '页面'}》`,
    def: { type: 'function', function: { name: 'read_page', description: '读取一个页面。普通页面返回编号的顶层块（[0]、[1]…，Markdown 格式），编辑时用这些编号；数据库返回属性定义和所有行。', parameters: S({ page_id: str('页面 id') }, ['page_id']) } },
  },
  create_page: {
    group: 'page', label: a => `新建页面《${a.title || '无标题'}》`,
    def: { type: 'function', function: { name: 'create_page', description: '新建一个页面，正文用 Markdown（支持 $公式$、$$独立公式$$、```mindmap 思维导图、```mermaid 流程图、```plot 函数图、- [ ] 待办）。', parameters: S({ title: str('标题'), markdown: str('正文 Markdown'), parent_id: str('父页面 id，可省略'), icon: str('一个 emoji，可省略') }, ['title', 'markdown']) } },
  },
  edit_page: {
    group: 'page', label: a => `修改《${a._title || '页面'}》${Array.isArray(a.ops) ? ` · ${a.ops.length} 处` : ''}`,
    def: {
      type: 'function', function: {
        name: 'edit_page', description: '直接修改一个普通页面的正文。先用 read_page 拿到块编号。ops 按顺序执行，编号都指 read_page 时的原始编号。没提到的块保持不变。',
        parameters: S({
          page_id: str('页面 id'),
          ops: {
            type: 'array', items: S({
              action: { type: 'string', enum: ['replace', 'insert_after', 'insert_before', 'delete', 'append'], description: 'append 加到末尾，不需要 index' },
              index: { type: 'integer', description: '块编号' },
              markdown: str('新内容（Markdown），可以是多个块'),
            }, ['action']),
          },
        }, ['page_id', 'ops']),
      },
    },
  },
  create_database: {
    group: 'database', label: a => `新建数据库《${a.title || '无标题'}》`,
    def: {
      type: 'function', function: {
        name: 'create_database', description: '新建一个数据库（表格）。第一列「名称」自动存在，不要重复定义。',
        parameters: S({
          title: str('数据库标题'), parent_id: str('父页面 id，可省略'), icon: str('emoji，可省略'),
          properties: { type: 'array', items: S({ name: str('属性名'), type: { type: 'string', enum: ['text', 'number', 'select', 'multi', 'status', 'date', 'checkbox', 'url'] }, options: { type: 'array', items: { type: 'string' }, description: '单选/多选/状态的选项' } }, ['name', 'type']) },
        }, ['title', 'properties']),
      },
    },
  },
  add_database_rows: {
    group: 'database', label: a => `写入数据库《${a._title || '数据库'}》${Array.isArray(a.rows) ? ` · ${a.rows.length} 行` : ''}`,
    def: {
      type: 'function', function: {
        name: 'add_database_rows', description: '往数据库里加行。每行是一个对象：键是属性名（「名称」是标题列），值是文本；单选/状态填选项名，多选填数组，日期填 YYYY-MM-DD，复选框填 true/false。可选键 body 是这一行自己页面里的正文 Markdown（例如答案和解析）。',
        parameters: S({ database_id: str('数据库 id'), rows: { type: 'array', items: { type: 'object' } } }, ['database_id', 'rows']),
      },
    },
  },
  update_database_row: {
    group: 'database', label: () => '更新数据库行',
    def: { type: 'function', function: { name: 'update_database_row', description: '修改数据库里的一行，values 的写法同 add_database_rows。', parameters: S({ row_id: str('行 id（read_page 返回）'), values: { type: 'object' } }, ['row_id', 'values']) } },
  },
}

export function toolsFor(groups: ToolGroup[], allowWrite: boolean): ToolDef[] {
  return Object.values(TOOL_DEFS).filter(t => groups.includes(t.group) && (t.group === 'read' || allowWrite)).map(t => t.def)
}

/* ------------------------------ helpers ------------------------------ */
type Doc = { type: 'doc'; content: any[] }
const docOf = (p: Page): Doc => (p.content && typeof p.content === 'object' ? p.content : { type: 'doc', content: [] }) as Doc
const isEmptyPara = (n: any) => n?.type === 'paragraph' && !n.content?.length

async function getAlive(id: string) {
  const p = await db.pages.get(String(id || ''))
  if (!p || p.deletedAt) throw new Error(`找不到页面 ${id}，先用 list_pages 查一下 id。`)
  return p
}
const COLORS: TagColor[] = ['blue', 'green', 'orange', 'purple', 'pink', 'yellow', 'red', 'gray']

function textOfDoc(d: Doc): string {
  const walk = (n: any): string => n.text ? n.text : n.type === 'inlineMath' || n.type === 'blockMath' ? (n.attrs?.latex || '') : (n.content || []).map(walk).join(n.type === 'doc' ? '\n' : '')
  return walk(d)
}

async function coerce(dbp: Page, key: string, raw: unknown): Promise<{ prop?: PropDef; value: unknown }> {
  const schema = dbp.schema!
  const k = key.trim()
  const prop = k === 'title' || k === '标题' ? schema.props.find(p => p.type === 'title') : schema.props.find(p => p.name === k) || schema.props.find(p => p.name.toLowerCase() === k.toLowerCase())
  if (!prop) return { value: undefined }
  const opt = (name: string) => {
    const n = String(name).trim(); if (!n) return null
    let o = prop.options?.find(x => x.name === n)
    if (!o) { o = { id: uid(), name: n, color: COLORS[(prop.options?.length || 0) % COLORS.length] }; prop.options = [...(prop.options || []), o] }
    return o.id
  }
  switch (prop.type) {
    case 'title': case 'text': case 'url': return { prop, value: raw == null ? '' : String(raw) }
    case 'number': { const v = Number(raw); return { prop, value: isFinite(v) ? v : null } }
    case 'checkbox': return { prop, value: raw === true || raw === 'true' || raw === '是' || raw === 1 }
    case 'date': { const m = String(raw || '').match(/\d{4}-\d{2}-\d{2}/); return { prop, value: m ? m[0] : null } }
    case 'select': case 'status': return { prop, value: opt(String(raw ?? '')) }
    case 'multi': return { prop, value: (Array.isArray(raw) ? raw : String(raw || '').split(/[,，、]/)).map(x => opt(String(x))).filter(Boolean) }
  }
  return { prop, value: raw }
}

async function confirmWrite(ctx: ToolCtx, msg: string) {
  if (!ctx.allowWrite) throw new Error('用户关闭了「允许 AI 修改笔记」，不能写入。把内容直接写在回答里。')
  if (ctx.confirm && !(await ctx.confirm(msg))) throw new Error('用户拒绝了这次修改。不要再尝试写入，直接在回答里给出内容。')
}

/* ------------------------------ executor ------------------------------ */
export async function runTool(name: string, args: any, ctx: ToolCtx): Promise<ToolResult> {
  const meta = TOOL_DEFS[name]
  if (!meta) return { ok: false, text: `没有名为 ${name} 的工具。`, label: name }
  try {
    switch (name) {
      case 'list_pages': {
        const q = String(args.query || '').trim().toLowerCase()
        const all = await db.pages.filter(p => !p.deletedAt && !p.dbId).toArray()
        const hit = (q ? all.filter(p => (p.title || '').toLowerCase().includes(q) || (p.text || '').toLowerCase().includes(q)) : all)
          .sort((a, b) => b.visitedAt - a.visitedAt).slice(0, 40)
        const byId = new Map(all.map(p => [p.id, p]))
        const lines = hit.map(p => `- ${p.kind === 'database' ? '[数据库] ' : ''}${p.title || '无标题'}  id=${p.id}${p.parentId && byId.get(p.parentId) ? `  （在《${byId.get(p.parentId)!.title || '无标题'}》下）` : ''}`)
        return { ok: true, label: meta.label(args), text: lines.length ? lines.join('\n') : '没有找到匹配的页面。' }
      }
      case 'read_page': {
        await flushPage(String(args.page_id))
        const p = await getAlive(args.page_id)
        const label = meta.label({ _title: p.title })
        if (p.kind === 'database') {
          const rows = await db.pages.where('dbId').equals(p.id).filter(r => !r.deletedAt).toArray()
          const props = p.schema?.props || []
          const desc = props.map(pr => `- ${pr.name}（${pr.type}${pr.options?.length ? '：' + pr.options.map(o => o.name).join('/') : ''}）`).join('\n')
          const val = (r: Page, pr: PropDef) => {
            if (pr.type === 'title') return r.title
            const v = r.props?.[pr.id]; if (v == null || v === '') return ''
            if (pr.type === 'select' || pr.type === 'status') return pr.options?.find(o => o.id === v)?.name || ''
            if (pr.type === 'multi') return (v as string[]).map(id => pr.options?.find(o => o.id === id)?.name).filter(Boolean).join('、')
            return String(v)
          }
          const body = rows.slice(0, 200).map(r => `- id=${r.id} ` + props.map(pr => `${pr.name}: ${val(r, pr)}`).join(' | ')).join('\n')
          return { ok: true, label, pageId: p.id, text: `数据库《${p.title}》 id=${p.id}\n属性：\n${desc}\n共 ${rows.length} 行：\n${body || '（空）'}` }
        }
        const blocks = docOf(p).content.filter(n => !isEmptyPara(n))
        const out: string[] = []
        for (let i = 0; i < blocks.length; i++) out.push(`[${i}] ${(await nodeToMarkdown(blocks[i])).slice(0, 4000)}`)
        return { ok: true, label, pageId: p.id, text: `页面《${p.title || '无标题'}》 id=${p.id}\n${out.join('\n\n') || '（正文为空）'}` }
      }
      case 'create_page': {
        await confirmWrite(ctx, `AI 想新建页面《${args.title || '无标题'}》`)
        const parent = args.parent_id ? await db.pages.get(String(args.parent_id)) : null
        const md = String(args.markdown || '')
        const p = await createPage({ title: String(args.title || '无标题'), icon: typeof args.icon === 'string' ? [...args.icon][0] || '' : '', parentId: parent && !parent.deletedAt && parent.kind === 'page' ? parent.id : null, content: mdToDoc(md), text: plainFromMarkdown(md), aiBy: ctx.chatId })
        return { ok: true, label: meta.label(args), pageId: p.id, text: `已新建页面，id=${p.id}` }
      }
      case 'edit_page': {
        const id = String(args.page_id)
        await flushPage(id)
        const p = await getAlive(id)
        if (p.kind !== 'page') throw new Error('这是数据库，请用 add_database_rows / update_database_row。')
        const ops: any[] = Array.isArray(args.ops) ? args.ops : []
        if (!ops.length) throw new Error('ops 为空。')
        await confirmWrite(ctx, `AI 想修改《${p.title || '无标题'}》的 ${ops.length} 处`)
        const orig = docOf(p).content.filter(n => !isEmptyPara(n))
        // slot i holds the (possibly replaced) original block i, plus inserts before/after it
        const slots = orig.map(n => ({ before: [] as any[], node: n as any | null, after: [] as any[], changed: false }))
        const tail: any[] = []
        for (const op of ops) {
          const nodes = op.markdown != null ? mdToDoc(String(op.markdown)).content.filter((n: any) => !isEmptyPara(n)) : []
          if (op.action === 'append' || (op.index == null && op.action !== 'delete')) { tail.push(...nodes); continue }
          const i = Math.round(Number(op.index))
          if (!(i >= 0 && i < slots.length)) {
            if (op.action === 'insert_after' || op.action === 'replace') { tail.push(...nodes); continue }
            throw new Error(`块编号 ${op.index} 不存在（共 ${slots.length} 块）。`)
          }
          const s = slots[i]
          if (op.action === 'replace') { s.node = null; s.after = [...nodes, ...s.after]; s.changed = true }
          else if (op.action === 'delete') { s.node = null }
          else if (op.action === 'insert_before') s.before.push(...nodes)
          else if (op.action === 'insert_after') s.after.push(...nodes)
        }
        const content: any[] = []; const changed: number[] = []
        const push = (n: any, mark: boolean) => { if (mark) changed.push(content.length); content.push(n) }
        for (const s of slots) {
          s.before.forEach(n => push(n, true))
          if (s.node) push(s.node, false)
          s.after.forEach(n => push(n, true))
        }
        tail.forEach(n => push(n, true))
        if (!content.length) content.push({ type: 'paragraph' })
        const doc = { type: 'doc', content }
        await snapshot(id)
        await updatePage(id, { content: doc, text: textOfDoc(doc as Doc) })
        emitAiEdit({ pageId: id, prev: p.content, prevText: p.text, changed, at: Date.now(), chatId: ctx.chatId })
        return { ok: true, label: meta.label({ ...args, _title: p.title }), pageId: id, text: `已修改，页面现在有 ${content.length} 块。` }
      }
      case 'create_database': {
        await confirmWrite(ctx, `AI 想新建数据库《${args.title || '无标题'}》`)
        const parent = args.parent_id ? await db.pages.get(String(args.parent_id)) : null
        const d = await createDatabase({ title: String(args.title || '无标题'), icon: typeof args.icon === 'string' ? [...args.icon][0] || '' : '', parentId: parent && !parent.deletedAt && parent.kind === 'page' ? parent.id : null, aiBy: ctx.chatId })
        const schema = d.schema!
        const okTypes: PropType[] = ['text', 'number', 'select', 'multi', 'status', 'date', 'checkbox', 'url']
        const props: PropDef[] = [schema.props[0]]
        for (const pr of (Array.isArray(args.properties) ? args.properties : [])) {
          const name = String(pr.name || '').trim(); if (!name || name === '名称' || props.some(x => x.name === name)) continue
          const type: PropType = okTypes.includes(pr.type) ? pr.type : 'text'
          const def: PropDef = { id: uid(), name, type }
          if (['select', 'multi', 'status'].includes(type)) def.options = (Array.isArray(pr.options) ? pr.options : []).map((o: unknown, i: number) => ({ id: uid(), name: String(o), color: type === 'status' ? (['gray', 'blue', 'green'] as TagColor[])[i] || 'gray' : COLORS[i % COLORS.length] }))
          props.push(def)
        }
        await db.pages.update(d.id, { schema: { ...schema, props } })
        return { ok: true, label: meta.label(args), pageId: d.id, text: `已新建数据库，id=${d.id}。属性：${props.map(p => p.name).join('、')}` }
      }
      case 'add_database_rows': {
        const dbp = await getAlive(args.database_id)
        if (dbp.kind !== 'database' || !dbp.schema) throw new Error('这个 id 不是数据库。')
        const rows: any[] = Array.isArray(args.rows) ? args.rows : []
        if (!rows.length) throw new Error('rows 为空。')
        await confirmWrite(ctx, `AI 想往《${dbp.title || '数据库'}》写入 ${rows.length} 行`)
        const made: string[] = []; const skipped = new Set<string>()
        let order = Date.now()
        for (const row of rows) {
          const page: Partial<Page> = { dbId: dbp.id, props: {}, aiBy: ctx.chatId, order: order++ }
          for (const [k, v] of Object.entries(row || {})) {
            if (k === 'body') continue
            const { prop, value } = await coerce(dbp, k, v)
            if (!prop) { skipped.add(k); continue }
            if (prop.type === 'title') page.title = String(value || '')
            else (page.props as any)[prop.id] = value
          }
          if (row?.body) { const md = String(row.body); page.content = mdToDoc(md); page.text = plainFromMarkdown(md) }
          const p = await createPage(page); made.push(p.id)
        }
        await db.pages.update(dbp.id, { schema: dbp.schema, updatedAt: Date.now() })
        return { ok: true, label: meta.label({ ...args, _title: dbp.title }), pageId: dbp.id, text: `已写入 ${made.length} 行。${skipped.size ? `这些键不是数据库属性，已忽略：${[...skipped].join('、')}` : ''}` }
      }
      case 'update_database_row': {
        const r = await getAlive(args.row_id)
        const dbp = r.dbId ? await db.pages.get(r.dbId) : undefined
        if (!dbp?.schema) throw new Error('这不是数据库里的行。')
        await confirmWrite(ctx, `AI 想修改《${dbp.title}》里的「${r.title || '无标题'}」`)
        const patch: Partial<Page> = { props: { ...r.props }, aiBy: ctx.chatId }
        for (const [k, v] of Object.entries(args.values || {})) {
          if (k === 'body') { const md = String(v); patch.content = mdToDoc(md); patch.text = plainFromMarkdown(md); continue }
          const { prop, value } = await coerce(dbp, k, v)
          if (!prop) continue
          if (prop.type === 'title') patch.title = String(value || '')
          else (patch.props as any)[prop.id] = value
        }
        await updatePage(r.id, patch)
        await db.pages.update(dbp.id, { schema: dbp.schema })
        return { ok: true, label: meta.label(args), pageId: dbp.id, text: '已更新。' }
      }
    }
    return { ok: false, label: name, text: '未实现' }
  } catch (e) {
    return { ok: false, label: meta.label(args), text: '出错：' + (e as Error).message }
  }
}
