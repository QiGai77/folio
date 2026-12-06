import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { MagnifyingGlass, GearSix, CaretRight, Plus, DotsThree, FileText, Table, Star, PencilSimple, Copy, Trash, ArrowsOutCardinal, FilePlus, CaretDown } from '@phosphor-icons/react'
import { db, createPage, createDatabase, trashPage, duplicatePage, updatePage, type Page } from '../db'
import { useSettings, setSetting } from '../lib/settings'
import { ActionSheet, Sheet, useDialog, useToast, ago } from '../components/ui'
import SearchSheet from './Search'
import './home.css'

export function PageIcon({ p, size = 18 }: { p: Pick<Page, 'icon' | 'kind'>; size?: number }) {
  if (p.icon) return <span style={{ fontSize: size, lineHeight: 1 }}>{p.icon}</span>
  return p.kind === 'database' ? <Table size={size} color="var(--tx2)" /> : <FileText size={size} color="var(--tx2)" />
}

function TreeItem({ p, depth, onMenu }: { p: Page; depth: number; onMenu: (p: Page) => void }) {
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const kids = useLiveQuery(() => open ? db.pages.where('parentId').equals(p.id).filter(x => !x.deletedAt && !x.dbId).sortBy('order') : [], [open, p.id])
  const hasKids = useLiveQuery(() => db.pages.where('parentId').equals(p.id).filter(x => !x.deletedAt && !x.dbId).count(), [p.id])
  return (
    <>
      <div className="tree-row" style={{ paddingLeft: 12 + depth * 22 }}>
        <button className="tree-caret" onClick={() => setOpen(!open)} aria-label={open ? '收起' : '展开'}>
          {open ? <CaretDown size={13} weight="bold" /> : <CaretRight size={13} weight="bold" style={{ opacity: hasKids ? 1 : .35 }} />}
        </button>
        <button className="tree-main" onClick={() => nav(`/p/${p.id}`)}>
          <span className="tree-ic"><PageIcon p={p} /></span>
          <span className={'ellipsis' + (depth === 0 ? ' tree-t0' : '')}>{p.title || '无标题'}</span>
        </button>
        <button className="tree-more" onClick={() => onMenu(p)} aria-label="更多"><DotsThree size={20} weight="bold" /></button>
      </div>
      {open && kids?.map(k => <TreeItem key={k.id} p={k} depth={depth + 1} onMenu={onMenu} />)}
      {open && kids && !kids.length && <div className="tree-empty" style={{ paddingLeft: 48 + depth * 22 }}>没有子页面</div>}
    </>
  )
}

