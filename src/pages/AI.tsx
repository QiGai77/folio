import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useParams } from 'react-router-dom'
import { List, NotePencil, Plus, SlidersHorizontal, CaretDown, ArrowUp, Stop, Copy, FilePlus, ArrowSquareIn, ArrowClockwise, X, Check, Brain, At, BookOpen, Palette, FileText, Trash, PencilSimple, Lightning } from '@phosphor-icons/react'
import { db, uid, ensureDefaults, type Msg, type ModelCfg, type Page } from '../db'
import { streamChat, type ChatMsg } from '../ai/client'
import { useSettings, setSetting } from '../lib/settings'
import { renderMarkdownSafe } from '../lib/markdown'
import { appendMarkdown, pageFromMarkdown } from '../lib/append'
import { Sheet, ActionSheet, useToast, useDialog, ago } from '../components/ui'
import { PageIcon } from './Home'
import dsLogo from '../assets/deepseek.svg'
import './ai.css'

export function ModelLogo({ m, size = 18 }: { m?: ModelCfg; size?: number }) {
  if (!m || m.provider === 'deepseek') return <img src={dsLogo} width={size} height={size} alt="" />
  return <span className="mlogo" style={{ width: size, height: size, fontSize: size * .55 }}>{(m.name || '?').slice(0, 1).toUpperCase()}</span>
}

function greeting(name: string) {
  const h = new Date().getHours()
  const g = h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 13 ? '中午好' : h < 18 ? '下午好' : '晚上好'
  return name ? `${g}，${name}` : g
}

const SYSTEM = `你是 Folio 笔记里的学习助手，帮用户学习工科课程。
- 用简体中文回答，先给结论，再给推导或步骤。
- 数学公式用 LaTeX：行内用 $...$，独立公式用 $$...$$。
- 用户附上的页面内容放在 <page> 标签里，回答时以它们为准；页面里没有的信息要明确说明。
- 不要编造教材页码、引用或数据。`

const CHIPS = [
  { icon: <BookOpen size={16} />, label: '讲解知识点', prompt: '请用直观的方式讲解这个知识点，并给一个例子：' },
  { icon: <NotePencil size={16} />, label: '出练习题', prompt: '根据我附上的页面，出 5 道由易到难的练习题，最后附答案和简要解析。' },
  { icon: <Palette size={16} />, label: '画个图', prompt: '把这个概念整理成思维导图大纲（第一行是中心主题，用两个空格缩进表示层级），放在 ```mindmap 代码块里：' },
  { icon: <FileText size={16} />, label: '总结页面', prompt: '把我附上的页面压缩成一页考前讲义：核心公式、结论、易错点。' },
]

