import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { TagColor } from '../db'
import './ui.css'

/* ---------------- Sheet (bottom sheet) ---------------- */
export function Sheet({ open, onClose, title, children, full }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; full?: boolean }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="sheet-back" onClick={onClose}>
      <div className={'sheet' + (full ? ' full' : '')} onClick={e => e.stopPropagation()} role="dialog">
        <div className="sheet-grab" />
        {title && <div className="sheet-title">{title}</div>}
        <div className="sheet-body">{children}</div>
      </div>
    </div>, document.body)
}

/* ---------------- Menu inside sheet ---------------- */
export interface MenuItem { icon?: ReactNode; label: string; danger?: boolean; onClick: () => void; hint?: string }
export function ActionSheet({ open, onClose, items, title }: { open: boolean; onClose: () => void; items: MenuItem[]; title?: string }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="menu">
        {items.map((it, i) => (
          <button key={i} className={'menu-item' + (it.danger ? ' danger' : '')} onClick={() => { onClose(); it.onClick() }}>
            {it.icon && <span className="mi-icon">{it.icon}</span>}
            <span className="grow">{it.label}</span>
            {it.hint && <span className="faint" style={{ fontSize: 13 }}>{it.hint}</span>}
          </button>
        ))}
      </div>
    </Sheet>
  )
}

/* ---------------- Toast ---------------- */
const ToastCtx = createContext<(msg: string) => void>(() => {})
export function ToastHost({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null)
  const t = useRef<number>(0)
  const show = useCallback((m: string) => { setMsg(m); clearTimeout(t.current); t.current = window.setTimeout(() => setMsg(null), 2200) }, [])
  return <ToastCtx.Provider value={show}>{children}{msg && createPortal(<div className="toast glass">{msg}</div>, document.body)}</ToastCtx.Provider>
}
export const useToast = () => useContext(ToastCtx)

/* ---------------- Prompt / confirm dialogs ---------------- */
type DlgState = { kind: 'prompt' | 'confirm'; title: string; value?: string; placeholder?: string; okText?: string; danger?: boolean; resolve: (v: string | boolean | null) => void } | null
const DlgCtx = createContext<{ prompt: (title: string, value?: string, placeholder?: string) => Promise<string | null>; confirm: (title: string, okText?: string, danger?: boolean) => Promise<boolean> }>(null!)
export function DialogHost({ children }: { children: ReactNode }) {
  const [s, setS] = useState<DlgState>(null)
  const [v, setV] = useState('')
  const prompt = (title: string, value = '', placeholder = '') => new Promise<string | null>(res => { setV(value); setS({ kind: 'prompt', title, value, placeholder, resolve: r => res(r as string | null) }) })
  const confirm = (title: string, okText = '确定', danger = false) => new Promise<boolean>(res => setS({ kind: 'confirm', title, okText, danger, resolve: r => res(!!r) }))
  const close = (r: string | boolean | null) => { s?.resolve(r); setS(null) }
  return (
    <DlgCtx.Provider value={{ prompt, confirm }}>
      {children}
      {s && createPortal(
        <div className="dlg-back" onClick={() => close(s.kind === 'prompt' ? null : false)}>
          <form className="dlg" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); close(s.kind === 'prompt' ? v : true) }}>
            <div className="dlg-title">{s.title}</div>
            {s.kind === 'prompt' && <input autoFocus className="field" value={v} placeholder={s.placeholder} onChange={e => setV(e.target.value)} />}
            <div className="dlg-actions">
              <button type="button" className="btn ghost" onClick={() => close(s.kind === 'prompt' ? null : false)}>取消</button>
              <button type="submit" className={'btn ' + (s.danger ? 'danger' : 'primary')}>{s.okText || '确定'}</button>
            </div>
          </form>
        </div>, document.body)}
    </DlgCtx.Provider>
  )
}
export const useDialog = () => useContext(DlgCtx)

/* ---------------- Tag ---------------- */
export function Tag({ name, color, dot }: { name: string; color: TagColor; dot?: boolean }) {
  return (
    <span className="tag" style={{ background: `var(--t-${color}-bg)`, color: `var(--t-${color}-fg)`, borderRadius: dot ? 11 : 4 }}>
      {dot && <span className="dot" style={{ background: `var(--t-${color}-dot)` }} />}{name}
    </span>
  )
}
export const TAG_COLORS: TagColor[] = ['gray', 'blue', 'green', 'red', 'yellow', 'purple', 'orange', 'pink']
export const COLOR_NAME: Record<TagColor, string> = { gray: '灰', blue: '蓝', green: '绿', red: '红', yellow: '黄', purple: '紫', orange: '橙', pink: '粉' }

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button role="switch" aria-checked={on} aria-label={label} className={'toggle' + (on ? ' on' : '')} onClick={() => onChange(!on)} />
}

/* ---------------- Emoji picker ---------------- */
const EMOJI = '📘📗📕📙📒📓📔📝📐📏🧮📊📈📉🗂️📁📅🗓️⏰💡⚡🔌📡🔭🔬🧪🧲⚙️🛠️💻🖥️⌨️🧠✏️🖊️📎📌🔖🏷️✅☑️⭐🌟🔥🎯🚀🌱🌿🍀🌸🌙☀️🌊🎵🎧📷🎨🧩♟️🏃📚🔁🔄❓❗💬📮📬🗒️'
export function EmojiPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (e: string) => void }) {
  const list = Array.from(new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(EMOJI)).map(s => s.segment)
  const [custom, setCustom] = useState('')
  return (
    <Sheet open={open} onClose={onClose} title="图标">
      <div className="emoji-grid">
        {list.map(e => <button key={e} onClick={() => { onPick(e); onClose() }}>{e}</button>)}
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <input className="field grow" placeholder="或输入任意 emoji" value={custom} onChange={e => setCustom(e.target.value)} />
        <button className="btn ghost" onClick={() => { if (custom.trim()) { onPick(custom.trim()); onClose() } }}>使用</button>
        <button className="btn ghost" onClick={() => { onPick(''); onClose() }}>移除</button>
      </div>
    </Sheet>
  )
}

export function fmtDate(t: number | string | undefined, withYear = false) {
  if (!t) return ''
  const d = new Date(t)
  if (isNaN(+d)) return ''
  return withYear ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日` : `${d.getMonth() + 1}月${d.getDate()}日`
}
export function ago(t: number) {
  const s = (Date.now() - t) / 1000
  if (s < 60) return '刚刚'
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`
  const d = Math.floor(s / 86400)
  if (d === 1) return '昨天'
  if (d < 7) return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(t).getDay()]
  return fmtDate(t)
}
