import { db, uid, type Msg, type ModelCfg, type Page, type Skill, type Step, type ToolGroup } from '../db'
import { streamChat, type ChatMsg } from './client'
import { runTool, toolsFor, TOOL_DEFS } from './tools'
import { readSettings } from '../lib/settings'

export const BASE_SYSTEM = `你是 Folio 笔记里的学习助手，帮用户学习工科课程，并且可以直接操作用户的笔记。
- 用简体中文回答，先给结论，再给推导或步骤。
- 数学公式用 LaTeX：行内用 $...$，独立公式用 $$...$$。代码放进带语言名的代码块。
- 用户附上的页面内容放在 <page> 标签里，回答时以它们为准；页面里没有的信息要明确说明。
- 不要编造教材页码、引用或数据。
- 你有工具可以读取、新建、修改页面和数据库。用户要求「放进」「写进」「改成」「整理到」时，直接调用工具去做，不要只把内容贴在回答里。做完后用一两句话说明改了哪里。
- 修改已有页面前先 read_page 拿到块编号；只改需要改的块。
- 用户想换 App 的配色、字体、风格时用 set_theme；只想改某一页的样子时用 set_page_style。
- 用户想要交互演示、动画、模拟器、计算器、小游戏或自己设计的网页时，用 create_html_page 做一个整页 HTML 页面；改已有的 HTML 页面用 set_page_html。
- 页面里的代码块可以直接运行或渲染：python、javascript、sql 可以运行（Python 支持 numpy、scipy、matplotlib，图会显示在代码块下面），html、svg、mermaid、latex 会渲染出预览。给用户写可运行的示例时用这些语言名。`

const VOICE_SYSTEM = `\n现在是语音对话：用户是说出来的，识别文字可能有同音错字，请按意思理解。回答要短，像说话一样，一般不超过三句，不要用 Markdown 列表和表格；需要改笔记时直接调用工具，改完只说一句改了什么。`

export interface AgentOpts {
  chatId: string
  model: ModelCfg
  history: Msg[]            // messages so far (user last)
  contextIds: string[]      // attached pages
  skill?: Skill
  extra?: string            // extra system instruction (workflow step)
  voice?: boolean
  currentPageId?: string
  confirm?: (msg: string) => Promise<boolean>
  signal: AbortSignal
  onStep?: (s: Step) => void
}

export async function buildContext(ids: string[]) {
  const pages = (await db.pages.bulkGet(ids)).filter(p => p && !p.deletedAt) as Page[]
  return pages.map(p => `<page id="${p.id}" title="${(p.title || '无标题').replace(/"/g, "'")}" kind="${p.kind}">\n${(p.text || '').slice(0, 16000)}\n</page>`).join('\n')
}

/** Runs one assistant turn (with tool calls) and streams it into a new assistant Msg. Returns its id. */
export async function runAgent(o: AgentOpts): Promise<string> {
  const s = await readSettings()
  const ctxIds = [...new Set([...(o.currentPageId ? [o.currentPageId] : []), ...o.contextIds])]
  const ctxText = await buildContext(ctxIds)
  const today = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })
  let sys = BASE_SYSTEM + `\n今天是 ${today}。`
  if (!s.aiWrite) sys += '\n用户关闭了「允许 AI 修改笔记」：不要调用写入类工具，把内容写在回答里。'
  if (o.currentPageId) {
    const cur = await db.pages.get(o.currentPageId)
    if (cur) sys += `\n用户此刻正在看《${cur.title || '无标题'}》（id=${cur.id}${cur.kind === 'database' ? '，是数据库' : ''}）。用户说「这页」「这里」指的就是它。`
  }
  if (o.skill) sys += `\n\n【当前技能：${o.skill.name}】\n${o.skill.prompt}`
  if (o.extra) sys += `\n${o.extra}`
  if (o.voice) sys += VOICE_SYSTEM
  if (ctxText) sys += '\n\n用户附上的页面：\n' + ctxText

  const groups: ToolGroup[] = o.skill ? o.skill.tools : ['read', 'page', 'database', 'style']
  let tools = toolsFor(groups.includes('read') ? groups : ['read', ...groups], s.aiWrite)

  const msgs: ChatMsg[] = [{ role: 'system', content: sys },
    ...o.history.filter(m => !m.error && (m.content || m.role === 'user')).map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }))]

  const aid = uid(); const t0 = Date.now()
  await db.msgs.add({ id: aid, chatId: o.chatId, role: 'assistant', content: '', reasoning: '', steps: [], createdAt: Date.now(), skillId: o.skill?.id, voice: o.voice })
  let content = '', reasoning = ''
  const steps: Step[] = []
  let last = 0
  const save = (force = false) => {
    if (!force && Date.now() - last < 60) return
    last = Date.now()
    return db.msgs.update(aid, { content, reasoning, steps: [...steps] })
  }
  try {
    for (let round = 0; round < 10; round++) {
      let out
      try {
        out = await streamChat(o.model, msgs, s.proxyUrl, ev => {
          content += ev.content || ''; reasoning += ev.reasoning || ''
          save()
        }, o.signal, tools)
      } catch (e: any) {
        // some OpenAI-compatible servers reject the tools field: retry once without tools
        if (e?.status === 400 && tools.length && /tool|function/i.test(e.message || '')) { tools = []; round--; continue }
        throw e
      }
      if (!out.toolCalls.length) break
      if (content && !content.endsWith('\n')) content += '\n\n'
      msgs.push({ role: 'assistant', content: out.content || '', tool_calls: out.toolCalls, ...(o.model.provider === 'deepseek' && out.reasoning ? { reasoning_content: out.reasoning } : {}) })
      for (const tc of out.toolCalls) {
        let args: any = {}
        try { args = JSON.parse(tc.function.arguments || '{}') } catch { /* keep empty */ }
        const meta = TOOL_DEFS[tc.function.name]
        const step: Step = { name: tc.function.name, label: meta ? meta.label(args) : tc.function.name, status: 'run' }
        steps.push(step); await save(true); o.onStep?.(step)
        const r = await runTool(tc.function.name, args, { chatId: o.chatId, confirm: s.aiConfirm ? o.confirm : undefined, allowWrite: s.aiWrite })
        step.status = r.ok ? 'done' : 'error'; step.label = r.label; step.pageId = r.pageId
        if (!r.ok) step.detail = r.text.replace(/^出错：/, '')
        await save(true); o.onStep?.(step)
        msgs.push({ role: 'tool', tool_call_id: tc.id, content: r.text.slice(0, 24000) })
      }
    }
    await db.msgs.update(aid, { content, reasoning, steps, secs: Math.round((Date.now() - t0) / 1000) })
  } catch (e) {
    if ((e as Error).name === 'AbortError') await db.msgs.update(aid, { content: content || (steps.length ? '' : '（已停止）'), reasoning, steps })
    else await db.msgs.update(aid, { content, reasoning, steps, error: (e as Error).message })
  } finally {
    await db.chats.update(o.chatId, { updatedAt: Date.now() })
  }
  return aid
}