export default function AI() {
  const { chatId } = useParams()
  const nav = useNavigate()
  const toast = useToast(); const dlg = useDialog()
  const s = useSettings()
  const [text, setText] = useState('')
  const [ctxPages, setCtxPages] = useState<string[]>([])
  const [busy, setBusy] = useState<AbortController | null>(null)
  const [drawer, setDrawer] = useState(false); const [picker, setPicker] = useState(false); const [tools, setTools] = useState(false); const [atOpen, setAtOpen] = useState(false)
  const [insert, setInsert] = useState<Msg | null>(null)
  const [chatMenu, setChatMenu] = useState<string | null>(null)
  const ta = useRef<HTMLTextAreaElement>(null)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => { ensureDefaults() }, [])
  const models = useLiveQuery(() => db.models.orderBy('order').toArray(), []) || []
  const chat = useLiveQuery(() => chatId ? db.chats.get(chatId) : undefined, [chatId])
  const msgs = useLiveQuery(() => chatId ? db.msgs.where('chatId').equals(chatId).sortBy('createdAt') : [], [chatId]) || []
  const chats = useLiveQuery(() => db.chats.orderBy('updatedAt').reverse().toArray(), []) || []
  const ctxObjs = useLiveQuery(() => db.pages.bulkGet(ctxPages), [ctxPages.join()]) || []
  const allPages = useLiveQuery(() => atOpen ? db.pages.orderBy('visitedAt').reverse().filter(p => !p.deletedAt).toArray() : [], [atOpen]) || []
  const model = models.find(m => m.id === (chat?.modelId || s.defaultModel)) || models[0]

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }) }, [msgs.length, msgs[msgs.length - 1]?.content.length])
  useEffect(() => { const el = ta.current; if (el) { el.style.height = 'auto'; el.style.height = Math.min(160, el.scrollHeight) + 'px' } }, [text])

  const run = async (cid: string, history: Msg[], contextIds: string[]) => {
    if (!model) return
    const pages = (await db.pages.bulkGet(contextIds)).filter(Boolean) as Page[]
    const ctxText = pages.map(p => `<page title="${(p.title || '无标题').replace(/"/g, "'")}">\n${(p.text || '').slice(0, 16000)}\n</page>`).join('\n')
    const today = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })
    const msgsOut: ChatMsg[] = [{ role: 'system', content: SYSTEM + `\n今天是 ${today}。` + (ctxText ? '\n\n用户附上的页面：\n' + ctxText : '') },
      ...history.filter(m => !m.error).map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }))]
    const aid = uid(); const t0 = Date.now()
    await db.msgs.add({ id: aid, chatId: cid, role: 'assistant', content: '', reasoning: '', createdAt: Date.now() })
    const ctl = new AbortController(); setBusy(ctl)
    let content = '', reasoning = '', last = 0
    try {
      await streamChat(model, msgsOut, s.proxyUrl, ev => {
        content += ev.content || ''; reasoning += ev.reasoning || ''
        if (Date.now() - last > 60) { last = Date.now(); db.msgs.update(aid, { content, reasoning }) }
      }, ctl.signal)
      await db.msgs.update(aid, { content, reasoning, secs: Math.round((Date.now() - t0) / 1000) })
    } catch (e) {
      if ((e as Error).name === 'AbortError') await db.msgs.update(aid, { content: content || '（已停止）', reasoning })
      else await db.msgs.update(aid, { content, reasoning, error: (e as Error).message })
    } finally {
      setBusy(null)
      await db.chats.update(cid, { updatedAt: Date.now() })
    }
  }

  const send = async (override?: string) => {
    const body = (override ?? text).trim()
    if (!body || busy || !model) return
    let cid = chatId
    if (!cid) {
      cid = uid()
      await db.chats.add({ id: cid, title: body.replace(/\s+/g, ' ').slice(0, 24), modelId: model.id, createdAt: Date.now(), updatedAt: Date.now() })
      nav(`/ai/${cid}`, { replace: true })
    }
    const um: Msg = { id: uid(), chatId: cid, role: 'user', content: body, contextPages: ctxPages, createdAt: Date.now() }
    await db.msgs.add(um)
    setText('')
    const all = [...(chatId ? msgs : []), um]
    const ctxIds = [...new Set(all.flatMap(m => m.role === 'user' ? m.contextPages || [] : []))]
    setCtxPages([])
    run(cid, all, ctxIds)
  }
  const regen = async (m: Msg) => {
    if (busy || !chatId) return
    const idx = msgs.findIndex(x => x.id === m.id)
    const hist = msgs.slice(0, idx)
    await db.msgs.bulkDelete(msgs.slice(idx).map(x => x.id))
    run(chatId, hist, [...new Set(hist.flatMap(x => x.role === 'user' ? x.contextPages || [] : []))])
  }
  const setModel = async (id: string) => {
    if (chatId) await db.chats.update(chatId, { modelId: id })
    else await setSetting('defaultModel', id)
    setPicker(false)
  }
  const toggleThinking = async () => { if (model) await db.models.update(model.id, { thinking: !model.thinking }) }
  const empty = !chatId || !msgs.length

  return (
    <div className="screen ai">
      <header className="ai-head pad">
        <button className="icon-btn" onClick={() => setDrawer(true)} aria-label="对话记录"><List size={24} color="var(--tx)" /></button>
        <span className="grow ellipsis ai-title">{!empty && chat ? chat.title : ''}</span>
        <button className="icon-btn" onClick={() => { busy?.abort(); setCtxPages([]); nav('/ai') }} aria-label="新对话"><NotePencil size={24} color="var(--tx)" /></button>
      </header>

      {empty ? (
        <div className="ai-hello">
          <h1 className="serif">{greeting(s.name)}</h1>
          <p className="serif faint">今天想弄懂哪一部分？</p>
        </div>
      ) : (
        <div className="ai-thread pad">
          {msgs.map(m => m.role === 'user' ? (
            <UserMsg key={m.id} m={m} />
          ) : (
            <AssistantMsg key={m.id} m={m} live={!!busy && m.id === msgs[msgs.length - 1]?.id}
              onCopy={() => { navigator.clipboard.writeText(m.content); toast('已复制') }}
              onInsert={() => setInsert(m)} onRegen={() => regen(m)} />
          ))}
          <div ref={bottom} style={{ height: 8 }} />
        </div>
      )}

      <div className="ai-dock">
        {empty && (
          <div className="chips">
            {CHIPS.map(c => <button key={c.label} className="chip" onClick={() => { setText(c.prompt); ta.current?.focus() }}>{c.icon}{c.label}</button>)}
          </div>
        )}
        <div className="composer glass">
          {!!ctxObjs.length && (
            <div className="ctx-row">
              {ctxObjs.map(p => p && <span key={p.id} className="ctx-chip"><PageIcon p={p} size={14} /><span className="ellipsis">{p.title || '无标题'}</span><button onClick={() => setCtxPages(ctxPages.filter(x => x !== p.id))} aria-label="移除"><X size={12} /></button></span>)}
            </div>
          )}
          <textarea ref={ta} rows={1} value={text} placeholder="问点什么，或 @ 一个页面" onChange={e => {
            const v = e.target.value
            if (v.endsWith('@') && !text.endsWith('@')) { setAtOpen(true); setText(v.slice(0, -1)); return }
            setText(v)
          }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer:fine)').matches) { e.preventDefault(); send() } }} />
          <div className="comp-row">
            <button className="cbtn" onClick={() => setAtOpen(true)} aria-label="附上页面"><Plus size={18} /></button>
            <button className={'cbtn' + (model?.thinking ? ' on' : '')} onClick={() => setTools(true)} aria-label="选项"><SlidersHorizontal size={18} /></button>
            <span className="grow" />
            <button className="model-btn" onClick={() => setPicker(true)}>
              <ModelLogo m={model} /><span className="ellipsis">{model?.name || '选择模型'}</span><CaretDown size={12} color="var(--tx2)" />
            </button>
            {busy
              ? <button className="send on" onClick={() => busy.abort()} aria-label="停止"><Stop size={16} weight="fill" /></button>
              : <button className={'send' + (text.trim() ? ' on' : '')} disabled={!text.trim()} onClick={() => send()} aria-label="发送"><ArrowUp size={20} weight="bold" /></button>}
          </div>
        </div>
      </div>

      {/* chat history drawer */}
      <Sheet open={drawer} onClose={() => setDrawer(false)} title="对话" full>
        <button className="menu-item" style={{ margin: '0 -20px', width: 'calc(100% + 40px)' }} onClick={() => { setDrawer(false); nav('/ai') }}><span className="mi-icon"><NotePencil size={20} /></span>新对话</button>
        <div className="menu">
          {chats.map(c => (
            <div key={c.id} className={'menu-item' + (c.id === chatId ? ' cur' : '')}>
              <button className="grow ellipsis" style={{ textAlign: 'left' }} onClick={() => { setDrawer(false); nav(`/ai/${c.id}`) }}>{c.title || '新对话'}</button>
              <span className="faint" style={{ fontSize: 12 }}>{ago(c.updatedAt)}</span>
              <button onClick={() => setChatMenu(c.id)} aria-label="更多"><PencilSimple size={16} color="var(--tx3)" /></button>
            </div>
          ))}
          {!chats.length && <div className="empty">还没有对话</div>}
        </div>
      </Sheet>
      <ActionSheet open={!!chatMenu} onClose={() => setChatMenu(null)} items={[
        { icon: <PencilSimple size={20} />, label: '重命名', onClick: async () => { const c = chats.find(x => x.id === chatMenu); const t = await dlg.prompt('对话名称', c?.title); if (t) db.chats.update(chatMenu!, { title: t }) } },
        { icon: <Trash size={20} />, label: '删除对话', danger: true, onClick: async () => { const id = chatMenu!; await db.msgs.where('chatId').equals(id).delete(); await db.chats.delete(id); if (id === chatId) nav('/ai') } },
      ]} />

      {/* model picker */}
      <Sheet open={picker} onClose={() => setPicker(false)} title="选择模型">
        <div className="menu">
          {models.map(m => (
            <button key={m.id} className="menu-item" onClick={() => setModel(m.id)}>
              <span className="mi-icon"><ModelLogo m={m} size={22} /></span>
              <span className="grow"><span style={{ display: 'block' }}>{m.name}</span><span className="faint" style={{ fontSize: 12 }}>{m.model || '未填写模型 ID'}{!m.apiKey && m.provider !== 'ollama' ? ' · 未填 Key' : ''}</span></span>
              {m.id === model?.id && <Check size={18} color="var(--blue)" />}
            </button>
          ))}
        </div>
        <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => { setPicker(false); nav('/me/models') }}><Plus size={16} /> 添加或管理模型</button>
      </Sheet>

      <Sheet open={tools} onClose={() => setTools(false)} title="选项">
        <div className="menu">
          <div className="menu-item"><span className="mi-icon"><Brain size={20} /></span><span className="grow">深度思考<span className="faint" style={{ display: 'block', fontSize: 12 }}>{model?.provider === 'deepseek' ? '先推理再回答，更慢但更准' : '仅 DeepSeek 支持开关，其他模型按自身默认'}</span></span>
            <button className={'toggle' + (model?.thinking ? ' on' : '')} onClick={toggleThinking} disabled={model?.provider !== 'deepseek'} /></div>
          <button className="menu-item" onClick={() => { setTools(false); setAtOpen(true) }}><span className="mi-icon"><At size={20} /></span>附上页面作为上下文</button>
          <button className="menu-item" onClick={() => { setTools(false); nav('/me/models') }}><span className="mi-icon"><Lightning size={20} /></span>模型与 API 设置</button>
        </div>
      </Sheet>

      <Sheet open={atOpen} onClose={() => setAtOpen(false)} title="附上页面" full>
        <div className="menu">
          {allPages.map(p => {
            const on = ctxPages.includes(p.id)
            return (
              <button key={p.id} className="menu-item" onClick={() => setCtxPages(on ? ctxPages.filter(x => x !== p.id) : [...ctxPages, p.id])}>
                <span className="mi-icon"><PageIcon p={p} /></span><span className="grow serif ellipsis">{p.title || '无标题'}</span>{on && <Check size={18} color="var(--blue)" />}
              </button>
            )
          })}
          {!allPages.length && <div className="empty">还没有页面</div>}
        </div>
        <button className="btn primary" style={{ marginTop: 10, width: '100%', justifyContent: 'center' }} onClick={() => { setAtOpen(false); ta.current?.focus() }}>完成{ctxPages.length ? `（${ctxPages.length}）` : ''}</button>
      </Sheet>

      <InsertSheet msg={insert} onClose={() => setInsert(null)} />
    </div>
  )
}

