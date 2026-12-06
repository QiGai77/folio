import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useParams } from 'react-router-dom'
import { CaretLeft, Trash, ArrowUp, ArrowDown, X, Plus, ArrowCounterClockwise } from '@phosphor-icons/react'
import { db, uid, type Skill, type Workflow, type ToolGroup } from '../db'
import { BUILTIN_SKILLS, BUILTIN_WORKFLOWS, ensureSkills } from '../ai/skills'
import { SKILL_ICONS, SkillIcon } from '../ai/ui'
import { Toggle, Sheet, useDialog, useToast } from '../components/ui'
import './plugins.css'

function Top({ title, onSave }: { title: string; onSave: () => void }) {
  const nav = useNavigate()
  return (
    <header className="set-top">
      <button className="glass glass-btn" onClick={() => nav(-1)} aria-label="返回"><CaretLeft size={22} weight="bold" /></button>
      <span className="grow" style={{ textAlign: 'center', fontWeight: 500, fontSize: 16 }}>{title}</span>
      <button className="btn primary" style={{ height: 36, padding: '0 14px' }} onClick={onSave}>保存</button>
    </header>
  )
}

const TOOL_TXT: [ToolGroup, string, string][] = [
  ['page', '新建和修改页面', '可以直接改正文、追加图和公式'],
  ['database', '新建和写入数据库', '可以建表、加行、改属性'],
  ['style', '修改主题和页面样式', '可以改 App 配色、字体和单页样式'],
]