export default function Home() {
  const nav = useNavigate()
  const s = useSettings()
  const dlg = useDialog(); const toast = useToast()
  const [search, setSearch] = useState(false)
  const [menu, setMenu] = useState<Page | null>(null)
  const [mover, setMover] = useState<Page | null>(null)
  const [wsMenu, setWsMenu] = useState(false)
  const roots = useLiveQuery(() => db.pages.filter(p => !p.deletedAt && !p.parentId && !p.dbId).sortBy('order'), [])
  const recent = useLiveQuery(() => db.pages.orderBy('visitedAt').reverse().filter(p => !p.deletedAt).limit(10).toArray(), [])
  const favs = useLiveQuery(() => db.pages.where('favorite').equals(1).filter(p => !p.deletedAt).toArray(), [])
  const allPages = useLiveQuery(() => mover ? db.pages.filter(p => !p.deletedAt && !p.dbId && p.kind === 'page').toArray() : [], [mover])

  const add = async (kind: 'page' | 'database', parentId: string | null = null) => {
    const p = kind === 'page' ? await createPage({ parentId }) : await createDatabase({ parentId, title: '' })
    nav(`/p/${p.id}?new=1`)
  }
  const initial = (s.workspace || '我').trim().slice(0, 1)

  return (
    <div className="screen">
      <header className="home-head pad">
        <button className="ws" onClick={() => setWsMenu(true)}>
          <span className="ws-av">{initial}</span>
          <span className="ws-name ellipsis">{s.workspace}</span>
          <CaretDown size={13} color="var(--tx2)" />
        </button>
        <span className="grow" />
        <button className="icon-btn" onClick={() => setSearch(true)} aria-label="搜索"><MagnifyingGlass size={23} /></button>
        <button className="icon-btn" onClick={() => nav('/me/settings')} aria-label="设置"><GearSix size={23} /></button>
      </header>

      {!!recent?.length && (
        <section>
          <p className="sec-label pad" style={{ margin: '18px 0 10px' }}>最近访问</p>
          <div className="recent">
            {recent.map(p => (
              <button key={p.id} className="rc" onClick={() => nav(`/p/${p.id}`)}>
                <div className="rc-cover" style={p.cover ? { backgroundImage: `url(${p.cover})` } : undefined} />
                <div className="rc-ic"><PageIcon p={p} size={22} /></div>
                <div className="rc-t serif ellipsis">{p.title || '无标题'}</div>
                <div className="rc-d">{ago(p.visitedAt)}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {!!favs?.length && (
        <section style={{ marginTop: 22 }}>
          <p className="sec-label pad" style={{ marginBottom: 4 }}>收藏</p>
          {favs.map(p => (
            <button key={p.id} className="tree-row tree-main" style={{ paddingLeft: 20 }} onClick={() => nav(`/p/${p.id}`)}>
              <span className="tree-ic"><PageIcon p={p} /></span><span className="ellipsis">{p.title || '无标题'}</span>
            </button>
          ))}
        </section>
      )}

      <section style={{ marginTop: 22 }}>
        <div className="row pad" style={{ marginBottom: 4 }}>
          <p className="sec-label grow">私人</p>
          <button className="icon-btn" style={{ width: 32, height: 32 }} onClick={() => add('page')} aria-label="新建页面"><Plus size={18} /></button>
        </div>
        {roots?.map(p => <TreeItem key={p.id} p={p} depth={0} onMenu={setMenu} />)}
        {roots && !roots.length && (
          <div className="home-empty pad">
            <p className="serif" style={{ fontSize: 20, fontWeight: 700, margin: '8px 0 6px' }}>从一页开始</p>
            <p className="muted" style={{ fontSize: 14, lineHeight: 1.7, margin: 0 }}>新建一页课堂笔记，或者建一个数据库来管理习题、复习计划。</p>
            <div className="row" style={{ marginTop: 16 }}>
              <button className="btn primary" onClick={() => add('page')}><FilePlus size={17} /> 新建页面</button>
              <button className="btn ghost" onClick={() => add('database')}><Table size={17} /> 新建数据库</button>
            </div>
          </div>
        )}
        {!!roots?.length && (
          <div className="row" style={{ paddingLeft: 20 }}>
            <button className="tree-add" onClick={() => add('page')}><Plus size={15} /> 添加页面</button>
            <button className="tree-add" onClick={() => add('database')}><Table size={15} /> 添加数据库</button>
          </div>
        )}
      </section>

      <SearchSheet open={search} onClose={() => setSearch(false)} />

      <ActionSheet open={!!menu} onClose={() => setMenu(null)} title={menu?.title || '无标题'} items={menu ? [
        { icon: <FilePlus size={20} />, label: '添加子页面', onClick: () => add('page', menu.id) },
        { icon: <Table size={20} />, label: '添加子数据库', onClick: () => add('database', menu.id) },
        { icon: <PencilSimple size={20} />, label: '重命名', onClick: async () => { const t = await dlg.prompt('重命名', menu.title); if (t !== null) updatePage(menu.id, { title: t }) } },
        { icon: <Star size={20} weight={menu.favorite ? 'fill' : 'regular'} />, label: menu.favorite ? '取消收藏' : '收藏', onClick: () => updatePage(menu.id, { favorite: menu.favorite ? 0 : 1 }) },
        { icon: <Copy size={20} />, label: '创建副本', onClick: async () => { await duplicatePage(menu.id); toast('已创建副本') } },
        { icon: <ArrowsOutCardinal size={20} />, label: '移动到…', onClick: () => setMover(menu) },
        { icon: <Trash size={20} />, label: '移到回收站', danger: true, onClick: async () => { await trashPage(menu.id); toast('已移到回收站') } },
      ] : []} />

      <Sheet open={!!mover} onClose={() => setMover(null)} title="移动到">
        <div className="menu">
          <button className="menu-item" onClick={async () => { await updatePage(mover!.id, { parentId: null }); setMover(null); toast('已移到顶层') }}>顶层（私人）</button>
          {allPages?.filter(p => p.id !== mover?.id).map(p => (
            <button key={p.id} className="menu-item" onClick={async () => {
              // prevent cycles
              let cur: Page | undefined = p
              while (cur) { if (cur.id === mover!.id) { toast('不能移到自己的子页面里'); return } cur = cur.parentId ? await db.pages.get(cur.parentId) : undefined }
              await updatePage(mover!.id, { parentId: p.id }); setMover(null); toast(`已移到「${p.title || '无标题'}」`)
            }}><span className="mi-icon"><PageIcon p={p} /></span>{p.title || '无标题'}</button>
          ))}
        </div>
      </Sheet>

      <ActionSheet open={wsMenu} onClose={() => setWsMenu(false)} title="工作空间" items={[
        { icon: <PencilSimple size={20} />, label: '重命名工作空间', onClick: async () => { const t = await dlg.prompt('工作空间名称', s.workspace); if (t) setSetting('workspace', t) } },
        { icon: <Trash size={20} />, label: '回收站', onClick: () => nav('/me/trash') },
      ]} />
    </div>
  )
}
