import { useEffect, useMemo, useRef, useState } from 'react'
import katex from 'katex'
import { Sheet } from '../components/ui'

const KEYS: [string, string][] = [
  ['\\frac{\\square}{\\square}', '\\frac{}{}'], ['x^{\\square}', '^{}'], ['x_{\\square}', '_{}'], ['\\sqrt{\\square}', '\\sqrt{}'], ['\\int_{\\square}^{\\square}', '\\int_{}^{}'], ['\\sum_{\\square}^{\\square}', '\\sum_{}^{}'],
  ['\\omega', '\\omega'], ['\\Omega', '\\Omega'], ['\\tau', '\\tau'], ['\\delta', '\\delta'], ['\\pi', '\\pi'], ['\\infty', '\\infty'],
  ['\\leftrightarrow', '\\leftrightarrow'], ['\\Rightarrow', '\\Rightarrow'], ['\\cdot', '\\cdot'], ['\\ast', '\\ast'], ['\\le', '\\le'], ['\\ne', '\\ne'],
  ['\\mathcal{F}', '\\mathcal{F}\\{\\}'], ['e^{j\\omega t}', 'e^{j\\omega t}'], ['\\partial', '\\partial'], ['\\angle', '\\angle'], ['\\overline{\\square}', '\\overline{}'], ['\\begin{cases}a\\\\b\\end{cases}', '\\begin{cases}  \\\\  \\end{cases}'],
]

export function renderTex(tex: string, display: boolean) {
  try { return katex.renderToString(tex || '\\square', { displayMode: display, throwOnError: true }) } catch (e) { return `<span class="tex-err">${(e as Error).message.replace(/</g, '&lt;')}</span>` }
}

export default function MathSheet({ open, initial, display, onDone, onClose, onDelete }: { open: boolean; initial: string; display: boolean; onDone: (tex: string) => void; onClose: () => void; onDelete?: () => void }) {
  const [tex, setTex] = useState(initial)
  const ta = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (open) { setTex(initial); setTimeout(() => ta.current?.focus(), 60) } }, [open, initial])
  const html = useMemo(() => renderTex(tex, true), [tex])
  const ins = (s: string) => {
    const el = ta.current!; const a = el.selectionStart, b = el.selectionEnd
    const nv = tex.slice(0, a) + s + tex.slice(b)
    setTex(nv)
    const brace = s.indexOf('{}'), pos = a + (brace >= 0 ? brace + 1 : s.length)
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(pos, pos) })
  }
  return (
    <Sheet open={open} onClose={onClose} title={display ? '公式块' : '行内公式'}>
      <div className="math-prev" dangerouslySetInnerHTML={{ __html: html }} />
      <textarea ref={ta} className="field mono" rows={3} value={tex} onChange={e => setTex(e.target.value)} placeholder="输入 LaTeX，例如 X(j\omega)=\int_{-\infty}^{\infty}x(t)e^{-j\omega t}\,dt" spellCheck={false} autoCapitalize="off" autoCorrect="off" />
      <div className="math-keys">
        {KEYS.map(([label, s]) => (
          <button key={label} onMouseDown={e => e.preventDefault()} onClick={() => ins(s)} dangerouslySetInnerHTML={{ __html: renderTex(label, false) }} />
        ))}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12, marginBottom: 4 }}>
        {onDelete && <button className="btn danger" onClick={() => { onDelete(); onClose() }}>删除</button>}
        <span className="grow" />
        <button className="btn ghost" onClick={onClose}>取消</button>
        <button className="btn primary" disabled={!tex.trim()} onClick={() => { onDone(tex.trim()); onClose() }}>完成</button>
      </div>
    </Sheet>
  )
}
