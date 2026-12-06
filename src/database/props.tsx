import { useEffect, useState } from 'react'
import { Check, Plus, Trash, TextT, Hash, CaretCircleDown, ListChecks, CircleDashed, CalendarBlank, CheckSquare, Link as LinkIcon, TextAa, DotsSixVertical } from '@phosphor-icons/react'
import { nanoid } from 'nanoid'
import { db, updatePage, type Page, type PropDef, type PropType, type Schema, type TagColor } from '../db'
import { Sheet, Tag, TAG_COLORS, COLOR_NAME, useDialog, fmtDate } from '../components/ui'
import { TYPE_NAME } from './logic'

export const TYPE_ICON: Record<PropType, React.ReactNode> = {
  title: <TextAa size={16} />, text: <TextT size={16} />, number: <Hash size={16} />, select: <CaretCircleDown size={16} />, multi: <ListChecks size={16} />,
  status: <CircleDashed size={16} />, date: <CalendarBlank size={16} />, checkbox: <CheckSquare size={16} />, url: <LinkIcon size={16} />,
}

export function PropValue({ r, p, compact }: { r: Page; p: PropDef; compact?: boolean }) {
  const v = p.type === 'title' ? r.title : r.props?.[p.id]
  if (p.type === 'checkbox') return <span className={'cb' + (v ? ' on' : '')}>{v ? <Check size={12} weight="bold" color="#fff" /> : null}</span>
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return compact ? null : <span className="pv-empty">空</span>
  switch (p.type) {
    case 'select': case 'status': {
      const o = p.options?.find(o => o.id === v); return o ? <Tag name={o.name} color={o.color} dot={p.type === 'status'} /> : null
    }
    case 'multi': return <span className="pv-tags">{(v as string[]).map(id => { const o = p.options?.find(o => o.id === id); return o ? <Tag key={id} name={o.name} color={o.color} /> : null })}</span>
    case 'date': return <span>{fmtDate(String(v), !compact)}</span>
    case 'url': return <a href={String(v)} target="_blank" rel="noopener" onClick={e => e.stopPropagation()} className="pv-url">{String(v).replace(/^https?:\/\//, '')}</a>
    default: return <span>{String(v)}</span>
  }
}

export async function setRowValue(r: Page, p: PropDef, v: unknown) {
  if (p.type === 'title') return updatePage(r.id, { title: String(v ?? '') })
  return updatePage(r.id, { props: { ...r.props, [p.id]: v } })
}

export async function saveSchema(dbPage: Page, schema: Schema) {
  await db.pages.update(dbPage.id, { schema, updatedAt: Date.now() })
}

/** edit one cell */
export function PropEditSheet({ open, onClose, r, p, dbPage }: { open: boolean; onClose: () => void; r: Page | null; p: PropDef | null; dbPage: Page }) {
  const [txt, setTxt] = useState('')
  const [newOpt, setNewOpt] = useState('')
  useEffect(() => {
    if (open && r && p) { const v = p.type === 'title' ? r.title : r.props?.[p.id]; setTxt(v == null ? '' : String(v)); setNewOpt('') }
  }, [open, r?.id, p?.id]) // eslint-disable-line
  if (!r || !p) return null
  const v = p.type === 'title' ? r.title : r.props?.[p.id]
  const commit = (val: unknown) => setRowValue(r, p, val)
  const addOption = async () => {
    const name = newOpt.trim(); if (!name || !dbPage.schema) return
    const exist = p.options?.find(o => o.name === name)
    const opt = exist || { id: nanoid(8), name, color: TAG_COLORS[(p.options?.length || 0) % TAG_COLORS.length] as TagColor }
    if (!exist) await saveSchema(dbPage, { ...dbPage.schema, props: dbPage.schema.props.map(x => x.id === p.id ? { ...x, options: [...(x.options || []), opt] } : x) })
    if (p.type === 'multi') commit([...((v as string[]) || []), opt.id].filter((x, i, a) => a.indexOf(x) === i))
    else { commit(opt.id); onClose() }
    setNewOpt('')
  }
  return (
    <Sheet open={open} onClose={onClose} title={p.name}>
      {(p.type === 'title' || p.type === 'text' || p.type === 'url' || p.type === 'number') && (
        <form onSubmit={e => { e.preventDefault(); commit(p.type === 'number' ? (txt === '' ? null : Number(txt)) : txt); onClose() }}>
          {p.type === 'text'
            ? <textarea autoFocus className="field" rows={4} value={txt} onChange={e => setTxt(e.target.value)} />
            : <input autoFocus className="field" type={p.type === 'number' ? 'number' : p.type === 'url' ? 'url' : 'text'} inputMode={p.type === 'number' ? 'decimal' : undefined} value={txt} onChange={e => setTxt(e.target.value)} />}
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="button" className="btn ghost" onClick={() => { commit(p.type === 'title' ? '' : null); onClose() }}>清空</button>
            <button className="btn primary">保存</button>
          </div>
        </form>
      )}
      {p.type === 'date' && (
        <div>
          <input className="field" type="date" value={(v as string) || ''} onChange={e => commit(e.target.value || null)} />
          <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
            {[['今天', 0], ['明天', 1], ['下周', 7]].map(([l, d]) => <button key={l} className="pill" onClick={() => { const t = new Date(); t.setDate(t.getDate() + (d as number)); commit(t.toISOString().slice(0, 10)); onClose() }}>{l}</button>)}
            <span className="grow" />
            <button className="btn ghost" onClick={() => { commit(null); onClose() }}>清空</button>
            <button className="btn primary" onClick={onClose}>完成</button>
          </div>
        </div>
      )}
      {p.type === 'checkbox' && (
        <div className="row"><span className="grow">{p.name}</span><button className={'toggle' + (v ? ' on' : '')} onClick={() => commit(!v)} /></div>
      )}
      {(p.type === 'select' || p.type === 'status' || p.type === 'multi') && (
        <div>
          <div className="menu">
            {p.options?.map(o => {
              const on = p.type === 'multi' ? ((v as string[]) || []).includes(o.id) : v === o.id
              return (
                <button key={o.id} className="menu-item" onClick={() => {
                  if (p.type === 'multi') { const cur = (v as string[]) || []; commit(on ? cur.filter(x => x !== o.id) : [...cur, o.id]) }
                  else { commit(on ? null : o.id); onClose() }
                }}>
                  <span className="grow"><Tag name={o.name} color={o.color} dot={p.type === 'status'} /></span>
                  {on && <Check size={18} color="var(--blue)" />}
                </button>
              )
            })}
          </div>
          {p.type !== 'status' && (
            <form className="row" style={{ marginTop: 10 }} onSubmit={e => { e.preventDefault(); addOption() }}>
              <input className="field grow" placeholder="搜索或新建选项" value={newOpt} onChange={e => setNewOpt(e.target.value)} />
              <button className="btn ghost" disabled={!newOpt.trim()}><Plus size={16} /> 新建</button>
            </form>
          )}
          {p.type === 'multi' && <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn primary" onClick={onClose}>完成</button></div>}
        </div>
      )}
    </Sheet>
  )
}

/** property settings: rename, options, type, delete */
export function PropConfigSheet({ open, onClose, dbPage, propId, onSort, onHide }: {
  open: boolean; onClose: () => void; dbPage: Page; propId: string | null; onSort?: (dir: 'asc' | 'desc') => void; onHide?: () => void
}) {
  const dlg = useDialog()
  const schema = dbPage.schema!
  const p = schema.props.find(x => x.id === propId)
  const [name, setName] = useState('')
  useEffect(() => { if (p) setName(p.name) }, [p?.id, open]) // eslint-disable-line
  if (!p) return null
  const up = (patch: Partial<PropDef>) => saveSchema(dbPage, { ...schema, props: schema.props.map(x => x.id === p.id ? { ...x, ...patch } : x) })
  const hasOpts = p.type === 'select' || p.type === 'multi' || p.type === 'status'
  return (
    <Sheet open={open} onClose={onClose} title="属性">
      <form className="row" onSubmit={e => { e.preventDefault(); if (name.trim()) up({ name: name.trim() }) }}>
        <span className="faint">{TYPE_ICON[p.type]}</span>
        <input className="field grow" value={name} onChange={e => setName(e.target.value)} onBlur={() => name.trim() && name !== p.name && up({ name: name.trim() })} />
      </form>
      {p.type !== 'title' && (
        <>
          <label className="lab">类型</label>
          <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
            {(Object.keys(TYPE_NAME) as PropType[]).filter(t => t !== 'title').map(t => (
              <button key={t} className={'pill' + (p.type === t ? ' on' : '')} onClick={() => up({ type: t, options: (t === 'select' || t === 'multi' || t === 'status') ? (p.options || []) : p.options })}>{TYPE_NAME[t]}</button>
            ))}
          </div>
        </>
      )}
      {hasOpts && (
        <>
          <label className="lab">选项</label>
          {p.options?.map((o, i) => (
            <div key={o.id} className="row" style={{ marginBottom: 6 }}>
              <DotsSixVertical size={16} color="var(--tx4)" />
              <input className="field grow" value={o.name} onChange={e => up({ options: p.options!.map(x => x.id === o.id ? { ...x, name: e.target.value } : x) })} />
              <select className="field" style={{ width: 70 }} value={o.color} onChange={e => up({ options: p.options!.map(x => x.id === o.id ? { ...x, color: e.target.value as TagColor } : x) })}>
                {TAG_COLORS.map(c => <option key={c} value={c}>{COLOR_NAME[c]}</option>)}
              </select>
              {i > 0 && <button className="icon-btn" style={{ width: 30 }} onClick={() => { const a = [...p.options!];[a[i - 1], a[i]] = [a[i], a[i - 1]]; up({ options: a }) }} aria-label="上移">↑</button>}
              <button className="icon-btn" style={{ width: 30 }} onClick={() => up({ options: p.options!.filter(x => x.id !== o.id) })} aria-label="删除"><Trash size={16} /></button>
            </div>
          ))}
          <button className="pill" onClick={() => up({ options: [...(p.options || []), { id: nanoid(8), name: '新选项', color: TAG_COLORS[(p.options?.length || 0) % 8] }] })}><Plus size={14} /> 添加选项</button>
        </>
      )}
      <div className="menu" style={{ marginTop: 14 }}>
        {onSort && <button className="menu-item" onClick={() => { onSort('asc'); onClose() }}>升序排列</button>}
        {onSort && <button className="menu-item" onClick={() => { onSort('desc'); onClose() }}>降序排列</button>}
        {onHide && p.type !== 'title' && <button className="menu-item" onClick={() => { onHide(); onClose() }}>在此视图中隐藏</button>}
        {p.type !== 'title' && <button className="menu-item danger" onClick={async () => {
          if (await dlg.confirm(`删除属性「${p.name}」？所有条目里的这一列数据都会删掉。`, '删除', true)) {
            await saveSchema(dbPage, { ...schema, props: schema.props.filter(x => x.id !== p.id), views: schema.views.map(v => ({ ...v, filters: v.filters.filter(f => f.propId !== p.id), sorts: v.sorts.filter(s => s.propId !== p.id), groupBy: v.groupBy === p.id ? undefined : v.groupBy, dateProp: v.dateProp === p.id ? undefined : v.dateProp, endProp: v.endProp === p.id ? undefined : v.endProp })) })
            onClose()
          }
        }}><span className="mi-icon"><Trash size={18} /></span>删除属性</button>}
      </div>
    </Sheet>
  )
}

export function AddPropSheet({ open, onClose, dbPage, onAdded }: { open: boolean; onClose: () => void; dbPage: Page; onAdded?: (id: string) => void }) {
  const [name, setName] = useState('')
  useEffect(() => { if (open) setName('') }, [open])
  const add = async (type: PropType) => {
    const schema = dbPage.schema!
    const id = nanoid(8)
    const p: PropDef = { id, name: name.trim() || TYPE_NAME[type], type, options: type === 'status' ? [{ id: nanoid(8), name: '未开始', color: 'gray' }, { id: nanoid(8), name: '进行中', color: 'blue' }, { id: nanoid(8), name: '已完成', color: 'green' }] : (type === 'select' || type === 'multi') ? [] : undefined }
    await saveSchema(dbPage, { ...schema, props: [...schema.props, p] })
    onAdded?.(id); onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="新建属性">
      <input className="field" autoFocus placeholder="属性名称" value={name} onChange={e => setName(e.target.value)} />
      <div className="menu" style={{ marginTop: 8 }}>
        {(Object.keys(TYPE_NAME) as PropType[]).filter(t => t !== 'title').map(t => (
          <button key={t} className="menu-item" onClick={() => add(t)}><span className="mi-icon">{TYPE_ICON[t]}</span>{TYPE_NAME[t]}</button>
        ))}
      </div>
    </Sheet>
  )
}
