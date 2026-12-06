import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { MagnifyingGlass, X } from '@phosphor-icons/react'
import { db } from '../db'
import { Sheet, ago } from '../components/ui'
import { PageIcon } from './Home'

function snippet(text: string, q: string) {
  const i = text.toLowerCase().indexOf(q.toLowerCase())
  if (i < 0) return ''
  const a = Math.max(0, i - 18)
  return (a > 0 ? '…' : '') + text.slice(a, i + q.length + 40).replace(/\s+/g, ' ')
}

export default function SearchSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (open) { setQ(''); setTimeout(() => ref.current?.focus(), 80) } }, [open])
  const res = useLiveQuery(async () => {
    const s = q.trim().toLowerCase()
    if (!s) return db.pages.orderBy('visitedAt').reverse().filter(p => !p.deletedAt).limit(8).toArray()
    return db.pages.filter(p => !p.deletedAt && ((p.title || '').toLowerCase().includes(s) || (p.text || '').toLowerCase().includes(s))).limit(40).toArray()
  }, [q])
  return (
    <Sheet open={open} onClose={onClose} full>
      <div className="row" style={{ marginBottom: 10 }}>
        <div className="row grow" style={{ background: 'var(--hov)', borderRadius: 10, padding: '0 10px', height: 40 }}>
          <MagnifyingGlass size={18} color="var(--tx3)" />
          <input ref={ref} value={q} onChange={e => setQ(e.target.value)} placeholder="搜索页面标题和内容" style={{ border: 0, outline: 0, background: 'none', flex: 1, fontSize: 15.5 }} />
          {q && <button onClick={() => setQ('')} aria-label="清空"><X size={16} color="var(--tx3)" /></button>}
        </div>
        <button className="btn" onClick={onClose}>取消</button>
      </div>
      <p className="sec-label" style={{ margin: '6px 0' }}>{q.trim() ? `${res?.length ?? 0} 个结果` : '最近'}</p>
      <div className="menu">
        {res?.map(p => (
          <button key={p.id} className="menu-item" style={{ alignItems: 'flex-start', padding: '10px 20px' }} onClick={() => { onClose(); nav(`/p/${p.id}`) }}>
            <span className="mi-icon" style={{ marginTop: 2 }}><PageIcon p={p} /></span>
            <span className="grow" style={{ minWidth: 0 }}>
              <span className="serif ellipsis" style={{ display: 'block', fontWeight: 600 }}>{p.title || '无标题'}</span>
              {q.trim() && snippet(p.text || '', q.trim()) && <span className="faint" style={{ display: 'block', fontSize: 13, marginTop: 2 }}>{snippet(p.text || '', q.trim())}</span>}
            </span>
            <span className="faint" style={{ fontSize: 12, marginTop: 3 }}>{ago(p.updatedAt)}</span>
          </button>
        ))}
        {q.trim() && res && !res.length && <div className="empty">没有找到「{q}」</div>}
      </div>
    </Sheet>
  )
}