function UserMsg({ m }: { m: Msg }) {
  const pages = useLiveQuery(() => db.pages.bulkGet(m.contextPages || []), [m.id]) || []
  return (
    <div className="umsg">
      {!!pages.filter(Boolean).length && <div className="ctx-row right">{pages.map(p => p && <span key={p.id} className="ctx-chip"><PageIcon p={p} size={13} /><span className="ellipsis">{p.title || '无标题'}</span></span>)}</div>}
      <div className="ububble">{m.content}</div>
    </div>
  )
}

function AssistantMsg({ m, live, onCopy, onInsert, onRegen }: { m: Msg; live: boolean; onCopy: () => void; onInsert: () => void; onRegen: () => void }) {
  const [showR, setShowR] = useState(false)
  const html = useMemo(() => renderMarkdownSafe(m.content), [m.content])
  const secs = m.secs
  return (
    <div className="amsg">
      {!!m.reasoning && (
        <button className="think" onClick={() => setShowR(!showR)}>
          <Brain size={15} />{live && !m.content ? '正在思考…' : `已思考${secs ? ` ${secs} 秒` : ''}`}<CaretDown size={11} style={{ transform: showR ? 'rotate(180deg)' : undefined }} />
        </button>
      )}
      {showR && m.reasoning && <div className="think-body">{m.reasoning}</div>}
      {live && !m.content && !m.reasoning && <div className="dots"><i /><i /><i /></div>}
      <div className="answer serif" dangerouslySetInnerHTML={{ __html: html }} />
      {m.error && <div className="ai-err">{m.error}</div>}
      {!live && (
        <div className="a-acts">
          {!!m.content && <button onClick={onCopy} aria-label="复制"><Copy size={17} /></button>}
          {!!m.content && <button onClick={onInsert} aria-label="存到页面"><ArrowSquareIn size={17} /></button>}
          <button onClick={onRegen} aria-label="重新生成"><ArrowClockwise size={17} /></button>
        </div>
      )}
    </div>
  )
}

