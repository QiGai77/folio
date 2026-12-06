import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { List, NotePencil, Plus, SlidersHorizontal, CaretDown, ArrowUp, Stop, Copy, FilePlus, ArrowSquareIn, ArrowClockwise, X, Check, Brain, At, Trash, PencilSimple, Lightning } from '@phosphor-icons/react'
import { db, uid, ensureDefaults, type Msg, type ModelCfg, type Skill, type Workflow } from '../db'
import { runAgent } from '../ai/agent'
import { ensureSkills, WORKFLOW_HINT } from '../ai/skills'
import { AiRail, SkillPop, RunCard, SkillIcon, usePress } from '../ai/ui'
import VoiceMode from '../ai/VoiceMode'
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

type Pick = { kind: 'skill'; s: Skill } | { kind: 'wf'; w: Workflow } | null

export default function AI() {
  const { chatId } = useParams()
  const nav = useNavigate()
  const toast = useToast(); const dlg = useDialog()
  const s = useSettings()
  const [qs] = useSearchParams()
  const [text, setText] = useState(() => qs.get('q') || '')
  const [ctxPages, setCtxPages] = useState<string[]>([])
  const [busy, setBusy] = useState<AbortController | null>(null)
  const [drawer, setDrawer] = useState(false); const [picker, setPicker] = useState(false); const [tools, setTools] = useState(false); const [atOpen, setAtOpen] = useState(false)
  const [insert, setInsert] = useState<Msg | null>(null)
  const [pick, setPick] = useState<Pick>(null); const [pop, setPop] = useState(false); const [voice, setVoice] = useState(false)
  const [chatMenu, setChatMenu] = useState<string | null>(null)
  const ta = useRef<HTMLTextAreaElement>(null)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => { ensureDefaults(); ensureSkills() }, [])
  const skills = useLiveQuery(() => db.skills.orderBy('order').toArray(), []) || []
  const workflows = useLiveQuery(() => db.workflows.orderBy('order').toArray(), []) || []
  const models = useLiveQuery(() => db.models.orderBy('order').toArray(), []) || []
  const chat = useLiveQuery(() => chatId ? db.chats.get(chatId) : undefined, [chatId])
  const msgs = useLiveQuery(() => chatId ? db.msgs.where('chatId').equals(chatId).sortBy('createdAt') : [], [chatId]) || []
  const chats = useLiveQuery(() => db.chats.orderBy('updatedAt').reverse().toArray(), []) || []
  const ctxObjs = useLiveQuery(() => db.pages.bulkGet(ctxPages), [ctxPages.join()]) || []
  const allPages = useLiveQuery(() => atOpen ? db.pages.orderBy('visitedAt').reverse().filter(p => !p.deletedAt).toArray() : [], [atOpen]) || []
  const model = models.find(m => m.id === (chat?.modelId || s.defaultModel)) || models[0]

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }) }, [msgs.length, msgs[msgs.length - 1]?.content.length])
  useEffect(() => { const el = ta.current; if (el) { el.style.height = 'auto'; el.style.height = Math.min(160, el.scrollHeight) + 'px' } }, [text])

  const confirm = (m: string) => dlg.confirm(m + '，可以吗？', '允许')
  const run = async (cid: string, history: Msg[], contextIds: string[], p: Pick = null, voiceMode = false): Promise<string> => {
    if (!model) return ''
    const ctl = new AbortController(); setBusy(ctl)
    let lastId = ''
    try {
      if (p?.kind === 'wf') {
        let hist = history
        const steps = p.w.steps.map(id => skills.find(s => s.id === id)).filter(Boolean) as Skill[]
        for (let i = 0; i < steps.length; i++) {
          if (ctl.signal.aborted) break
          const sk = steps[i]
          lastId = await runAgent({ chatId: cid, model, history: hist, contextIds, skill: sk, extra: `这是工作流「${p.w.name}」的第 ${i + 1}/${steps.length} 步。${WORKFLOW_HINT[sk.id] || ''}`, signal: ctl.signal, confirm, voice: voiceMode })
          const am = await db.msgs.get(lastId)
          if (am?.error) break
          hist = [...hist, am!, { id: uid(), chatId: cid, role: 'user', content: '继续下一步。', createdAt: Date.now() }]
        }
      } else {
        lastId = await runAgent({ chatId: cid, model, history, contextIds, skill: p?.kind === 'skill' ? p.s : undefined, signal: ctl.signal, confirm, voice: voiceMode })
      }
    } finally { setBusy(null) }
    const m = lastId ? await db.msgs.get(lastId) : undefined
    if (m?.error) throw new Error(m.error)
    return m?.content || ''
  }

  const ensureChat = async (title: string) => {
    if (chatId) return chatId
    const cid = uid()
    await db.chats.add({ id: cid, title: title.replace(/\s+/g, ' ').slice(0, 24), modelId: model!.id, createdAt: Date.now(), updatedAt: Date.now() })
    nav(`/ai/${cid}`, { replace: true })
    return cid
  }
  const send = async (override?: string) => {
    let body = (override ?? text).trim()
    if ((!body && !pick) || busy || !model) return
    if (!body && pick) body = pick.kind === 'skill' ? pick.s.name : `运行工作流「${pick.w.name}」`
    const cid = await ensureChat(body)
    const um: Msg = { id: uid(), chatId: cid, role: 'user', content: body, contextPages: ctxPages, createdAt: Date.now(), skillId: pick?.kind === 'skill' ? pick.s.id : undefined, workflowId: pick?.kind === 'wf' ? pick.w.id : undefined }
    await db.msgs.add(um)
    setText('')
    const all = [...(chatId ? msgs : []), um]
    const ctxIds = [...new Set(all.flatMap(m => m.role === 'user' ? m.contextPages || [] : []))]
    setCtxPages([]); const p = pick; setPick(null)
    run(cid, all, ctxIds, p).catch(() => {})
  }
  const voiceRun = async (said: string) => {
    const cid = await ensureChat(said)
    const prev = await db.msgs.where('chatId').equals(cid).sortBy('createdAt')
    const um: Msg = { id: uid(), chatId: cid, role: 'user', content: said, contextPages: ctxPages, createdAt: Date.now(), voice: true }
    await db.msgs.add(um)
    const all = [...prev, um]
    const ctxIds = [...new Set(all.flatMap(m => m.role === 'user' ? m.contextPages || [] : []))]
    return run(cid, all, ctxIds, null, true)
  }
  const regen = async (m: Msg) => {
    if (busy || !chatId) return
    const idx = msgs.findIndex(x => x.id === m.id)
    const hist = msgs.slice(0, idx)
    await db.msgs.bulkDelete(msgs.slice(idx).map(x => x.id))
    const lastU = [...hist].reverse().find(x => x.role === 'user')
    const sk = lastU?.skillId ? skills.find(s => s.id === lastU.skillId) : undefined
    const wf = lastU?.workflowId ? workflows.find(w => w.id === lastU.workflowId) : undefined
    run(chatId, hist, [...new Set(hist.flatMap(x => x.role === 'user' ? x.contextPages || [] : []))], wf ? { kind: 'wf', w: wf } : sk ? { kind: 'skill', s: sk } : null).catch(() => {})
  }
  const setModel = async (id: string) => {
    if (chatId) await db.chats.update(chatId, { modelId: id })
    else await setSetting('defaultModel', id)
    setPicker(false)
  }
  const press = usePress(() => setAtOpen(true), () => { busy?.abort(); setVoice(true) })
  const newChat = () => { busy?.abort(); setCtxPages([]); setPick(null); nav('/ai') }
  const toggleThinking = async () => { if (model) await db.models.update(model.id, { thinking: !model.thinking }) }
  const empty = !chatId || !msgs.length

  return (
    <div className="screen ai">
      <header className="ai-head pad">
        <button className="icon-btn" onClick={() => setDrawer(true)} aria-label="对话记录"><List size={24} color="var(--tx)" /></button>
        <span className="grow ellipsis ai-title">{!empty && chat ? chat.title : ''}</span>
        <span style={{ width: 96 }} />
      </header>
      <AiRail onNew={newChat} />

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
            <AssistantMsg key={m.id} m={m} skill={skills.find(s => s.id === m.skillId)} onOpenPage={id => nav(`/p/${id}`)} live={!!busy && m.id === msgs[msgs.length - 1]?.id}
              onCopy={() => { navigator.clipboard.writeText(m.content); toast('已复制') }}
              onInsert={() => setInsert(m)} onRegen={() => regen(m)} />
          ))}
          <div ref={bottom} style={{ height: 8 }} />
        </div>
      )}

      <div className="ai-dock">
        {pop && <SkillPop skills={skills} workflows={workflows} cur={pick?.kind === 'skill' ? pick.s.id : pick?.w.id}
          onPick={s => { setPick({ kind: 'skill', s }); setPop(false); ta.current?.focus() }}
          onPickWf={w => { setPick({ kind: 'wf', w }); setPop(false); ta.current?.focus() }}
          onManage={() => { setPop(false); nav('/plugins') }}
          footer={<div className="pop-foot">
            <button className={model?.thinking ? 'on' : ''} disabled={model?.provider !== 'deepseek'} onClick={toggleThinking}><Brain size={16} />深度思考</button>
            <button onClick={() => { setPop(false); setAtOpen(true) }}><At size={16} />附上页面</button>
            <button onClick={() => { setPop(false); setTools(true) }}><SlidersHorizontal size={16} />更多</button>
          </div>} />}
        {empty && !pop && (
          <div className="chips">
            {skills.slice(0, 4).map(s => <button key={s.id} className="chip" onClick={() => { setPick({ kind: 'skill', s }); ta.current?.focus() }}><SkillIcon name={s.icon} size={16} />{s.name}</button>)}
          </div>
        )}
        <div className="composer glass">
          {!!ctxObjs.length && (
            <div className="ctx-row">
              {ctxObjs.map(p => p && <span key={p.id} className="ctx-chip"><PageIcon p={p} size={14} /><span className="ellipsis">{p.title || '无标题'}</span><button onClick={() => setCtxPages(ctxPages.filter(x => x !== p.id))} aria-label="移除"><X size={12} /></button></span>)}
            </div>
          )}
          <div className="comp-in">
          {pick && <span className="pick-tok"><span>/{pick.kind === 'skill' ? pick.s.name : pick.w.name}</span><button onClick={() => setPick(null)} aria-label="取消技能"><X size={11} weight="bold" /></button></span>}
          <textarea ref={ta} rows={1} value={text} placeholder={pick ? (pick.kind === 'skill' ? pick.s.desc : pick.w.desc) : '问点什么，输入 / 用技能，@ 附上页面'} onChange={e => {
            const v = e.target.value
            if (v.endsWith('@') && !text.endsWith('@')) { setAtOpen(true); setText(v.slice(0, -1)); return }
            if (v === '/' && !text) { setPop(true); setText(''); return }
            setText(v)
          }} onFocus={() => setPop(false)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer:fine)').matches) { e.preventDefault(); send() }
            if (e.key === 'Backspace' && !text && pick) setPick(null) }} />
          </div>
          <div className="comp-row">
            {press.holding && <div className="hold-hint">松手开始语音 · 上滑取消</div>}
            <button className={'cbtn plus' + (press.holding ? ' holding' : '')} {...press.bind} aria-label="附上页面（长按语音）"><Plus size={18} /></button>
            <button className={'cbtn' + (pop ? ' dark' : '')} onClick={() => setPop(!pop)} aria-label="技能与工作流"><SlidersHorizontal size={18} /></button>
            <span className="grow" />
            <button className="model-btn" onClick={() => setPicker(true)}>
              <ModelLogo m={model} /><span className="ellipsis">{model?.name || '选择模型'}</span><CaretDown size={12} color="var(--tx2)" />
            </button>
            {busy
              ? <button className="send on" onClick={() => busy.abort()} aria-label="停止"><Stop size={16} weight="fill" /></button>
              : <button className={'send' + (text.trim() || pick ? ' on' : '')} disabled={!text.trim() && !pick} onClick={() => send()} aria-label="发送"><ArrowUp size={20} weight="bold" /></button>}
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
      <VoiceMode open={voice} onClose={() => setVoice(false)} run={(said) => voiceRun(said)} />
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

