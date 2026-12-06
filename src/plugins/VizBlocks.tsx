import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Plus, Trash, ArrowsClockwise } from '@phosphor-icons/react'
import { MindMapSVG } from './mindmap'
import { PlotSVG, PLOT_COLORS, compile, type PlotData } from './plot'
import { renderMermaid } from './mermaid'
import { signalToMermaid, type SignalData } from './signal'
import { vizMeta, type VizTool } from './registry'
import './viz.css'

const ExcalidrawEditor = lazy(() => import('./ExcalidrawEditor'))

/* ------------ shared mermaid view ------------ */
export function MermaidView({ code, onError }: { code: string; onError?: (e: string) => void }) {
  const [svg, setSvg] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => {
    let live = true
    const t = setTimeout(async () => {
      const r = await renderMermaid(code)
      if (!live) return
      if ('svg' in r) { setSvg(r.svg); setErr(''); onError?.('') } else { setErr(r.error); onError?.(r.error) }
    }, 250)
    return () => { live = false; clearTimeout(t) }
  }, [code]) // eslint-disable-line
  if (err && !svg) return <div className="viz-err">{err}</div>
  return <div className="mmd" dangerouslySetInnerHTML={{ __html: svg }} />
}

/* ------------ previews ------------ */
export function VizPreview({ tool, data }: { tool: VizTool; data: any }) {
  switch (tool) {
    case 'excalidraw':
      return data?.svg ? <div className="exc-prev" dangerouslySetInnerHTML={{ __html: data.svg }} /> : <div className="viz-empty">空白画布 · 点开开始画</div>
    case 'mindmap':
      return data?.src?.trim() ? <MindMapSVG src={data.src} maxHeight={360} /> : <div className="viz-empty">空导图 · 点开写下中心主题</div>
    case 'plot':
      return data?.curves?.some((c: any) => c.expr.trim()) ? <PlotSVG data={data} /> : <div className="viz-empty">还没有函数 · 点开输入表达式</div>
    case 'flow':
      return <MermaidView code={data?.code || ''} />
    case 'signal':
      return <MermaidView code={signalToMermaid(data)} />
  }
}

/* ------------ editors ------------ */
export function VizEditor({ tool, data, onSave, onClose }: { tool: VizTool; data: any; onSave: (d: any) => void; onClose: () => void }) {
  const meta = vizMeta(tool)
  if (tool === 'excalidraw') {
    return createPortal(
      <div className="viz-full">
        <Suspense fallback={<div className="viz-loading">正在载入白板…</div>}>
          <ExcalidrawEditor data={data} onSave={d => { onSave(d) }} onClose={onClose} />
        </Suspense>
      </div>, document.body)
  }
  return createPortal(
    <div className="viz-full">
      <div className="viz-top">
        <button className="icon-btn" onClick={onClose} aria-label="关闭"><X size={22} /></button>
        <div className="grow" style={{ fontWeight: 500, textAlign: 'center' }}>{meta.name}</div>
        <span style={{ width: 40 }} />
      </div>
      <div className="viz-body">
        {tool === 'mindmap' && <MindEdit data={data} onSave={onSave} />}
        {tool === 'plot' && <PlotEdit data={data} onSave={onSave} />}
        {tool === 'flow' && <FlowEdit data={data} onSave={onSave} />}
        {tool === 'signal' && <SignalEdit data={data} onSave={onSave} />}
      </div>
    </div>, document.body)
}