function InsertSheet({ msg, onClose }: { msg: Msg | null; onClose: () => void }) {
  const nav = useNavigate(); const toast = useToast()
  const pages = useLiveQuery(() => msg ? db.pages.orderBy('visitedAt').reverse().filter(p => !p.deletedAt && p.kind === 'page').limit(30).toArray() : [], [msg?.id]) || []
  if (!msg) return null
  const md = msg.content
  return (
    <Sheet open={!!msg} onClose={onClose} title="存到页面">
      <button className="menu-item" style={{ margin: '0 -20px', width: 'calc(100% + 40px)' }} onClick={async () => {
        const first = md.split('\n').find(l => l.trim())?.replace(/^#+\s*/, '').slice(0, 30) || 'AI 回答'
        const p = await pageFromMarkdown(first, md); onClose(); toast('已存为新页面'); nav(`/p/${p.id}`)
      }}><span className="mi-icon"><FilePlus size={20} /></span>存为新页面</button>
      <p className="sec-label" style={{ margin: '10px 0 4px' }}>追加到已有页面末尾</p>
      <div className="menu">
        {pages.map(p => <button key={p.id} className="menu-item" onClick={async () => { await appendMarkdown(p.id, md); onClose(); toast(`已追加到「${p.title || '无标题'}」`) }}>
          <span className="mi-icon"><PageIcon p={p} /></span><span className="serif ellipsis">{p.title || '无标题'}</span></button>)}
      </div>
    </Sheet>
  )
}
