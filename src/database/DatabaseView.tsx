import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { nanoid } from 'nanoid'
import {
  Table as TableIcon, Kanban, CalendarBlank, SquaresFour, ChartBarHorizontal, ListBullets, FunnelSimple, ArrowsDownUp, MagnifyingGlass, Plus, X, CaretLeft, CaretRight, DotsThree, GearSix, Trash, Eye, EyeSlash,
} from '@phosphor-icons/react'
import { db, createPage, trashPage, type DbView, type Page, type ViewType, type FilterRule } from '../db'
import { Sheet, ActionSheet, useDialog, Tag } from '../components/ui'
import { applyView, OPS, TYPE_NAME, ymd, parseYmd, textValue } from './logic'
import { PropValue, PropEditSheet, PropConfigSheet, AddPropSheet, saveSchema, setRowValue, TYPE_ICON } from './props'
import { PageIcon } from '../pages/Home'
import './database.css'

export const VIEW_META: Record<ViewType, { name: string; icon: (s?: number) => React.ReactNode }> = {
  table: { name: '表格', icon: s => <TableIcon size={s ?? 16} /> },
  board: { name: '看板', icon: s => <Kanban size={s ?? 16} /> },
  calendar: { name: '日历', icon: s => <CalendarBlank size={s ?? 16} /> },
  gallery: { name: '画廊', icon: s => <SquaresFour size={s ?? 16} /> },
  timeline: { name: '时间线', icon: s => <ChartBarHorizontal size={s ?? 16} /> },
  list: { name: '列表', icon: s => <ListBullets size={s ?? 16} /> },
}

