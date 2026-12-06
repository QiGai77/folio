import { useEffect, useMemo, useRef, useState } from 'react'
import katex from 'katex'
import { X } from '@phosphor-icons/react'
import { htmlDoc, IFRAME_SANDBOX, type OutPart, type RenderKind } from './runner'
import { renderMermaid } from '../plugins/mermaid'

/** Sandboxed iframe that sizes itself to its content (or fills its box when fill). */
export function HtmlFrame({ html, fill, min = 60, max = 720, className, title }: { html: string; fill?: boolean; min?: number; max?: number; className?: string; title?: string }) {
  const key = useMemo(() => 'f' + Math.random().toString(36).slice(2), [])
  const [h, setH] = useState(min)
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.data?.fh === key && !fill) setH(Math.max(min, Math.min(max, e.data.h)))
      if (e.data?.fopen === key && /^https?:/.test(e.data.href)) window.open(e.data.href, '_blank', 'noopener')
    }
    window.addEventListener('message', on); return () => window.removeEventListener('message', on)
  }, [key, fill, min, max])
  const doc = useMemo(() => htmlDoc(html, key, { fill }), [html, key, fill])
  return <iframe className={className || 'run-frame'} title={title || 'HTML 预览'} sandbox={IFRAME_SANDBOX} srcDoc={doc} style={fill ? undefined : { height: h }} />
}

function useDebounced<T>(v: T, ms: number) {
  const [d, setD] = useState(v)
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t) }, [v, ms])
  return d
}

export function Preview({ kind, code }: { kind: RenderKind; code: string }) {
  const src = useDebounced(code, kind === 'html' ? 400 : 250)
  const [mmd, setMmd] = useState<{ svg?: string; error?: string }>({})
  useEffect(() => {
    if (kind !== 'mermaid' || !src.trim()) return
    let live = true
    renderMermaid(src).then(r => { if (live) setMmd(r as any) })
    return () => { live = false }
  }, [kind, src])
  if (!src.trim()) return <div className="run-empty">写好代码后这里显示预览</div>
  if (kind === 'html') return <HtmlFrame html={src} />
  if (kind === 'svg') return <div className="run-img"><img alt="SVG 预览" src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src)} /></div>
  if (kind === 'latex') {
    const html = katex.renderToString(src.replace(/^\s*\$\$|\$\$\s*$/g, ''), { displayMode: true, throwOnError: false, strict: false, trust: false })
    return <div className="run-tex" dangerouslySetInnerHTML={{ __html: html }} />
  }
  if (mmd.error) return <pre className="run-err">{mmd.error}</pre>
  return <div className="run-mmd" dangerouslySetInnerHTML={{ __html: mmd.svg || '' }} />
}

export function Output({ parts, running, ms, onClear }: { parts: OutPart[]; running: boolean; ms: number | null; onClear: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { const el = ref.current; if (el) el.scrollTop = el.scrollHeight }, [parts.length])
  const status = [...parts].reverse().find(p => p.t === 'status') as { text: string } | undefined
  const shown = parts.filter(p => p.t !== 'status')
  // merge consecutive text chunks of the same stream
  const merged: OutPart[] = []
  for (const p of shown) {
    const last = merged[merged.length - 1]
    if (last && (p.t === 'out' || p.t === 'err') && last.t === p.t) merged[merged.length - 1] = { t: p.t, text: last.text + p.text }
    else merged.push(p)
  }
  return (
    <div className="run-out" contentEditable={false}>
      <div className="run-out-head">
        <span className={'run-dot' + (running ? ' on' : shown.some(p => p.t === 'err') ? ' bad' : '')} />
        <span>{running ? (status?.text || '运行中…') : '输出'}</span>
        {!running && ms != null && <span className="faint">{ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`}</span>}
        <span className="grow" />
        {!running && <button className="cb-btn" onClick={onClear} aria-label="清除输出"><X size={13} /></button>}
      </div>
      <div className="run-out-body" ref={ref}>
        {merged.map((p, i) => p.t === 'img' ? <img key={i} className="run-plot" src={p.src} alt="图像输出" />
          : p.t === 'table' ? (
            <div key={i} className="run-table"><table><thead><tr>{p.cols.map((c, j) => <th key={j}>{c}</th>)}</tr></thead>
              <tbody>{p.rows.slice(0, 500).map((r, j) => <tr key={j}>{r.map((v, k) => <td key={k}>{v == null ? <span className="faint">NULL</span> : String(v)}</td>)}</tr>)}</tbody></table>
              {p.rows.length > 500 && <div className="faint">只显示前 500 行，共 {p.rows.length} 行</div>}</div>
          ) : p.t === 'status' ? null
          : <pre key={i} className={p.t === 'err' ? 'run-err' : p.t === 'ret' ? 'run-ret' : 'run-txt'}>{p.t === 'ret' ? '→ ' : ''}{p.text}</pre>)}
        {!running && !merged.length && <div className="faint" style={{ fontSize: 12.5 }}>没有输出</div>}
      </div>
    </div>
  )
}