export function SkillEdit() {
  const { id = 'new' } = useParams()
  const nav = useNavigate(); const toast = useToast(); const dlg = useDialog()
  const [f, setF] = useState<Skill | null>(null)
  useEffect(() => {
    ensureSkills().then(async () => {
      const s = id === 'new' ? null : await db.skills.get(id)
      setF(s || { id: uid(), name: '', icon: 'Lightning', desc: '', prompt: '', tools: ['read'], order: Date.now() })
    })
  }, [id])
  if (!f) return <div className="screen no-tab" />
  const set = (p: Partial<Skill>) => setF({ ...f, ...p })
  const save = async () => {
    if (!f.name.trim() || !f.prompt.trim()) { toast('请填写名称和提示词'); return }
    await db.skills.put({ ...f, name: f.name.trim(), desc: f.desc.trim(), tools: [...new Set<ToolGroup>(['read', ...f.tools])] })
    toast('已保存'); nav(-1)
  }
  const builtin = BUILTIN_SKILLS.find(b => b.id === f.id)
  return (
    <div className="screen no-tab">
      <Top title={id === 'new' ? '新建技能' : '编辑技能'} onSave={save} />
      <div className="pad">
        <label className="lab">图标</label>
        <div className="icon-grid">
          {Object.keys(SKILL_ICONS).map(k => <button key={k} className={'ig' + (f.icon === k ? ' on' : '')} onClick={() => set({ icon: k })} aria-label={k}><SkillIcon name={k} size={20} /></button>)}
        </div>
        <label className="lab">名称</label>
        <input className="field" value={f.name} onChange={e => set({ name: e.target.value })} placeholder="例如 推导检查" maxLength={12} />
        <label className="lab">一句话说明</label>
        <input className="field" value={f.desc} onChange={e => set({ desc: e.target.value })} placeholder="显示在技能面板里" maxLength={20} />
        <label className="lab">提示词</label>
        <textarea className="field area" rows={8} value={f.prompt} onChange={e => set({ prompt: e.target.value })} placeholder="告诉 AI 这个技能要做什么、按什么步骤、结果放到哪里。" />
        <p className="sec-label" style={{ margin: '20px 0 6px' }}>允许使用的工具</p>
        <div className="menu" style={{ margin: '0 -20px' }}>
          <div className="menu-item"><span className="grow">读取笔记<span className="faint" style={{ display: 'block', fontSize: 12 }}>搜索和阅读页面、数据库（始终开启）</span></span><Toggle on onChange={() => {}} label="读取笔记" /></div>
          {TOOL_TXT.map(([g, n, d]) => (
            <div key={g} className="menu-item"><span className="grow">{n}<span className="faint" style={{ display: 'block', fontSize: 12 }}>{d}</span></span>
              <Toggle on={f.tools.includes(g)} onChange={v => set({ tools: v ? [...f.tools, g] : f.tools.filter(x => x !== g) })} label={n} /></div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10, margin: '26px 0 40px' }}>
          {builtin && <button className="btn ghost" onClick={async () => { await db.skills.put(builtin); setF(builtin); toast('已恢复默认') }}><ArrowCounterClockwise size={16} />恢复默认</button>}
          {!builtin && id !== 'new' && <button className="btn ghost" style={{ color: 'var(--red)' }} onClick={async () => {
            if (!(await dlg.confirm(`删除技能「${f.name}」？`, '删除'))) return
            await db.skills.delete(f.id)
            const wfs = await db.workflows.toArray()
            await db.workflows.bulkPut(wfs.filter(w => w.steps.includes(f.id)).map(w => ({ ...w, steps: w.steps.filter(x => x !== f.id) })))
            nav(-1)
          }}><Trash size={16} />删除技能</button>}
        </div>
      </div>
    </div>
  )
}

export function WorkflowEdit() {
  const { id = 'new' } = useParams()
  const nav = useNavigate(); const toast = useToast(); const dlg = useDialog()
  const [f, setF] = useState<Workflow | null>(null)
  const [add, setAdd] = useState(false)
  const skills = useLiveQuery(() => db.skills.orderBy('order').toArray(), []) || []
  useEffect(() => {
    ensureSkills().then(async () => {
      const w = id === 'new' ? null : await db.workflows.get(id)
      setF(w || { id: uid(), name: '', desc: '', steps: [], order: Date.now() })
    })
  }, [id])
  if (!f) return <div className="screen no-tab" />
  const set = (p: Partial<Workflow>) => setF({ ...f, ...p })
  const move = (i: number, d: number) => { const s = [...f.steps]; const j = i + d; if (j < 0 || j >= s.length) return; [s[i], s[j]] = [s[j], s[i]]; set({ steps: s }) }
  const save = async () => {
    if (!f.name.trim() || !f.steps.length) { toast('请填写名称并至少加一步'); return }
    const desc = f.desc.trim() || f.steps.map(id => skills.find(s => s.id === id)?.name).filter(Boolean).join(' → ')
    await db.workflows.put({ ...f, name: f.name.trim(), desc })
    toast('已保存'); nav(-1)
  }
  const builtin = BUILTIN_WORKFLOWS.find(b => b.id === f.id)
  return (
    <div className="screen no-tab">
      <Top title={id === 'new' ? '新建工作流' : '编辑工作流'} onSave={save} />
      <div className="pad">
        <label className="lab">名称</label>
        <input className="field" value={f.name} onChange={e => set({ name: e.target.value })} placeholder="例如 课后整理" maxLength={12} />
        <label className="lab">说明（可留空，自动生成）</label>
        <input className="field" value={f.desc} onChange={e => set({ desc: e.target.value })} placeholder="讲义 → 练习题" maxLength={30} />
        <p className="sec-label" style={{ margin: '22px 0 8px' }}>步骤 · 按顺序执行，上一步的结果交给下一步</p>
        <div className="wf-steps">
          {f.steps.map((sid, i) => {
            const sk = skills.find(s => s.id === sid)
            return (
              <div key={i} className="wf-step">
                <span className="wf-no">{i + 1}</span><span className="sk-ic"><SkillIcon name={sk?.icon || ''} size={17} /></span>
                <span className="grow">{sk?.name || '已删除的技能'}</span>
                <button onClick={() => move(i, -1)} disabled={!i} aria-label="上移"><ArrowUp size={16} /></button>
                <button onClick={() => move(i, 1)} disabled={i === f.steps.length - 1} aria-label="下移"><ArrowDown size={16} /></button>
                <button onClick={() => set({ steps: f.steps.filter((_, j) => j !== i) })} aria-label="移除"><X size={16} /></button>
              </div>
            )
          })}
          <button className="wf-step add" onClick={() => setAdd(true)}><Plus size={16} />添加一步</button>
        </div>
        <div style={{ display: 'flex', gap: 10, margin: '26px 0 40px' }}>
          {builtin && <button className="btn ghost" onClick={async () => { await db.workflows.put(builtin); setF(builtin); toast('已恢复默认') }}><ArrowCounterClockwise size={16} />恢复默认</button>}
          {id !== 'new' && <button className="btn ghost" style={{ color: 'var(--red)' }} onClick={async () => { if (await dlg.confirm(`删除工作流「${f.name}」？`, '删除')) { await db.workflows.delete(f.id); nav(-1) } }}><Trash size={16} />删除</button>}
        </div>
      </div>
      <Sheet open={add} onClose={() => setAdd(false)} title="添加一步">
        <div className="menu">
          {skills.map(s => <button key={s.id} className="menu-item" onClick={() => { set({ steps: [...f.steps, s.id] }); setAdd(false) }}><span className="mi-icon"><SkillIcon name={s.icon} size={20} /></span><span className="grow">{s.name}<span className="faint" style={{ display: 'block', fontSize: 12 }}>{s.desc}</span></span></button>)}
        </div>
      </Sheet>
    </div>
  )
}