export default function DatabaseView({ page }: { page: Page }) {
  const nav = useNavigate()
  const dlg = useDialog()
  const schema = page.schema!
  const [viewId, setViewId] = useState(schema.views[0]?.id)
  const view = schema.views.find(v => v.id === viewId) || schema.views[0]
  const [q, setQ] = useState(''); const [searching, setSearching] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false); const [sortOpen, setSortOpen] = useState(false)
  const [viewMenu, setViewMenu] = useState(false); const [addView, setAddView] = useState(false); const [viewCfg, setViewCfg] = useState(false)
  const [edit, setEdit] = useState<{ r: Page; propId: string } | null>(null)
  const [propCfg, setPropCfg] = useState<string | null>(null)
  const [addProp, setAddProp] = useState(false)
  const [rowMenu, setRowMenu] = useState<Page | null>(null)

  const rows = useLiveQuery(() => db.pages.where('dbId').equals(page.id).filter(r => !r.deletedAt).toArray(), [page.id]) || []
  const props = schema.props
  const shown = useMemo(() => applyView(rows, view, props, q), [rows, view, props, q])

  const upView = (patch: Partial<DbView>) => saveSchema(page, { ...schema, views: schema.views.map(v => v.id === view.id ? { ...v, ...patch } : v) })
  const newRow = async (vals: Record<string, unknown> = {}, open = true) => {
    // filters with "is" on select/status seed the new row so it stays visible
    const seed: Record<string, unknown> = {}
    for (const f of view.filters) { const p = props.find(x => x.id === f.propId); if (p && f.op === 'is' && (p.type === 'select' || p.type === 'status')) seed[p.id] = f.value; if (p && f.op === 'checked') seed[p.id] = true }
    const r = await createPage({ dbId: page.id, props: { ...seed, ...vals } })
    if (open) nav(`/p/${r.id}?new=1`)
    return r
  }
  const editing = edit ? { r: rows.find(r => r.id === edit.r.id) || edit.r, p: props.find(p => p.id === edit.propId) || null } : null
  const firstOf = (types: string[]) => props.find(p => types.includes(p.type))
  const groupProp = props.find(p => p.id === view.groupBy) || firstOf(['status', 'select'])
  const dateProp = props.find(p => p.id === view.dateProp) || firstOf(['date'])
  const endProp = props.find(p => p.id === view.endProp)
  const visible = props.filter(p => !(view.hidden || []).includes(p.id))
  const open = (r: Page) => nav(`/p/${r.id}`)
  const cellTap = (r: Page, propId: string) => setEdit({ r, propId })

  return (
    <div className="dbv">
      <div className="dbv-tabs">
        {schema.views.map(v => (
          <button key={v.id} className={'dbv-tab' + (v.id === view.id ? ' on' : '')} onClick={() => v.id === view.id ? setViewMenu(true) : setViewId(v.id)}>
            {VIEW_META[v.type].icon()}{v.name}
          </button>
        ))}
        <button className="dbv-tab add" onClick={() => setAddView(true)} aria-label="添加视图"><Plus size={16} /></button>
      </div>
      <div className="dbv-bar">
        {searching
          ? <div className="row grow" style={{ background: 'var(--hov)', borderRadius: 8, height: 32, padding: '0 8px' }}>
            <MagnifyingGlass size={15} color="var(--tx3)" />
            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="搜索条目" style={{ flex: 1, border: 0, background: 'none', outline: 0, fontSize: 14 }} />
            <button onClick={() => { setQ(''); setSearching(false) }}><X size={15} /></button>
          </div>
          : <span className="grow faint" style={{ fontSize: 13 }}>{shown.length} 条{view.filters.length ? ` · ${view.filters.length} 个筛选` : ''}</span>}
        <button className={'icon-btn sm' + (view.filters.length ? ' act' : '')} onClick={() => setFilterOpen(true)} aria-label="筛选"><FunnelSimple size={19} /></button>
        <button className={'icon-btn sm' + (view.sorts.length ? ' act' : '')} onClick={() => setSortOpen(true)} aria-label="排序"><ArrowsDownUp size={19} /></button>
        {!searching && <button className="icon-btn sm" onClick={() => setSearching(true)} aria-label="搜索"><MagnifyingGlass size={19} /></button>}
        <button className="icon-btn sm" onClick={() => setViewCfg(true)} aria-label="视图设置"><GearSix size={19} /></button>
        <button className="btn primary" style={{ height: 32 }} onClick={() => newRow()}>新建</button>
      </div>

      {view.type === 'table' && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr>
              {visible.map(p => <th key={p.id} onClick={() => setPropCfg(p.id)} className={p.type === 'title' ? 'tt' : ''}><span className="row" style={{ gap: 6 }}>{TYPE_ICON[p.type]}{p.name}</span></th>)}
              <th className="addcol" onClick={() => setAddProp(true)}><Plus size={15} /></th>
            </tr></thead>
            <tbody>
              {shown.map(r => (
                <tr key={r.id}>
                  {visible.map(p => p.type === 'title'
                    ? <td key={p.id} className="tt" onClick={() => open(r)}><span className="row" style={{ gap: 6 }}>{r.icon && <span>{r.icon}</span>}<span className="serif ttl">{r.title || <span className="faint">无标题</span>}</span>{r.aiBy && <span className="ai-dot" title="AI 写入" />}</span></td>
                    : <td key={p.id} onClick={() => p.type === 'checkbox' ? setRowValue(r, p, !r.props[p.id]) : cellTap(r, p.id)}><PropValue r={r} p={p} compact /></td>)}
                  <td className="addcol" onClick={() => setRowMenu(r)}><DotsThree size={16} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="tbl-new" onClick={() => newRow({}, false)}><Plus size={15} /> 新建</button>
        </div>
      )}

      {view.type === 'list' && (
        <div className="lst">
          {shown.map(r => (
            <button key={r.id} className="lst-row" onClick={() => open(r)}>
              <span className="tree-ic"><PageIcon p={{ icon: r.icon, kind: 'page' }} /></span>
              <span className="serif grow ellipsis" style={{ fontWeight: 600 }}>{r.title || '无标题'}</span>{r.aiBy && <span className="ai-dot" title="AI 写入" />}
              {visible.filter(p => p.type !== 'title').slice(0, 2).map(p => <span key={p.id} className="lst-p"><PropValue r={r} p={p} compact /></span>)}
            </button>
          ))}
          <button className="tbl-new" onClick={() => newRow({}, false)}><Plus size={15} /> 新建</button>
        </div>
      )}

      {view.type === 'gallery' && (
        <div className="gal">
          {shown.map(r => (
            <button key={r.id} className="gal-card" onClick={() => open(r)}>
              <div className="gal-cover" style={r.cover ? { backgroundImage: `url(${r.cover})` } : undefined}>
                {!r.cover && <div className="gal-text">{(r.text || '').slice(0, 90) || <span className="faint">空白页</span>}</div>}
              </div>
              <div className="gal-body">
                <div className="serif ellipsis" style={{ fontWeight: 700, fontSize: 14.5 }}>{r.icon} {r.title || '无标题'}</div>
                <div className="gal-props">{visible.filter(p => p.type !== 'title').slice(0, 3).map(p => <PropValue key={p.id} r={r} p={p} compact />)}</div>
              </div>
            </button>
          ))}
          <button className="gal-card gal-new" onClick={() => newRow()}><Plus size={20} /> 新建</button>
        </div>
      )}

      {view.type === 'board' && (
        groupProp ? <Board rows={shown} groupProp={groupProp} visible={visible} onOpen={open} onNew={v => newRow({ [groupProp.id]: v })} onMove={(r, v) => setRowValue(r, groupProp, v)} />
          : <div className="empty">看板需要一个「单选」或「状态」属性来分组。<br /><button className="btn ghost" style={{ marginTop: 12 }} onClick={() => setAddProp(true)}>添加属性</button></div>
      )}

      {view.type === 'calendar' && (
        dateProp ? <Calendar rows={shown} dateProp={dateProp.id} onOpen={open} onNew={d => newRow({ [dateProp.id]: d })} />
          : <div className="empty">日历需要一个「日期」属性。<br /><button className="btn ghost" style={{ marginTop: 12 }} onClick={() => setAddProp(true)}>添加属性</button></div>
      )}

      {view.type === 'timeline' && (
        dateProp ? <Timeline rows={shown} startProp={dateProp.id} endProp={endProp?.id} onOpen={open} />
          : <div className="empty">时间线需要一个「日期」属性。<br /><button className="btn ghost" style={{ marginTop: 12 }} onClick={() => setAddProp(true)}>添加属性</button></div>
      )}

      {/* ---- sheets ---- */}
      <PropEditSheet open={!!edit} onClose={() => setEdit(null)} r={editing?.r || null} p={editing?.p || null} dbPage={page} />
      <PropConfigSheet open={!!propCfg} onClose={() => setPropCfg(null)} dbPage={page} propId={propCfg}
        onSort={dir => upView({ sorts: [{ propId: propCfg!, dir }, ...view.sorts.filter(s => s.propId !== propCfg)] })}
        onHide={() => upView({ hidden: [...(view.hidden || []), propCfg!] })} />
      <AddPropSheet open={addProp} onClose={() => setAddProp(false)} dbPage={page} />
      <ActionSheet open={!!rowMenu} onClose={() => setRowMenu(null)} title={rowMenu?.title || '无标题'} items={rowMenu ? [
        { label: '打开', onClick: () => open(rowMenu) },
        { label: '删除', danger: true, icon: <Trash size={18} />, onClick: () => trashPage(rowMenu.id) },
      ] : []} />

      <FilterSheet open={filterOpen} onClose={() => setFilterOpen(false)} view={view} page={page} onChange={filters => upView({ filters })} />

      <Sheet open={sortOpen} onClose={() => setSortOpen(false)} title="排序">
        {view.sorts.map((s, i) => (
          <div key={i} className="row" style={{ marginBottom: 8 }}>
            <select className="field grow" value={s.propId} onChange={e => upView({ sorts: view.sorts.map((x, j) => j === i ? { ...x, propId: e.target.value } : x) })}>
              {props.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select className="field" style={{ width: 90 }} value={s.dir} onChange={e => upView({ sorts: view.sorts.map((x, j) => j === i ? { ...x, dir: e.target.value as 'asc' | 'desc' } : x) })}>
              <option value="asc">升序</option><option value="desc">降序</option>
            </select>
            <button className="icon-btn" onClick={() => upView({ sorts: view.sorts.filter((_, j) => j !== i) })}><X size={16} /></button>
          </div>
        ))}
        <button className="pill" onClick={() => upView({ sorts: [...view.sorts, { propId: props[0].id, dir: 'asc' }] })}><Plus size={14} /> 添加排序</button>
        {!view.sorts.length && <p className="faint" style={{ fontSize: 13 }}>没有排序时，按创建顺序显示。</p>}
      </Sheet>

      <Sheet open={addView} onClose={() => setAddView(false)} title="添加视图">
        <div className="menu">
          {(Object.keys(VIEW_META) as ViewType[]).map(t => (
            <button key={t} className="menu-item" onClick={async () => {
              const v: DbView = { id: nanoid(8), name: VIEW_META[t].name, type: t, filters: [], sorts: [] }
              await saveSchema(page, { ...schema, views: [...schema.views, v] }); setViewId(v.id); setAddView(false)
            }}><span className="mi-icon">{VIEW_META[t].icon(20)}</span>{VIEW_META[t].name}</button>
          ))}
        </div>
      </Sheet>

      <ActionSheet open={viewMenu} onClose={() => setViewMenu(false)} title={view.name} items={[
        { label: '重命名视图', onClick: async () => { const t = await dlg.prompt('视图名称', view.name); if (t) upView({ name: t }) } },
        { label: '视图设置', onClick: () => setViewCfg(true) },
        { label: '复制视图', onClick: async () => { const v = { ...view, id: nanoid(8), name: view.name + ' 副本' }; await saveSchema(page, { ...schema, views: [...schema.views, v] }); setViewId(v.id) } },
        ...(schema.views.length > 1 ? [{ label: '删除视图', danger: true, onClick: async () => { if (await dlg.confirm(`删除视图「${view.name}」？条目不会被删除。`, '删除', true)) { await saveSchema(page, { ...schema, views: schema.views.filter(v => v.id !== view.id) }); setViewId(schema.views[0].id) } } }] : []),
      ]} />

      <Sheet open={viewCfg} onClose={() => setViewCfg(false)} title={`${view.name} · 设置`}>
        <label className="lab">布局</label>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          {(Object.keys(VIEW_META) as ViewType[]).map(t => <button key={t} className={'pill' + (view.type === t ? ' on' : '')} onClick={() => upView({ type: t })}>{VIEW_META[t].icon(14)}{VIEW_META[t].name}</button>)}
        </div>
        {view.type === 'board' && <>
          <label className="lab">分组依据</label>
          <select className="field" value={groupProp?.id || ''} onChange={e => upView({ groupBy: e.target.value })}>
            {props.filter(p => p.type === 'select' || p.type === 'status').map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </>}
        {(view.type === 'calendar' || view.type === 'timeline') && <>
          <label className="lab">{view.type === 'timeline' ? '开始日期' : '按此日期显示'}</label>
          <select className="field" value={dateProp?.id || ''} onChange={e => upView({ dateProp: e.target.value })}>
            {props.filter(p => p.type === 'date').map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </>}
        {view.type === 'timeline' && <>
          <label className="lab">结束日期（可选）</label>
          <select className="field" value={endProp?.id || ''} onChange={e => upView({ endProp: e.target.value || undefined })}>
            <option value="">无（只显示一天）</option>
            {props.filter(p => p.type === 'date' && p.id !== dateProp?.id).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </>}
        <label className="lab">属性显示</label>
        <div className="menu">
          {props.map(p => {
            const hid = (view.hidden || []).includes(p.id)
            return (
              <div key={p.id} className="menu-item">
                <span className="mi-icon">{TYPE_ICON[p.type]}</span>
                <button className="grow" style={{ textAlign: 'left' }} onClick={() => { setViewCfg(false); setPropCfg(p.id) }}>{p.name} <span className="faint" style={{ fontSize: 12 }}>{TYPE_NAME[p.type]}</span></button>
                {p.type !== 'title' && <button onClick={() => upView({ hidden: hid ? (view.hidden || []).filter(x => x !== p.id) : [...(view.hidden || []), p.id] })} aria-label={hid ? '显示' : '隐藏'}>{hid ? <EyeSlash size={18} color="var(--tx3)" /> : <Eye size={18} />}</button>}
              </div>
            )
          })}
        </div>
        <button className="pill" style={{ marginTop: 8 }} onClick={() => { setViewCfg(false); setAddProp(true) }}><Plus size={14} /> 新建属性</button>
      </Sheet>
    </div>
  )
}

function FilterSheet({ open, onClose, view, page, onChange }: { open: boolean; onClose: () => void; view: DbView; page: Page; onChange: (f: FilterRule[]) => void }) {
  const props = page.schema!.props
  return (
    <Sheet open={open} onClose={onClose} title="筛选">
      {view.filters.map((f, i) => {
        const p = props.find(x => x.id === f.propId); if (!p) return null
        const ops = OPS[p.type]
        const needVal = !['empty', 'notEmpty', 'checked', 'unchecked'].includes(f.op)
        const set = (patch: Partial<FilterRule>) => onChange(view.filters.map((x, j) => j === i ? { ...x, ...patch } : x))
        return (
          <div key={i} className="flt">
            <div className="row">
              <select className="field grow" value={f.propId} onChange={e => { const np = props.find(x => x.id === e.target.value)!; set({ propId: np.id, op: OPS[np.type][0][0], value: '' }) }}>
                {props.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <select className="field" style={{ width: 100 }} value={f.op} onChange={e => set({ op: e.target.value as FilterRule['op'] })}>
                {ops.map(([o, l]) => <option key={o} value={o}>{l}</option>)}
              </select>
              <button className="icon-btn" onClick={() => onChange(view.filters.filter((_, j) => j !== i))}><X size={16} /></button>
            </div>
            {needVal && (p.type === 'select' || p.type === 'status' || p.type === 'multi'
              ? <div className="row" style={{ flexWrap: 'wrap', marginTop: 8, gap: 6 }}>{p.options?.map(o => <button key={o.id} onClick={() => set({ value: o.id })} style={{ opacity: f.value === o.id ? 1 : .45 }}><Tag name={o.name} color={o.color} dot={p.type === 'status'} /></button>)}</div>
              : <input className="field" style={{ marginTop: 8 }} type={p.type === 'date' ? 'date' : p.type === 'number' ? 'number' : 'text'} value={f.value || ''} onChange={e => set({ value: e.target.value })} placeholder="值" />)}
          </div>
        )
      })}
      <button className="pill" onClick={() => onChange([...view.filters, { propId: props[0].id, op: 'contains', value: '' }])}><Plus size={14} /> 添加筛选</button>
      {!!view.filters.length && <button className="pill" style={{ marginLeft: 8 }} onClick={() => onChange([])}>清除全部</button>}
      <p className="faint" style={{ fontSize: 13 }}>所有条件同时满足的条目才会显示。</p>
    </Sheet>
  )
}

/* ---------------- Board ---------------- */
function Board({ rows, groupProp, visible, onOpen, onNew, onMove }: { rows: Page[]; groupProp: any; visible: any[]; onOpen: (r: Page) => void; onNew: (v: string | null) => void; onMove: (r: Page, v: string | null) => void }) {
  const [mv, setMv] = useState<Page | null>(null)
  const [drag, setDrag] = useState<string | null>(null)
  const cols: { id: string | null; name: string; color: any }[] = [...(groupProp.options || []).map((o: any) => ({ id: o.id, name: o.name, color: o.color })), { id: null, name: `无${groupProp.name}`, color: 'gray' }]
  return (
    <div className="board">
      {cols.map(c => {
        const items = rows.filter(r => (r.props[groupProp.id] ?? null) === c.id || (c.id === null && !groupProp.options?.some((o: any) => o.id === r.props[groupProp.id])))
        if (c.id === null && !items.length) return null
        return (
          <div key={c.id ?? 'none'} className="bcol" style={{ background: `color-mix(in srgb, var(--t-${c.color}-bg) 35%, #fff)` }}
            onDragOver={e => e.preventDefault()} onDrop={() => { const r = rows.find(x => x.id === drag); if (r) onMove(r, c.id); setDrag(null) }}>
            <div className="bcol-h"><Tag name={c.name} color={c.color} dot={groupProp.type === 'status'} /><span className="faint" style={{ fontSize: 13 }}>{items.length}</span><span className="grow" /><button onClick={() => onNew(c.id)} aria-label="新建"><Plus size={16} color="var(--tx3)" /></button></div>
            {items.map(r => (
              <div key={r.id} className="bcard" draggable onDragStart={() => setDrag(r.id)} onClick={() => onOpen(r)}>
                {r.cover && <div className="bcard-cover" style={{ backgroundImage: `url(${r.cover})` }} />}
                <div className="bcard-body">
                  <div className="serif" style={{ fontWeight: 600, fontSize: 15 }}>{r.icon} {r.title || '无标题'}</div>
                  <div className="gal-props">{visible.filter((p: any) => p.type !== 'title' && p.id !== groupProp.id).slice(0, 3).map((p: any) => <PropValue key={p.id} r={r} p={p} compact />)}</div>
                </div>
                <button className="bcard-move" onClick={e => { e.stopPropagation(); setMv(r) }} aria-label="移动"><DotsThree size={18} /></button>
              </div>
            ))}
            <button className="tbl-new" onClick={() => onNew(c.id)}><Plus size={15} /> 新建</button>
          </div>
        )
      })}
      <Sheet open={!!mv} onClose={() => setMv(null)} title="移动到">
        <div className="menu">{cols.map(c => <button key={c.id ?? 'n'} className="menu-item" onClick={() => { onMove(mv!, c.id); setMv(null) }}><Tag name={c.name} color={c.color} dot={groupProp.type === 'status'} /></button>)}</div>
      </Sheet>
    </div>
  )
}

/* ---------------- Calendar ---------------- */
function Calendar({ rows, dateProp, onOpen, onNew }: { rows: Page[]; dateProp: string; onOpen: (r: Page) => void; onNew: (d: string) => void }) {
  const [cur, setCur] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [day, setDay] = useState<string | null>(null)
  const start = new Date(cur); start.setDate(1 - cur.getDay())
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d })
  const weeks = cells[35].getMonth() !== cur.getMonth() ? 5 : 6
  const by: Record<string, Page[]> = {}
  for (const r of rows) { const v = r.props[dateProp] as string; if (v) (by[v] ||= []).push(r) }
  const today = ymd(new Date())
  return (
    <div className="cal">
      <div className="cal-h">
        <span className="serif" style={{ fontSize: 20, fontWeight: 700 }}>{cur.getFullYear()}年{cur.getMonth() + 1}月</span>
        <span className="grow" />
        <button className="btn ghost" style={{ height: 30 }} onClick={() => { const d = new Date(); setCur(new Date(d.getFullYear(), d.getMonth(), 1)) }}>今天</button>
        <button className="icon-btn sm" onClick={() => setCur(new Date(cur.getFullYear(), cur.getMonth() - 1, 1))} aria-label="上个月"><CaretLeft size={18} /></button>
        <button className="icon-btn sm" onClick={() => setCur(new Date(cur.getFullYear(), cur.getMonth() + 1, 1))} aria-label="下个月"><CaretRight size={18} /></button>
      </div>
      <div className="cal-grid">
        {'日一二三四五六'.split('').map(w => <div key={w} className="cal-w">{w}</div>)}
        {cells.slice(0, weeks * 7).map(d => {
          const k = ymd(d), items = by[k] || []
          return (
            <button key={k} className={'cal-c' + (d.getMonth() !== cur.getMonth() ? ' out' : '')} onClick={() => setDay(k)}>
              <span className={'cal-n' + (k === today ? ' today' : '')}>{d.getDate()}</span>
              {items.slice(0, 2).map(r => <span key={r.id} className="cal-ev ellipsis">{r.title || '无标题'}</span>)}
              {items.length > 2 && <span className="cal-more">+{items.length - 2}</span>}
            </button>
          )
        })}
      </div>
      <Sheet open={!!day} onClose={() => setDay(null)} title={day ? `${parseYmd(day).getMonth() + 1}月${parseYmd(day).getDate()}日` : ''}>
        <div className="menu">
          {(day && by[day] || []).map(r => <button key={r.id} className="menu-item" onClick={() => onOpen(r)}><span className="mi-icon"><PageIcon p={{ icon: r.icon, kind: 'page' }} /></span><span className="serif">{r.title || '无标题'}</span></button>)}
        </div>
        {day && !(by[day] || []).length && <p className="faint" style={{ fontSize: 14 }}>这天还没有条目。</p>}
        <button className="btn primary" style={{ marginTop: 10 }} onClick={() => day && onNew(day)}><Plus size={16} /> 在这天新建</button>
      </Sheet>
    </div>
  )
}

/* ---------------- Timeline ---------------- */
function Timeline({ rows, startProp, endProp, onOpen }: { rows: Page[]; startProp: string; endProp?: string; onOpen: (r: Page) => void }) {
  const DAY = 36, ROW = 40, LABEL = 120
  const items = rows.map(r => {
    const s = r.props[startProp] as string | undefined, e = (endProp ? r.props[endProp] : null) as string | undefined
    return s ? { r, s: parseYmd(s), e: e && e >= s ? parseYmd(e) : parseYmd(s) } : null
  }).filter(Boolean) as { r: Page; s: Date; e: Date }[]
  const undated = rows.length - items.length
  const now = new Date(); now.setHours(0, 0, 0, 0)
  const min = new Date(Math.min(now.getTime(), ...items.map(i => i.s.getTime()))); min.setDate(min.getDate() - 3)
  const max = new Date(Math.max(now.getTime(), ...items.map(i => i.e.getTime()))); max.setDate(max.getDate() + 7)
  const days = Math.round((max.getTime() - min.getTime()) / 864e5) + 1
  const x = (d: Date) => Math.round((d.getTime() - min.getTime()) / 864e5) * DAY
  const dayList = Array.from({ length: days }, (_, i) => { const d = new Date(min); d.setDate(min.getDate() + i); return d })
  return (
    <div className="tl">
      <div className="tl-labels" style={{ width: LABEL }}>
        <div className="tl-head" />
        {items.map(({ r }) => <button key={r.id} className="tl-label serif ellipsis" style={{ height: ROW }} onClick={() => onOpen(r)}>{r.title || '无标题'}</button>)}
      </div>
      <div className="tl-scroll" ref={el => { if (el && !el.dataset.init) { el.scrollLeft = Math.max(0, x(now) - 60); el.dataset.init = '1' } }}>
        <div style={{ width: days * DAY, position: 'relative' }}>
          <div className="tl-head row" style={{ gap: 0 }}>
            {dayList.map(d => <div key={+d} className={'tl-day' + (d.getDay() === 0 || d.getDay() === 6 ? ' we' : '')} style={{ width: DAY }}>
              {d.getDate() === 1 || +d === +min ? <span className="tl-m">{d.getMonth() + 1}月</span> : null}{d.getDate()}
            </div>)}
          </div>
          <div style={{ position: 'relative', height: items.length * ROW }}>
            {dayList.map(d => <div key={+d} className={'tl-col' + (d.getDay() === 0 || d.getDay() === 6 ? ' we' : '')} style={{ left: x(d), width: DAY }} />)}
            <div className="tl-now" style={{ left: x(now) + DAY / 2 }} />
            {items.map(({ r, s, e }, i) => {
              const w = x(e) - x(s) + DAY - 6, narrow = w < 90
              return (
                <button key={r.id} className={'tl-bar' + (narrow ? ' narrow' : '')} style={{ left: x(s) + 3, width: w, top: i * ROW + 7 }} onClick={() => onOpen(r)}>
                  {narrow ? <span className="tl-out">{r.title || '无标题'}</span> : <span className="ellipsis">{r.title || '无标题'}</span>}
                </button>
              )
            })}
          </div>
        </div>
      </div>
      {!items.length && <div className="empty" style={{ position: 'absolute', inset: 0 }}>还没有带日期的条目</div>}
      {undated > 0 && <div className="tl-undated faint">{undated} 条没有日期，未显示</div>}
    </div>
  )
}

export { textValue }