function AssistantMsg({ m, live, onCopy, onInsert, onRegen, skill, onOpenPage }: { m: Msg; live: boolean; onCopy: () => void; onInsert: () => void; onRegen: () => void; skill?: Skill; onOpenPage: (id: string) => void }) {
  const [showR, setShowR] = useState(false)
  const html = useMemo(() => renderMarkdownSafe(m.content), [m.content])
  const secs = m.secs
  return (
    <div className="amsg" onClick={e => {
      const b = (e.target as HTMLElement).closest('[data-copy]'); if (!b) return
      const code = b.closest('.codeb')?.querySelector('code')?.textContent || ''
      navigator.clipboard?.writeText(code); b.classList.add('ok'); setTimeout(() => b.classList.remove('ok'), 1200)
    }}>
      {!!m.reasoning && (
        <button className="think" onClick={() => setShowR(!showR)}>
          <Brain size={15} />{live && !m.content ? '正在思考…' : `已思考${secs ? ` ${secs} 秒` : ''}`}<CaretDown size={11} style={{ transform: showR ? 'rotate(180deg)' : undefined }} />
        </button>
      )}
      {showR && m.reasoning && <div className="think-body">{m.reasoning}</div>}
      {!!m.steps?.length && <RunCard steps={m.steps} title={skill ? `技能 · ${skill.name}` : undefined} onOpen={onOpenPage} />}
      {live && !m.content && !m.reasoning && !m.steps?.length && <div className="dots"><i /><i /><i /></div>}
      <div className={'answer serif' + (live && m.content ? ' streaming' : '')} dangerouslySetInnerHTML={{ __html: html }} />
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
