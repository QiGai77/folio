import { useEffect, useRef, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  House, Sparkle, PuzzlePiece, Palette, Browser, UserCircle, NotePencil, BookOpen, PencilSimpleLine, ChartLine, Article, PencilSimple, Table, Lightning,
  Check, CircleNotch, Warning, ArrowRight, Plus, Brain, Flask, Function as FnIcon, ListChecks, Translate, Code, Lightbulb, ArrowSquareOut,
} from '@phosphor-icons/react'
import type { Skill, Step, Workflow } from '../db'

export const SKILL_ICONS: Record<string, React.ComponentType<{ size?: number; weight?: any }>> = {
  BookOpen, PencilSimpleLine, ChartLine, Article, PencilSimple, Table, Lightning, Palette, Browser, Brain, Flask, Function: FnIcon, ListChecks, Translate, Code, Lightbulb,
}
export function SkillIcon({ name, size = 17 }: { name: string; size?: number }) {
  const I = SKILL_ICONS[name] || Lightning
  return <I size={size} />
}

/* ---------------- long press ---------------- */
export function usePress(onTap: () => void, onLong: () => void, ms = 420) {
  const [holding, setHolding] = useState(false)
  const t = useRef(0); const y0 = useRef(0); const state = useRef<'idle' | 'down' | 'hold' | 'cancel'>('idle')
  const end = (fire: boolean) => {
    clearTimeout(t.current)
    const s = state.current; state.current = 'idle'; setHolding(false)
    if (!fire) return
    if (s === 'down') onTap()
    else if (s === 'hold') onLong()
  }
  return {
    holding,
    bind: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0) return
        ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
        y0.current = e.clientY; state.current = 'down'
        t.current = window.setTimeout(() => { if (state.current === 'down') { state.current = 'hold'; setHolding(true); navigator.vibrate?.(12) } }, ms)
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (state.current === 'hold' && y0.current - e.clientY > 70) { state.current = 'cancel'; setHolding(false) }
      },
      onPointerUp: () => end(true),
      onPointerCancel: () => end(false),
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
  }
}

/* ---------------- right rail (AI page navigation) ---------------- */
const NAV = [
  { to: '/', icon: House, label: '首页' },
  { to: '/ai', icon: Sparkle, label: 'AI' },
  { to: '/plugins', icon: PuzzlePiece, label: '插件' },
  { to: '/me', icon: UserCircle, label: '我的' },
]
export function AiRail({ onNew }: { onNew: () => void }) {
  const [open, setOpen] = useState(false)
  const nav = useNavigate(); const { pathname } = useLocation()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const sc = () => setOpen(false)
    document.addEventListener('pointerdown', off); window.addEventListener('scroll', sc, { passive: true })
    return () => { document.removeEventListener('pointerdown', off); window.removeEventListener('scroll', sc) }
  }, [open])
  return (
    <div ref={ref} className={'ai-rail glass' + (open ? ' open' : '')}>
      {!open && <button className="rail-handle" onClick={() => setOpen(true)} aria-label="展开导航"><i /><i /><i /></button>}
      <button className="rail-new" onClick={() => { setOpen(false); onNew() }} aria-label="新对话"><NotePencil size={21} /></button>
      <div className="rail-items" aria-hidden={!open}>
        <i className="rail-div" />
        {NAV.map(n => {
          const on = n.to === '/ai' ? pathname.startsWith('/ai') : false
          const I = n.icon
          return <button key={n.to} className={'rail-item' + (on ? ' on' : '')} tabIndex={open ? 0 : -1} onClick={() => { setOpen(false); if (!on) nav(n.to) }} aria-label={n.label}><I size={23} weight={on ? 'fill' : 'regular'} /></button>
        })}
      </div>
    </div>
  )
}

/* ---------------- skills / workflows popover ---------------- */
export function SkillPop({ skills, workflows, cur, onPick, onPickWf, onManage, footer }: {
  skills: Skill[]; workflows: Workflow[]; cur?: string
  onPick: (s: Skill) => void; onPickWf: (w: Workflow) => void; onManage: () => void; footer?: React.ReactNode
}) {
  const name = (id: string) => skills.find(s => s.id === id)?.name || '?'
  return (
    <div className="skill-pop glass" onPointerDown={e => e.stopPropagation()}>
      <div className="pop-sec">技能</div>
      <div className="pop-grid">
        {skills.map(s => <button key={s.id} className={'pchip' + (cur === s.id ? ' on' : '')} onClick={() => onPick(s)}><SkillIcon name={s.icon} size={16} />{s.name}</button>)}
        <button className="pchip add" onClick={onManage} aria-label="管理技能"><Plus size={15} /></button>
      </div>
      {!!workflows.length && <div className="pop-sec">工作流</div>}
      {workflows.map(w => (
        <button key={w.id} className={'pwf' + (cur === w.id ? ' on' : '')} onClick={() => onPickWf(w)}>
          <span className="pwf-n">{w.name}</span><span className="pwf-s">{w.steps.map(name).join(' → ')}</span><ArrowRight size={15} />
        </button>
      ))}
      {footer}
    </div>
  )
}

/* ---------------- tool run card ---------------- */
export function RunCard({ steps, title, onOpen }: { steps: Step[]; title?: string; onOpen?: (id: string) => void }) {
  if (!steps.length) return null
  return (
    <div className="run-card">
      <div className="run-h"><Lightning size={15} weight="fill" color="var(--blue)" /><b>{title || '操作笔记'}</b><span className="grow" /><span className="faint">{steps.length} 步</span></div>
      {steps.map((s, i) => (
        <div key={i} className={'step ' + s.status}>
          {s.status === 'done' ? <span className="st-ok"><Check size={11} weight="bold" /></span> : s.status === 'run' ? <CircleNotch size={16} className="spin" /> : <Warning size={16} />}
          <span className="grow">{s.label}{s.detail && <span className="st-d">{s.detail}</span>}</span>
          {s.pageId && s.status === 'done' && s.name !== 'read_page' && s.name !== 'list_pages' && onOpen && <button className="st-open" onClick={() => onOpen(s.pageId!)} aria-label="打开"><ArrowSquareOut size={15} /></button>}
        </div>
      ))}
    </div>
  )
}
