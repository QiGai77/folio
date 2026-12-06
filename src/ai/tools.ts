import { db, uid, setKV, createPage, createDatabase, updatePage, snapshot, type Page, type PropDef, type PropType, type TagColor, type ToolGroup } from '../db'
import { nodeToMarkdown, plainFromMarkdown } from '../lib/markdown'
import { mdToDoc } from '../lib/append'
import { flushPage, emitAiEdit } from './bus'
import { THEME_VARS, cleanVars, cleanCss, getTheme, setTheme, htmlText, type Look } from '../lib/theme'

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
  get_theme: {
    group: 'style', label: () => '查看当前主题',
    def: { type: 'function', function: { name: 'get_theme', description: '读取 App 当前的自定义主题（CSS 变量和自定义 CSS）。修改主题前先读一下，在它的基础上改。', parameters: S({}) } },
  },
  set_theme: {
    group: 'style', label: a => a.reset ? '恢复默认主题' : `修改主题${a.name ? '「' + a.name + '」' : ''}`,
    def: {
      type: 'function', function: {
        name: 'set_theme',
        description: '修改整个 App 的外观（立即生效，用户可在「我的 → 外观」恢复默认）。优先改 CSS 变量：' + THEME_VARS.map(([k, d]) => `${k}（${d}）`).join('、') + '。变量不够用时再写 css（普通 CSS，作用于整个 App；常用类名：.prose 正文、.page-title 页面标题、.prose h1/h2/h3、.prose blockquote、.codeb 代码块、.glass 玻璃控件、.tabbar 底栏、.home-head 首页顶栏）。默认是 Notion 浅色：--bg #FFFFFF，--tx #37352F，--blue #2383E2。做暗色主题时同时改 --bg --bg2 --hov --div --tx --tx2 --tx3，并在 css 里把 .glass 背景改暗。',
        parameters: S({
          vars: { type: 'object', description: '要设置的 CSS 变量，如 {"--blue":"#3F9A86","--bg":"#F5F9F7"}' },
          css: str('额外 CSS，可省略'),
          name: str('主题名，可省略'),
          merge: { type: 'boolean', description: '默认 true：在当前主题上叠加；false：完全替换' },
          reset: { type: 'boolean', description: 'true 时恢复默认主题，忽略其他参数' },
        }),
      },
    },
  },
  set_page_style: {
    group: 'style', label: a => a.reset ? `恢复《${a._title || '页面'}》默认样式` : `修改《${a._title || '页面'}》的样式`,
    def: {
      type: 'function', function: {
        name: 'set_page_style',
        description: '只修改某一个页面的外观（背景、字体、字号、标题样式、页边距等），不影响其他页面。vars 同 set_theme 的 CSS 变量；css 会自动限定在这一页里，直接写 h1 { ... }、.prose p { ... }、blockquote { ... } 即可，写不带选择器的声明（如 background: #FFF8E7;）作用于整页。',
        parameters: S({ page_id: str('页面 id'), vars: { type: 'object' }, css: str('CSS，可省略'), merge: { type: 'boolean', description: '默认 true' }, reset: { type: 'boolean' } }, ['page_id']),
      },
    },
  },
  create_html_page: {
    group: 'page', label: a => `新建 HTML 页面《${a.title || '无标题'}》`,
    def: {
      type: 'function', function: {
        name: 'create_html_page',
        description: '新建一个「整页 HTML」页面：整页就是一个前端网页，用全屏沙箱渲染，可以有 CSS、JavaScript、canvas、交互、动画（例如交互式演示、模拟器、计算器、小游戏、可视化）。写完整的 HTML 文档，所有 CSS/JS 内联；可以用 https://cdn.jsdelivr.net 上的库。页面不能读写用户笔记，也不能用 localStorage。顶部留 64px 给悬浮的返回按钮，手机竖屏宽度 390px 左右，要做响应式。',
        parameters: S({ title: str('标题'), html: str('完整 HTML'), parent_id: str('父页面 id，可省略'), icon: str('emoji，可省略') }, ['title', 'html']),
      },
    },
  },
  set_page_html: {
    group: 'page', label: a => `改写《${a._title || '页面'}》的 HTML`,
    def: {
      type: 'function', function: {
        name: 'set_page_html',
        description: '替换一个整页 HTML 页面的全部源码（先 read_page 看现有源码，改完给出完整新 HTML）。对普通页面调用会把它变成整页 HTML 页面（原来的块内容保留，可以在菜单里转回）。',
        parameters: S({ page_id: str('页面 id'), html: str('完整 HTML') }, ['page_id', 'html']),
      },
    },
  }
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
        const lines = hit.map(p => `- ${p.kind === 'database' ? '[数据库] ' : typeof p.html === 'string' ? '[HTML 页面] ' : ''}${p.title || '无标题'}  id=${p.id}${p.parentId && byId.get(p.parentId) ? `  （在《${byId.get(p.parentId)!.title || '无标题'}》下）` : ''}`)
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
        const styleNote = p.style && (p.style.css || p.style.vars) ? `\n本页自定义样式：vars=${JSON.stringify(p.style.vars || {})} css=${JSON.stringify(p.style.css || '')}` : ''
        if (typeof p.html === 'string') return { ok: true, label, pageId: p.id, text: `整页 HTML 页面《${p.title || '无标题'}》 id=${p.id}。要修改请用 set_page_html 给出完整新源码。源码：\n${p.html.slice(0, 60000)}` }
        const blocks = docOf(p).content.filter(n => !isEmptyPara(n))
        const out: string[] = []
        for (let i = 0; i < blocks.length; i++) out.push(`[${i}] ${(await nodeToMarkdown(blocks[i])).slice(0, 4000)}`)
        return { ok: true, label, pageId: p.id, text: `页面《${p.title || '无标题'}》 id=${p.id}${styleNote}\n${out.join('\n\n') || '（正文为空）'}` }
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
        if (typeof p.html === 'string') throw new Error('这是整页 HTML 页面，请用 set_page_html。')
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

      case 'get_theme': {
        const th = await getTheme()
        return { ok: true, label: meta.label(args), text: th ? `当前主题${th.name ? '「' + th.name + '」' : ''}：vars=${JSON.stringify(th.vars || {})}\ncss=${JSON.stringify(th.css || '')}` : '当前是默认主题（Notion 浅色），没有自定义。' }
      }
      case 'set_theme': {
        await confirmWrite(ctx, args.reset ? 'AI 想恢复默认主题' : 'AI 想修改 App 的主题')
        const cur = await getTheme()
        await setKV('theme.prev', cur)
        if (args.reset) { await setTheme(null); return { ok: true, label: meta.label(args), text: '已恢复默认主题。' } }
        const merge = args.merge !== false
        const vars = { ...(merge ? cur?.vars : {}), ...cleanVars(args.vars) }
        const css = args.css != null ? cleanCss(args.css) : merge ? cur?.css || '' : ''
        const next: Look = { name: args.name ? String(args.name).slice(0, 30) : cur?.name, vars, css, at: Date.now() }
        await setTheme(next)
        return { ok: true, label: meta.label(args), text: `主题已生效。变量：${Object.keys(vars).join('、') || '无'}；自定义 CSS ${css.length} 字符。用户可以在「我的 → 外观」撤销或恢复默认。` }
      }
      case 'set_page_style': {
        const p = await getAlive(args.page_id)
        await confirmWrite(ctx, `AI 想修改《${p.title || '无标题'}》的样式`)
        const label = meta.label({ ...args, _title: p.title })
        if (args.reset) { await db.pages.update(p.id, { style: undefined }); return { ok: true, label, pageId: p.id, text: '已恢复这一页的默认样式。' } }
        const merge = args.merge !== false
        const style = { vars: { ...(merge ? p.style?.vars : {}), ...cleanVars(args.vars) }, css: args.css != null ? cleanCss(args.css) : merge ? p.style?.css || '' : '', at: Date.now() }
        await db.pages.update(p.id, { style })
        return { ok: true, label, pageId: p.id, text: '这一页的样式已生效。' }
      }
      case 'create_html_page': {
        await confirmWrite(ctx, `AI 想新建 HTML 页面《${args.title || '无标题'}》`)
        const html = String(args.html || '')
        if (!html.trim()) throw new Error('html 为空。')
        const parent = args.parent_id ? await db.pages.get(String(args.parent_id)) : null
        const p = await createPage({ title: String(args.title || '无标题'), icon: typeof args.icon === 'string' ? [...args.icon][0] || '' : '', parentId: parent && !parent.deletedAt && parent.kind === 'page' ? parent.id : null, html, text: htmlText(html), aiBy: ctx.chatId })
        return { ok: true, label: meta.label(args), pageId: p.id, text: `已新建 HTML 页面，id=${p.id}` }
      }
      case 'set_page_html': {
        const p = await getAlive(args.page_id)
        if (p.kind !== 'page') throw new Error('数据库不能改成 HTML 页面。')
        const html = String(args.html || '')
        if (!html.trim()) throw new Error('html 为空。')
        await confirmWrite(ctx, typeof p.html === 'string' ? `AI 想改写《${p.title || '无标题'}》的 HTML` : `AI 想把《${p.title || '无标题'}》变成整页 HTML 页面`)
        await flushPage(p.id)
        await updatePage(p.id, { html, htmlPrev: typeof p.html === 'string' ? p.html : '', text: htmlText(html), aiBy: ctx.chatId })
        return { ok: true, label: meta.label({ ...args, _title: p.title }), pageId: p.id, text: '已更新，页面会立即重新渲染。用户可以在页面菜单里撤销这次修改。' }
      }
    }
    return { ok: false, label: name, text: '未实现' }
  } catch (e) {
    return { ok: false, label: meta.label(args), text: '出错：' + (e as Error).message }
  }
}
