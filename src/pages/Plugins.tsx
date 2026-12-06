import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { PencilSimpleLine, TreeStructure, ChartLine, FlowArrow, Cpu, Shapes, CaretRight, Plus, Lightning, FlowArrow as Flow } from '@phosphor-icons/react'
import { useSettings, setSetting } from '../lib/settings'
import { createPage, db } from '../db'
import { ensureSkills } from '../ai/skills'
import { SkillIcon } from '../ai/ui'
import { VIZ, blankData, type VizTool } from '../plugins/registry'
import { Toggle, Sheet } from '../components/ui'
import './plugins.css'

const IC: Record<VizTool, React.ReactNode> = {
  excalidraw: <PencilSimpleLine size={22} />, mindmap: <TreeStructure size={22} />, plot: <ChartLine size={22} />, flow: <FlowArrow size={22} />, signal: <Cpu size={22} />,
}

export default function Plugins() {
  const s = useSettings()
  const nav = useNavigate()
  const [info, setInfo] = useState(false)
  useEffect(() => { ensureSkills() }, [])
  const skills = useLiveQuery(() => db.skills.orderBy('order').toArray(), []) || []
  const workflows = useLiveQuery(() => db.workflows.orderBy('order').toArray(), []) || []
  const sname = (id: string) => skills.find(s => s.id === id)?.name || '?'
  const TOOLN: Record<string, string> = { page: '改页面', database: '写数据库' }
  const newWith = async (tool: VizTool) => {
    const meta = VIZ.find(v => v.id === tool)!
    const p = await createPage({
      title: meta.name.replace(/^Excalidraw /, ''),
      content: { type: 'doc', content: [{ type: 'viz', attrs: { tool, data: JSON.stringify(blankData(tool)), autoOpen: true } }, { type: 'paragraph' }] },
    })
    nav(`/p/${p.id}`)
  }
  return (
    <div className="screen">
      <header className="pad" style={{ paddingTop: 14 }}>
        <h1 className="h-title">插件</h1>
        <p className="muted" style={{ margin: '6px 0 0', fontSize: 14 }}>开启后在页面里输入 / 就能插入。</p>
      </header>

      <section className="plug pad">
        <div className="plug-head">
          <span className="plug-ic"><Shapes size={26} weight="duotone" /></span>
          <button className="grow" style={{ textAlign: 'left' }} onClick={() => setInfo(true)}>
            <div className="serif" style={{ fontWeight: 700, fontSize: 18 }}>可视化工具</div>
            <div className="faint" style={{ fontSize: 13, marginTop: 2 }}>内置 · 5 个工具</div>
          </button>
          <Toggle on={s.vizPlugin} onChange={v => setSetting('vizPlugin', v)} label="启用可视化工具" />
        </div>
        <div className={'plug-tools' + (s.vizPlugin ? '' : ' off')}>
          {VIZ.map(v => (
            <button key={v.id} className="tool-row" disabled={!s.vizPlugin} onClick={() => newWith(v.id)}>
              <span className="tool-ic">{IC[v.id]}</span>
              <span className="grow"><span className="tool-t">{v.name}</span><span className="tool-d">{v.desc}</span></span>
              <span className="tool-slash">/{v.slash[0]}</span>
              <CaretRight size={14} color="var(--tx4)" />
            </button>
          ))}
        </div>
      </section>

      <section className="plug pad">
        <div className="plug-head">
          <span className="plug-ic" style={{ background: '#F1F1EF', color: 'var(--tx)' }}><Lightning size={26} weight="duotone" /></span>
          <div className="grow">
            <div className="serif" style={{ fontWeight: 700, fontSize: 18 }}>AI 技能</div>
            <div className="faint" style={{ fontSize: 13, marginTop: 2 }}>在 AI 输入框里输入 / 调用 · {skills.length} 个</div>
          </div>
        </div>
        {skills.map(s => (
          <button key={s.id} className="tool-row" onClick={() => nav(`/plugins/skill/${s.id}`)}>
            <span className="tool-ic"><SkillIcon name={s.icon} size={20} /></span>
            <span className="grow"><span className="tool-t">{s.name}</span><span className="tool-d">{s.desc}</span></span>
            {s.tools.filter(t => t !== 'read').map(t => <span key={t} className="tool-slash">{TOOLN[t]}</span>)}
            <CaretRight size={14} color="var(--tx4)" />
          </button>
        ))}
        <button className="tool-row add-row" onClick={() => nav('/plugins/skill/new')}><span className="tool-ic"><Plus size={18} /></span><span className="tool-t">新建技能</span></button>
      </section>

      <section className="plug pad" style={{ paddingBottom: 12 }}>
        <div className="plug-head">
          <span className="plug-ic" style={{ background: '#F1F1EF', color: 'var(--tx)' }}><Flow size={26} weight="duotone" /></span>
          <div className="grow">
            <div className="serif" style={{ fontWeight: 700, fontSize: 18 }}>工作流</div>
            <div className="faint" style={{ fontSize: 13, marginTop: 2 }}>把几个技能串起来，一次跑完</div>
          </div>
        </div>
        {workflows.map(w => (
          <button key={w.id} className="tool-row" onClick={() => nav(`/plugins/workflow/${w.id}`)}>
            <span className="grow"><span className="tool-t">{w.name}</span><span className="tool-d">{w.steps.map(sname).join(' → ')}</span></span>
            <CaretRight size={14} color="var(--tx4)" />
          </button>
        ))}
        <button className="tool-row add-row" onClick={() => nav('/plugins/workflow/new')}><span className="tool-ic"><Plus size={18} /></span><span className="tool-t">新建工作流</span></button>
      </section>

      <Sheet open={info} onClose={() => setInfo(false)} title="可视化工具">
        <div style={{ fontSize: 14.5, lineHeight: 1.8, color: 'var(--tx2)', paddingBottom: 8 }}>
          <p style={{ marginTop: 0 }}>把图直接画进笔记里。每个图都是页面里的一个块，点开就能继续改，导出 Markdown 时会一起导出。</p>
          <p>· Excalidraw 手绘白板：草图、推导、框图，支持插入图片。<br />· 思维导图：写缩进大纲，自动排版成树。<br />· 函数绘图：输入表达式画波形，支持 u(t)、rect、sinc。<br />· 流程图：Mermaid 语法，实时预览。<br />· 信号框图：填前向通路和反馈环节，自动生成系统框图。</p>
          <p className="faint" style={{ fontSize: 12.5 }}>Excalidraw 采用 MIT 协议，Mermaid 采用 MIT 协议。</p>
        </div>
      </Sheet>
    </div>
  )
}
