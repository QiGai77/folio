import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { Sparkle, Plus, ArrowUp, Stop, X, CaretDown, ArrowsOut } from '@phosphor-icons/react'
import { db, uid, ensureDefaults, type Msg, type Page, type Skill } from '../db'
import { runAgent } from '../ai/agent'
import { ensureSkills } from '../ai/skills'
import { RunCard, SkillPop, usePress } from '../ai/ui'
import VoiceMode from '../ai/VoiceMode'
import { renderMarkdownSafe } from '../lib/markdown'
import { useSettings } from '../lib/settings'
import { useDialog } from '../components/ui'
import './pageai.css'

/** Floating ✦ on a page: a compact composer that talks about / edits the current page. Long-press + for voice. */
export default function PageAI({ page, hidden, onUndo, canUndo }: { page: Page; hidden?: boolean; onUndo: () => void; canUndo: boolean }) {
  const nav = useNavigate(); const dlg = useDialog(); const s = useSettings()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<AbortController | null>(null)
  const [voice, setVoice] = useState(false)
  const [pop, setPop] = useState(false)
  const [skill, setSkill] = useState<Skill | null>(null)
  const ta = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { ensureDefaults(); ensureSkills() }, [])
  const chat = useLiveQuery(() => db.chats.where('pageId').equals(page.id).first(), [page.id])
  const msgs = useLiveQuery(() => chat ? db.msgs.where('chatId').equals(chat.id).sortBy('createdAt') : [], [chat?.id]) || []
  const skills = useLiveQuery(() => db.skills.orderBy('order').toArray(), []) || []
  const models = useLiveQuery(() => db.models.orderBy('order').toArray(), []) || []
  const model = models.find(m => m.id === (chat?.modelId || s.defaultModel)) || models[0]
  const last = [...msgs].reverse().find(m => m.role === 'assistant')
  const lastUser = [...msgs].reverse().find(m => m.role === 'user')
  useEffect(() => { const el = ta.current; if (el) { el.style.height = 'auto'; el.style.height = Math.min(120, el.scrollHeight) + 'px' } }, [text])

  const ensureChat = async () => {
    if (chat) return chat.id
    const id = uid()
    await db.chats.add({ id, title: `页面助手 · ${page.title || '无标题'}`, modelId: model!.id, createdAt: Date.now(), updatedAt: Date.now(), pageId: page.id })
    return id
  }
  const ask = async (body: string, voiceMode = false, sk: Skill | null = null): Promise<string> => {
    if (!model) return ''
    const cid = await ensureChat()
    const prev = await db.msgs.where('chatId').equals(cid).sortBy('createdAt')
    const um: Msg = { id: uid(), chatId: cid, role: 'user', content: body, createdAt: Date.now(), voice: voiceMode, skillId: sk?.id }
    await db.msgs.add(um)
    const ctl = new AbortController(); setBusy(ctl)
    try {
      const aid = await runAgent({ chatId: cid, model, history: [...prev.slice(-12), um], contextIds: [], currentPageId: page.id, skill: sk || undefined, voice: voiceMode, signal: ctl.signal, confirm: m => dlg.confirm(m + '，可以吗？', '允许') })
      const m = await db.msgs.get(aid)
      if (m?.error) throw new Error(m.error)
      return m?.content || ''
    } finally { setBusy(null) }
  }
  const send = () => {
    const body = text.trim() || (skill ? skill.name : '')
    if (!body || busy) return
    setText(''); const sk = skill; setSkill(null)
    ask(body, false, sk).catch(() => {})
  }
  const press = usePress(() => setPop(!pop), () => { busy?.abort(); setVoice(true) })
  const html = useMemo(() => renderMarkdownSafe(last?.content || ''), [last?.content])

  if (page.kind !== 'page' && page.kind !== 'database') return null
  return createPortal(<>
    {!open && !hidden && !voice && (
      <button className="pai-fab glass" onClick={() => { setOpen(true); setTimeout(() => ta.current?.focus(), 60) }} aria-label="让 AI 处理这一页"
        onContextMenu={e => e.preventDefault()}>
        <Sparkle size={22} weight="fill" />
      </button>
    )}
    {open && !voice && (
      <div className="pai-card glass" role="dialog" aria-label="页面助手">
        <div className="pai-top">
          <span className="pai-ctx ellipsis">{page.icon} {page.title || '无标题'}</span>
          <span className="grow" />
          {chat && <button onClick={() => nav(`/ai/${chat.id}`)} aria-label="在 AI 页打开"><ArrowsOut size={17} /></button>}
          <button onClick={() => { setOpen(false); setPop(false) }} aria-label="收起"><CaretDown size={18} /></button>
        </div>
        {last && lastUser && (
          <div className="pai-thread">
            <div className="pai-q ellipsis">{lastUser.voice ? '🎙 ' : ''}{lastUser.content}</div>
            {!!last.steps?.length && <RunCard steps={last.steps} onOpen={id => id !== page.id && nav(`/p/${id}`)} />}
            {busy && !last.content && !last.steps?.length && <div className="dots"><i /><i /><i /></div>}
            {!!last.content && <div className={'answer serif pai-a' + (busy ? ' streaming' : '')} dangerouslySetInnerHTML={{ __html: html }} />}
            {last.error && <div className="ai-err">{last.error}</div>}
          </div>
        )}
        {pop && <SkillPop skills={skills} workflows={[]} cur={skill?.id} onPick={k => { setSkill(k); setPop(false); ta.current?.focus() }} onPickWf={() => {}} onManage={() => nav('/plugins')} />}
        <div className="pai-comp">
          {press.holding && <div className="hold-hint">松手开始语音 · 上滑取消</div>}
          <button className={'cbtn plus' + (press.holding ? ' holding' : '') + (pop ? ' dark' : '')} {...press.bind} aria-label="技能（长按语音）"><Plus size={18} /></button>
          <div className="pai-in">
            {skill && <span className="pick-tok"><span>/{skill.name}</span><button onClick={() => setSkill(null)} aria-label="取消"><X size={11} weight="bold" /></button></span>}
            <textarea ref={ta} rows={1} value={text} placeholder={skill ? skill.desc : '让 AI 改这一页，或问点什么'} onChange={e => setText(e.target.value)} onFocus={() => setPop(false)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer:fine)').matches) { e.preventDefault(); send() } }} />
          </div>
          {busy ? <button className="send on" onClick={() => busy.abort()} aria-label="停止"><Stop size={15} weight="fill" /></button>
            : <button className={'send' + (text.trim() || skill ? ' on' : '')} onClick={send} disabled={!text.trim() && !skill} aria-label="发送"><ArrowUp size={19} weight="bold" /></button>}
        </div>
      </div>
    )}
    <VoiceMode open={voice} onClose={() => setVoice(false)} run={said => ask(said, true)} onUndo={onUndo} canUndo={canUndo} />
  </>, document.body)
}
