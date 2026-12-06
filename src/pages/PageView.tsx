import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CaretLeft, Export, DotsThree, Smiley, Image as ImageIcon, Star, ClockCounterClockwise, Trash, FileArrowDown, Printer, Copy, Plus, ArrowCounterClockwise, Code as CodeIcon, Browser, PaintBrush, Eye } from '@phosphor-icons/react'
import { db, updatePage, createPage, createDatabase, trashPage, duplicatePage, snapshot, restorePage, type Page } from '../db'
import Editor, { fileToDataURL } from '../editor/Editor'
import DatabaseView from '../database/DatabaseView'
import { PropValue, PropEditSheet, AddPropSheet, TYPE_ICON } from '../database/props'
import { ActionSheet, EmojiPicker, Sheet, useToast, useDialog, ago } from '../components/ui'
import { useSettings } from '../lib/settings'
import { pageToMarkdown, download } from '../lib/markdown'
import { PageIcon } from './Home'
import PageAI from './PageAI'
import { registerFlusher, onAiEdit, lastAiEdit, clearAiEdit } from '../ai/bus'
import type { Editor as TEditor } from '@tiptap/react'
import { HtmlFrame } from '../run/RunOutput'
import { pageCss, pageScope, htmlText } from '../lib/theme'
import './page.css'

function Crumbs({ page }: { page: Page }) {
  const nav = useNavigate()
  const chain = useLiveQuery(async () => {
    const out: Page[] = []
    let cur = page.dbId ? await db.pages.get(page.dbId) : page.parentId ? await db.pages.get(page.parentId) : undefined
    while (cur && out.length < 4) { out.unshift(cur); cur = cur.dbId ? await db.pages.get(cur.dbId) : cur.parentId ? await db.pages.get(cur.parentId) : undefined }
    return out
  }, [page.parentId, page.dbId])
  if (!chain?.length) return null
  return (
    <div className="crumbs ellipsis">
      {chain.map(c => <button key={c.id} onClick={() => nav(`/p/${c.id}`)}>{c.icon} {c.title || '无标题'}</button>).reduce<React.ReactNode[]>((a, b, i) => i ? [...a, <span key={'s' + i}> / </span>, b] : [b], [])}
    </div>
  )
}

