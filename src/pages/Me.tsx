import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { CaretRight, Sparkle, TextAa, Trash, DownloadSimple, UploadSimple, Info, PencilSimple, HardDrives, Clock, Waveform } from '@phosphor-icons/react'
import { db } from '../db'
import { useSettings, setSetting } from '../lib/settings'
import { useDialog, useToast, ago } from '../components/ui'
import { exportAll, importBackup, importMarkdownFiles } from '../lib/backup'
import { PageIcon } from './Home'

function Row({ icon, label, value, onClick }: { icon: React.ReactNode; label: string; value?: string; onClick: () => void }) {
  return (
    <button className="list-row" onClick={onClick}>
      <span style={{ color: 'var(--tx2)', display: 'grid' }}>{icon}</span>
      <span className="grow" style={{ fontSize: 15.5 }}>{label}</span>
      {value && <span className="val">{value}</span>}
      <CaretRight size={14} color="var(--tx4)" />
    </button>
  )
}

export default function Me() {
  const nav = useNavigate(); const dlg = useDialog(); const toast = useToast()
  const s = useSettings()
  const mdRef = useRef<HTMLInputElement>(null); const bkRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState('')
  const stats = useLiveQuery(async () => {
    const all = await db.pages.filter(p => !p.deletedAt).toArray()
    const weekAgo = Date.now() - 7 * 864e5
    return {
      pages: all.filter(p => p.kind === 'page' && !p.dbId).length,
      rows: all.filter(p => !!p.dbId).length,
      week: all.filter(p => p.updatedAt > weekAgo).length,
      chars: all.reduce((a, p) => a + (p.text?.length || 0), 0),
      trash: await db.pages.filter(p => p.deletedAt > 0).count(),
    }
  }, [])
  const recent = useLiveQuery(() => db.pages.orderBy('updatedAt').reverse().filter(p => !p.deletedAt).limit(3).toArray(), []) || []
  const models = useLiveQuery(() => db.models.count(), [])
  const initial = (s.name || s.workspace || '我').trim().slice(0, 1)
  const fmtN = (n = 0) => n >= 10000 ? (n / 10000).toFixed(1) + ' 万' : String(n)

  return (
    <div className="screen">
      <header className="pad" style={{ paddingTop: 14, display: 'flex', alignItems: 'center', gap: 14 }}>
        <span className="me-av">{initial}</span>
        <button className="grow" style={{ textAlign: 'left' }} onClick={async () => { const n = await dlg.prompt('你的名字', s.name, '用于 AI 问候'); if (n !== null) setSetting('name', n.trim()) }}>
          <div className="serif" style={{ fontWeight: 700, fontSize: 22 }}>{s.name || '设置名字'}</div>
          <div className="faint" style={{ fontSize: 13, marginTop: 2 }}>{s.workspace}{s.major ? ` · ${s.major}` : ''}</div>
        </button>
        <button className="icon-btn" onClick={async () => { const m = await dlg.prompt('专业或在学的课程', s.major, '例如 电子信息 · 信号与系统'); if (m !== null) setSetting('major', m.trim()) }} aria-label="编辑"><PencilSimple size={20} /></button>
      </header>

      <div className="me-stats pad">
        <div><b className="serif">{stats?.pages ?? 0}</b><span>页面</span></div>
        <div><b className="serif">{stats?.rows ?? 0}</b><span>数据库条目</span></div>
        <div><b className="serif">{fmtN(stats?.chars)}</b><span>字</span></div>
        <div><b className="serif">{stats?.week ?? 0}</b><span>本周编辑</span></div>
      </div>

      {!!recent.length && (
        <section style={{ marginTop: 8 }}>
          <p className="sec-label pad" style={{ margin: '14px 0 2px' }}>最近编辑</p>
          {recent.map(p => (
            <button key={p.id} className="list-row" onClick={() => nav(`/p/${p.id}`)}>
              <span className="tree-ic"><PageIcon p={p} /></span>
              <span className="grow serif ellipsis" style={{ fontSize: 15.5 }}>{p.title || '无标题'}</span>
              <span className="val"><Clock size={12} /> {ago(p.updatedAt)}</span>
            </button>
          ))}
        </section>
      )}

      <p className="sec-label pad" style={{ margin: '22px 0 2px' }}>设置</p>
      <Row icon={<Sparkle size={21} />} label="模型与 API" value={`${models ?? 1} 个模型`} onClick={() => nav('/me/models')} />
      <Row icon={<Waveform size={21} />} label="AI 权限与语音" value={s.aiWrite ? (s.aiConfirm ? '修改前确认' : '可直接修改') : '只读'} onClick={() => nav('/me/ai')} />
      <Row icon={<TextAa size={21} />} label="外观与字体" value={s.bodyFont === 'serif' ? '衬线' : '无衬线'} onClick={() => nav('/me/settings')} />
      <Row icon={<Trash size={21} />} label="回收站" value={stats?.trash ? `${stats.trash} 项` : ''} onClick={() => nav('/me/trash')} />

      <p className="sec-label pad" style={{ margin: '22px 0 2px' }}>数据</p>
      <Row icon={<UploadSimple size={21} />} label="导入 Markdown 文件" onClick={() => mdRef.current?.click()} />
      <Row icon={<DownloadSimple size={21} />} label={busy === 'export' ? '正在导出…' : '导出全部（备份）'} onClick={async () => { setBusy('export'); try { await exportAll() } finally { setBusy('') } }} />
      <Row icon={<HardDrives size={21} />} label="从备份恢复" onClick={() => bkRef.current?.click()} />
      <Row icon={<Info size={21} />} label="关于 Folio" onClick={() => nav('/me/about')} />

      <p className="faint pad" style={{ fontSize: 12.5, lineHeight: 1.7, marginTop: 18 }}>所有笔记只存在这台设备的浏览器里，不上传到任何服务器。换设备前请先导出备份。</p>

      <input ref={mdRef} type="file" accept=".md,.markdown,.txt,text/markdown" multiple hidden onChange={async e => {
        const files = Array.from(e.target.files || []); e.target.value = ''
        if (!files.length) return
        const n = await importMarkdownFiles(files); toast(`已导入 ${n} 个页面`)
      }} />
      <input ref={bkRef} type="file" accept=".json,application/json" hidden onChange={async e => {
        const f = e.target.files?.[0]; e.target.value = ''
        if (!f) return
        if (!(await dlg.confirm('从备份恢复？备份里的页面会合并进来，同一页面以备份为准。', '恢复'))) return
        try { const n = await importBackup(f); toast(`已恢复 ${n} 个页面`) } catch (err) { toast('备份文件无法读取：' + (err as Error).message) }
      }} />
    </div>
  )
}