function MindEdit({ data, onSave }: { data: any; onSave: (d: any) => void }) {
  const [src, setSrc] = useState<string>(data?.src || '')
  useEffect(() => { onSave({ src }) }, [src]) // eslint-disable-line
  const ta = useRef<HTMLTextAreaElement>(null)
  const indent = (d: 1 | -1) => {
    const el = ta.current; if (!el) return
    const s = el.selectionStart, v = el.value
    const ls = v.lastIndexOf('\n', s - 1) + 1
    const nv = d > 0 ? v.slice(0, ls) + '  ' + v.slice(ls) : v.slice(0, ls) + v.slice(ls).replace(/^ {1,2}/, '')
    setSrc(nv)
    requestAnimationFrame(() => { el.focus(); const ns = Math.max(ls, s + (nv.length - v.length)); el.setSelectionRange(ns, ns) })
  }
  return (
    <>
      <div className="viz-canvas"><MindMapSVG src={src} /></div>
      <div className="viz-panel">
        <div className="row" style={{ marginBottom: 8 }}>
          <span className="sec-label grow">大纲 · 第一行是中心主题，缩进表示层级</span>
          <button className="pill" onClick={() => indent(-1)}>← 提升</button>
          <button className="pill" onClick={() => indent(1)}>降级 →</button>
        </div>
        <textarea ref={ta} className="field mono" rows={8} value={src} placeholder={'第 4 章 傅里叶变换\n  性质\n    线性\n    时移\n  应用'}
          onChange={e => setSrc(e.target.value)}
          onKeyDown={e => { if (e.key === 'Tab') { e.preventDefault(); indent(e.shiftKey ? -1 : 1) } }} />
      </div>
    </>
  )
}

function PlotEdit({ data, onSave }: { data: PlotData; onSave: (d: any) => void }) {
  const [d, setD] = useState<PlotData>(data)
  useEffect(() => { onSave(d) }, [d]) // eslint-disable-line
  const set = (p: Partial<PlotData>) => setD({ ...d, ...p })
  const num = (v: string) => (v.trim() === '' ? null : Number(v))
  return (
    <>
      <div className="viz-canvas"><PlotSVG data={d} height={240} /></div>
      <div className="viz-panel">
        {d.curves.map((c, i) => {
          const r = c.expr.trim() ? compile(c.expr) : null
          return (
            <div key={i} style={{ marginBottom: 10 }}>
              <div className="row">
                <button className="swatch" style={{ background: c.color }} aria-label="换颜色"
                  onClick={() => set({ curves: d.curves.map((x, j) => j === i ? { ...x, color: PLOT_COLORS[(PLOT_COLORS.indexOf(x.color) + 1) % PLOT_COLORS.length] } : x) })} />
                <input className="field mono grow" value={c.expr} placeholder="例如 exp(-t)*u(t)、sinc(t)、rect(t/2)" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                  onChange={e => set({ curves: d.curves.map((x, j) => j === i ? { ...x, expr: e.target.value } : x) })} />
                {d.curves.length > 1 && <button className="icon-btn" onClick={() => set({ curves: d.curves.filter((_, j) => j !== i) })} aria-label="删除"><Trash size={18} /></button>}
              </div>
              {typeof r === 'string' && <div className="viz-err small">{r}</div>}
            </div>
          )
        })}
        <button className="pill" onClick={() => set({ curves: [...d.curves, { expr: '', color: PLOT_COLORS[d.curves.length % PLOT_COLORS.length] }] })}><Plus size={14} /> 添加函数</button>
        <div className="grid4">
          <div><label className="lab">横轴最小</label><input className="field" type="number" value={d.xmin} onChange={e => set({ xmin: Number(e.target.value) })} /></div>
          <div><label className="lab">横轴最大</label><input className="field" type="number" value={d.xmax} onChange={e => set({ xmax: Number(e.target.value) })} /></div>
          <div><label className="lab">纵轴最小</label><input className="field" type="number" placeholder="自动" value={d.ymin ?? ''} onChange={e => set({ ymin: num(e.target.value) })} /></div>
          <div><label className="lab">纵轴最大</label><input className="field" type="number" placeholder="自动" value={d.ymax ?? ''} onChange={e => set({ ymax: num(e.target.value) })} /></div>
          <div><label className="lab">横轴名</label><input className="field" value={d.xlabel || ''} onChange={e => set({ xlabel: e.target.value })} /></div>
          <div><label className="lab">纵轴名</label><input className="field" value={d.ylabel || ''} onChange={e => set({ ylabel: e.target.value })} /></div>
        </div>
        <p className="faint" style={{ fontSize: 12.5, lineHeight: 1.7 }}>变量用 t 或 x。可用 sin cos tan exp ln log sqrt abs，以及 u(t) 阶跃、rect(t) 矩形、tri(t) 三角、sinc(t)=sin(πt)/(πt)、sgn(t)。乘号可省略，如 2t、3sin(t)。</p>
      </div>
    </>
  )
}