export default function PageView() {
  const { id = '' } = useParams()
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const toast = useToast(); const dlg = useDialog()
  const s = useSettings()
  const page = useLiveQuery(() => db.pages.get(id), [id])
  const parentDb = useLiveQuery(() => page?.dbId ? db.pages.get(page.dbId) : undefined, [page?.dbId])
  const [menu, setMenu] = useState(false); const [emoji, setEmoji] = useState(false); const [history, setHistory] = useState(false)
  const [editProp, setEditProp] = useState<string | null>(null); const [addProp, setAddProp] = useState(false)
  const coverRef = useRef<HTMLInputElement>(null)
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const saveT = useRef<number>(0)
  const pending = useRef<{ content: unknown; text: string } | null>(null)
  const isNew = sp.get('new') === '1'
  const [title, setTitle] = useState<string | null>(null)
  const titleT = useRef<number>(0)
  useEffect(() => { setTitle(null) }, [id])
  const edRef = useRef<TEditor | null>(null)
  const [aiN, setAiN] = useState(0)
  const [edFocus, setEdFocus] = useState(false)
  const [src, setSrc] = useState<string | null>(null)
  const srcT = useRef<number>(0)
  useEffect(() => { setSrc(null) }, [id])
  const flushRef = useRef<() => Promise<void>>(async () => {})
  useEffect(() => registerFlusher(id, () => flushRef.current()), [id])
  const applyMarks = (idx: number[]) => {
    const e = edRef.current; if (!e) return
    ;(e.storage as any).aiMarks.idx = idx
    e.view.dispatch(e.state.tr.setMeta('aiMarks', true))
  }
  useEffect(() => {
    setAiN(lastAiEdit(id)?.changed.length || 0)
    return onAiEdit(async ev => {
      if (ev.pageId !== id) return
      const fresh = await db.pages.get(id)
      const e = edRef.current
      if (e && fresh) { clearTimeout(saveT.current); pending.current = null; e.commands.setContent((fresh.content as object) || '', { emitUpdate: false }); applyMarks(ev.changed) }
      setAiN(ev.changed.length)
    })
  }, [id]) // eslint-disable-line
  const undoAi = async () => {
    const ev = lastAiEdit(id); if (!ev) return
    await snapshot(id)
    await updatePage(id, { content: ev.prev, text: ev.prevText })
    edRef.current?.commands.setContent((ev.prev as object) || '', { emitUpdate: false })
    applyMarks([]); clearAiEdit(id); setAiN(0); toast('已撤销 AI 的修改')
  }
  const keepAi = () => { applyMarks([]); clearAiEdit(id); setAiN(0) }

  useEffect(() => { if (id) db.pages.update(id, { visitedAt: Date.now() }) }, [id])
  useEffect(() => { if (isNew && titleRef.current) titleRef.current.focus() }, [isNew, page?.id])
  useEffect(() => {
    const el = titleRef.current; if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px' }
  }, [page?.title, title])
  const flush = async () => {
    if (!pending.current) return
    const p = pending.current; pending.current = null
    await updatePage(id, { content: p.content, text: p.text }); snapshot(id)
  }
  flushRef.current = async () => { clearTimeout(saveT.current); await flush() }
  useEffect(() => () => { clearTimeout(saveT.current); flush() }, [id]) // eslint-disable-line
  useEffect(() => { const f = () => { if (document.visibilityState === 'hidden') flush() }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }) // eslint-disable-line

  const snaps = useLiveQuery(() => history ? db.snapshots.where('pageId').equals(id).reverse().sortBy('at') : [], [history, id])

  if (page === undefined) return <div className="screen" />
  if (!page) return <div className="screen"><div className="empty">页面不存在或已被永久删除。<br /><button className="btn ghost" style={{ marginTop: 12 }} onClick={() => nav('/')}>回到首页</button></div></div>

  const onChange = (content: unknown, text: string) => {
    pending.current = { content, text }
    clearTimeout(saveT.current); saveT.current = window.setTimeout(flush, 600)
  }
  const back = () => (window.history.length > 1 ? nav(-1) : nav('/'))
  const newSub = async (kind: 'page' | 'database') => {
    await flush()
    const p = kind === 'page' ? await createPage({ parentId: page.id }) : await createDatabase({ parentId: page.id })
    return p.id
  }
  const share = async () => {
    await flush()
    const md = await pageToMarkdown((await db.pages.get(id))!)
    const name = (page.title || '无标题') + '.md'
    const file = new File([md], name, { type: 'text/markdown' })
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: page.title }) } catch { /* cancelled */ } }
    else if (navigator.share) { try { await navigator.share({ title: page.title, text: md }) } catch { /* */ } }
    else { await navigator.clipboard.writeText(md); toast('已复制为 Markdown') }
  }
  const schemaProps = parentDb?.schema?.props.filter(p => p.type !== 'title') || []
  const isHtml = page.kind === 'page' && typeof page.html === 'string'
  const styleEl = page.style && (page.style.css || page.style.vars) ? <style>{pageCss(page.id, page.style)}</style> : null
  const toHtml = async () => {
    await flush()
    const body = (page.text || '').split('\n').filter(Boolean).map(l => `  <p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`).join('\n')
    await updatePage(page.id, { html: `<!doctype html>\n<html lang="zh-CN">\n<head>\n<style>\n  body { max-width: 640px; margin: 0 auto; padding: 72px 20px 40px; font: 17px/1.75 'Noto Serif SC', serif; color: #37352F; }\n  h1 { font-size: 30px; }\n</style>\n</head>\n<body>\n  <h1>${(page.title || '无标题').replace(/</g, '&lt;')}</h1>\n${body}\n</body>\n</html>\n`, htmlPrev: '' })
    setSrc(null); toast('已转为整页 HTML，可以让 AI 来设计它')
  }
  const styleItems = page.style && (page.style.css || page.style.vars) ? [{ icon: <PaintBrush size={20} />, label: '恢复默认样式', onClick: () => db.pages.update(page.id, { style: undefined }) }] : []

  if (isHtml) {
    const html = page.html as string
    return (
      <div className={'screen no-tab page htmlpage ' + pageScope(page.id)}>
        <div className="page-nav">
          <button className="glass glass-btn" onClick={back} aria-label="返回"><CaretLeft size={22} weight="bold" /></button>
          <span className="grow" />
          {src !== null && <span className="glass html-tag"><CodeIcon size={14} />源码</span>}
          <span className="grow" />
          <div className="glass nav-pair">
            <button onClick={() => setSrc(src === null ? html : null)} aria-label={src === null ? '查看源码' : '预览'}>{src === null ? <CodeIcon size={20} /> : <Eye size={20} />}</button>
            <button onClick={() => setMenu(true)} aria-label="更多"><DotsThree size={22} weight="bold" /></button>
          </div>
        </div>
        {src === null
          ? <HtmlFrame key={page.updatedAt} html={html} fill className="html-full" title={page.title || 'HTML 页面'} />
          : <textarea className="html-src" spellCheck={false} value={src} onChange={e => {
              const v = e.target.value; setSrc(v); clearTimeout(srcT.current)
              srcT.current = window.setTimeout(() => updatePage(page.id, { html: v, text: htmlText(v) }), 500)
            }} />}
        {!page.deletedAt && <PageAI page={page} hidden={src !== null} onUndo={() => {}} canUndo={false} />}
        <EmojiPicker open={emoji} onClose={() => setEmoji(false)} onPick={e => updatePage(page.id, { icon: e })} />
        <ActionSheet open={menu} onClose={() => setMenu(false)} title={page.title || 'HTML 页面'} items={[
          { icon: <Smiley size={20} />, label: '改标题和图标', onClick: async () => { const v = await dlg.prompt('页面标题', page.title); if (v != null) updatePage(page.id, { title: v }); setEmoji(true) } },
          ...(page.htmlPrev ? [{ icon: <ArrowCounterClockwise size={20} />, label: '撤销上次 AI 修改', onClick: () => updatePage(page.id, { html: page.htmlPrev, htmlPrev: html, text: htmlText(page.htmlPrev!) }) }] : []),
          { icon: <Star size={20} weight={page.favorite ? 'fill' : 'regular'} />, label: page.favorite ? '取消收藏' : '收藏', onClick: () => updatePage(page.id, { favorite: page.favorite ? 0 : 1 }) },
          { icon: <FileArrowDown size={20} />, label: '导出 HTML', onClick: () => download((page.title || '页面') + '.html', html, 'text/html') },
          { icon: <Browser size={20} />, label: '在浏览器中打开', onClick: () => { const u = URL.createObjectURL(new Blob([html], { type: 'text/html' })); window.open(u, '_blank') } },
          { icon: <FileText20 />, label: '转回普通页面', onClick: async () => { if (await dlg.confirm('转回普通页面？HTML 源码会保留在历史里，可以再转回来。', '转回')) updatePage(page.id, { html: undefined, htmlPrev: html }) } },
          { icon: <Trash size={20} />, label: '移到回收站', danger: true, onClick: async () => { await trashPage(page.id); toast('已移到回收站'); back() } },
        ]} />
      </div>
    )
  }

  return (
    <div className={'screen no-tab page ' + pageScope(page.id) + (page.deletedAt ? ' trashed' : '')}>
      {styleEl}
      <div className="page-nav">
        <button className="glass glass-btn" onClick={back} aria-label="返回"><CaretLeft size={22} weight="bold" /></button>
        <span className="grow" />
        <div className="glass nav-pair">
          <button onClick={share} aria-label="分享"><Export size={21} /></button>
          <button onClick={() => setMenu(true)} aria-label="更多"><DotsThree size={22} weight="bold" /></button>
        </div>
      </div>

      {page.deletedAt > 0 && (
        <div className="trash-bar">此页面在回收站中。
          <button onClick={async () => { await restorePage(page.id); toast('已恢复') }}><ArrowCounterClockwise size={15} /> 恢复</button>
        </div>
      )}

      {page.cover ? (
        <div className="cover" style={{ backgroundImage: `url(${page.cover})` }}>
          <div className="cover-act"><button onClick={() => coverRef.current?.click()}>更换</button><button onClick={() => updatePage(page.id, { cover: '' })}>移除</button></div>
        </div>
      ) : <div style={{ height: 58 }} />}

      <div className="pad">
        <Crumbs page={page} />
        {page.icon && <button className={'page-icon' + (page.cover ? ' oncover' : '')} onClick={() => setEmoji(true)}>{page.icon}</button>}
        <div className="page-adds">
          {!page.icon && <button onClick={() => setEmoji(true)}><Smiley size={16} /> 添加图标</button>}
          {!page.cover && <button onClick={() => coverRef.current?.click()}><ImageIcon size={16} /> 添加封面</button>}
        </div>
        <textarea ref={titleRef} className="page-title" rows={1} value={title ?? page.title} placeholder="无标题"
          onChange={e => { const v = e.target.value.replace(/\n/g, ''); setTitle(v); clearTimeout(titleT.current); titleT.current = window.setTimeout(() => updatePage(page.id, { title: v }), 250) }}
          onBlur={() => { if (title !== null) { clearTimeout(titleT.current); updatePage(page.id, { title }) } }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (document.querySelector('.prose') as HTMLElement)?.focus() } }} />
        {parentDb && (
          <div className="props">
            {schemaProps.map(p => (
              <button key={p.id} className="prop-row" onClick={() => setEditProp(p.id)}>
                <span className="prop-k">{TYPE_ICON[p.type]}<span className="ellipsis">{p.name}</span></span>
                <span className="prop-v"><PropValue r={page} p={p} /></span>
              </button>
            ))}
            <button className="prop-row add" onClick={() => setAddProp(true)}><span className="prop-k"><Plus size={16} />添加属性</span></button>
          </div>
        )}
        {(parentDb || page.kind === 'page') && <div className="hr" style={{ margin: '14px 0 6px' }} />}
      </div>

      {page.kind === 'database' ? <DatabaseView page={page} /> : (
        <Editor key={page.id} content={page.content} onChange={onChange} pluginOn={s.vizPlugin} onNewSubPage={newSub} autofocus={false}
          onReady={e => { edRef.current = e; const ev = lastAiEdit(id); if (ev) setTimeout(() => applyMarks(ev.changed), 0) }} onFocusChange={setEdFocus} />
      )}
      {aiN > 0 && page.kind === 'page' && (
        <div className="ai-banner glass" role="status"><span className="dot" />AI 改了 {aiN} 处
          <button onClick={undoAi}><ArrowCounterClockwise size={14} />撤销</button><button className="b" onClick={keepAi}>保留</button></div>
      )}
      {!page.deletedAt && <PageAI page={page} hidden={edFocus} onUndo={undoAi} canUndo={aiN > 0} />}

      <input ref={coverRef} type="file" accept="image/*" hidden onChange={async e => {
        const f = e.target.files?.[0]; e.target.value = ''; if (f) updatePage(page.id, { cover: await fileToDataURL(f, 1400) })
      }} />
      <EmojiPicker open={emoji} onClose={() => setEmoji(false)} onPick={e => updatePage(page.id, { icon: e })} />
      {parentDb && <>
        <PropEditSheet open={!!editProp} onClose={() => setEditProp(null)} r={page} p={parentDb.schema!.props.find(p => p.id === editProp) || null} dbPage={parentDb} />
        <AddPropSheet open={addProp} onClose={() => setAddProp(false)} dbPage={parentDb} />
      </>}

      <ActionSheet open={menu} onClose={() => setMenu(false)} title={page.title || '无标题'} items={[
        { icon: <Star size={20} weight={page.favorite ? 'fill' : 'regular'} />, label: page.favorite ? '取消收藏' : '收藏', onClick: () => updatePage(page.id, { favorite: page.favorite ? 0 : 1 }) },
        { icon: <Copy size={20} />, label: '创建副本', onClick: async () => { const c = await duplicatePage(page.id); if (c) nav(`/p/${c.id}`, { replace: true }) } },
        { icon: <FileArrowDown size={20} />, label: '导出 Markdown', onClick: async () => { await flush(); download((page.title || '无标题') + '.md', await pageToMarkdown((await db.pages.get(id))!), 'text/markdown') } },
        { icon: <Printer size={20} />, label: '打印 / 存为 PDF', onClick: () => setTimeout(() => window.print(), 300) },
        ...(page.kind === 'page' ? [{ icon: <ClockCounterClockwise size={20} />, label: '页面历史', onClick: () => { flush(); setHistory(true) } }] : []),
        ...(page.kind === 'page' && !page.dbId ? [{ icon: <CodeIcon size={20} />, label: page.htmlPrev ? '恢复整页 HTML' : '转为整页 HTML', onClick: async () => { if (page.htmlPrev) { await flush(); updatePage(page.id, { html: page.htmlPrev, htmlPrev: '' }) } else toHtml() } }] : []),
        ...styleItems,
        { icon: <Trash size={20} />, label: '移到回收站', danger: true, onClick: async () => { await trashPage(page.id); toast('已移到回收站'); back() } },
      ]} />

      <Sheet open={history} onClose={() => setHistory(false)} title="页面历史">
        <p className="faint" style={{ fontSize: 13, marginTop: 0 }}>编辑时每 5 分钟自动保存一个版本，每页最多保留 50 个。</p>
        <div className="menu">
          {snaps?.map(sn => (
            <div key={sn.id} className="menu-item">
              <span className="grow"><span style={{ display: 'block' }}>{new Date(sn.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                <span className="faint" style={{ fontSize: 12.5 }}>{ago(sn.at)} · {sn.title || '无标题'}</span></span>
              <button className="btn ghost" onClick={async () => {
                if (!(await dlg.confirm('恢复到这个版本？当前内容会先存为一个新版本。', '恢复'))) return
                await snapshot(page.id)
                await updatePage(page.id, { content: sn.content, title: sn.title })
                setHistory(false); nav(0)
              }}>恢复</button>
            </div>
          ))}
          {snaps && !snaps.length && <div className="empty">还没有历史版本</div>}
        </div>
      </Sheet>
    </div>
  )
}

function FileText20() { return <svg width="20" height="20" viewBox="0 0 256 256" fill="currentColor"><path d="M213.66,82.34l-56-56A8,8,0,0,0,152,24H56A16,16,0,0,0,40,40V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V88A8,8,0,0,0,213.66,82.34ZM160,51.31,188.69,80H160ZM200,216H56V40h88V88a8,8,0,0,0,8,8h48V216Zm-32-80a8,8,0,0,1-8,8H96a8,8,0,0,1,0-16h64A8,8,0,0,1,168,136Zm0,32a8,8,0,0,1-8,8H96a8,8,0,0,1,0-16h64A8,8,0,0,1,168,168Z"/></svg> }

export { PageIcon }