function FlowEdit({ data, onSave }: { data: any; onSave: (d: any) => void }) {
  const [code, setCode] = useState<string>(data?.code || '')
  const [err, setErr] = useState('')
  useEffect(() => { onSave({ code }) }, [code]) // eslint-disable-line
  return (
    <>
      <div className="viz-canvas"><MermaidView code={code} onError={setErr} /></div>
      <div className="viz-panel">
        <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
          <span className="sec-label grow">Mermaid 源码</span>
          {[['节点', '\n  X[步骤]'], ['判断', '\n  Y{条件?}'], ['连线', '\n  A --> B'], ['带字连线', '\n  A -->|是| B']].map(([l, s]) =>
            <button key={l} className="pill" onClick={() => setCode(code + s)}>{l}</button>)}
        </div>
        <textarea className="field mono" rows={9} value={code} onChange={e => setCode(e.target.value)} spellCheck={false} autoCapitalize="off" />
        {err && <div className="viz-err small">{err}</div>}
      </div>
    </>
  )
}

function SignalEdit({ data, onSave }: { data: SignalData; onSave: (d: any) => void }) {
  const [d, setD] = useState<SignalData>(data)
  useEffect(() => { onSave(d) }, [d]) // eslint-disable-line
  const set = (p: Partial<SignalData>) => setD({ ...d, ...p })
  return (
    <>
      <div className="viz-canvas"><MermaidView code={signalToMermaid(d)} /></div>
      <div className="viz-panel">
        <div className="grid4">
          <div><label className="lab">输入</label><input className="field" value={d.input} onChange={e => set({ input: e.target.value })} /></div>
          <div><label className="lab">输出</label><input className="field" value={d.output} onChange={e => set({ output: e.target.value })} /></div>
        </div>
        <label className="lab">前向通路（按顺序级联）</label>
        {d.blocks.map((b, i) => (
          <div className="row" key={i} style={{ marginBottom: 6 }}>
            <span className="faint" style={{ width: 18, fontSize: 13 }}>{i + 1}</span>
            <input className="field grow" value={b} onChange={e => set({ blocks: d.blocks.map((x, j) => j === i ? e.target.value : x) })} placeholder="H(s)" />
            <button className="icon-btn" onClick={() => set({ blocks: d.blocks.filter((_, j) => j !== i) })} aria-label="删除"><Trash size={18} /></button>
          </div>
        ))}
        <button className="pill" onClick={() => set({ blocks: [...d.blocks, `H${d.blocks.length + 1}(s)`] })}><Plus size={14} /> 添加环节</button>
        <div className="row" style={{ marginTop: 16 }}>
          <span className="grow" style={{ fontSize: 15 }}>反馈回路</span>
          <button className={'toggle' + (d.feedback.on ? ' on' : '')} onClick={() => set({ feedback: { ...d.feedback, on: !d.feedback.on } })} aria-label="反馈" />
        </div>
        {d.feedback.on && (
          <div className="grid4">
            <div><label className="lab">反馈环节</label><input className="field" value={d.feedback.block} onChange={e => set({ feedback: { ...d.feedback, block: e.target.value } })} /></div>
            <div><label className="lab">符号</label>
              <div className="row">{(['-', '+'] as const).map(s => <button key={s} className={'pill' + (d.feedback.sign === s ? ' on' : '')} onClick={() => set({ feedback: { ...d.feedback, sign: s } })}>{s === '-' ? '负反馈' : '正反馈'}</button>)}</div>
            </div>
          </div>
        )}
        <div className="row" style={{ marginTop: 16 }}>
          <span className="grow" style={{ fontSize: 15 }}>方向</span>
          <button className="pill" onClick={() => set({ direction: d.direction === 'LR' ? 'TB' : 'LR' })}><ArrowsClockwise size={14} /> {d.direction === 'LR' ? '从左到右' : '从上到下'}</button>
        </div>
      </div>
    </>
  )
}
