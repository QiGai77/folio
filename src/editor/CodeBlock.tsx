import { useEffect, useRef, useState } from 'react'
import { NodeViewWrapper, NodeViewContent, type NodeViewProps } from '@tiptap/react'
import { Copy, Check, CaretDown, CaretUp, Play, Stop, Eye, Code as CodeIcon, Keyboard } from '@phosphor-icons/react'
import { run, runKind, renderKind, type OutPart, type RunHandle } from '../run/runner'
import { Output, Preview } from '../run/RunOutput'
import matlab from 'highlight.js/lib/languages/matlab'
import verilog from 'highlight.js/lib/languages/verilog'
import vhdl from 'highlight.js/lib/languages/vhdl'
import latex from 'highlight.js/lib/languages/latex'
import x86asm from 'highlight.js/lib/languages/x86asm'
import armasm from 'highlight.js/lib/languages/armasm'
import julia from 'highlight.js/lib/languages/julia'
import scilab from 'highlight.js/lib/languages/scilab'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import cmake from 'highlight.js/lib/languages/cmake'
import powershell from 'highlight.js/lib/languages/powershell'

export const LANGS = {
  extra: { matlab, verilog, vhdl, latex, x86asm, armasm, julia, scilab, dockerfile, cmake, powershell },
  list: [
    ['', '自动识别'], ['plaintext', '纯文本'], ['python', 'Python'], ['c', 'C'], ['cpp', 'C++'], ['matlab', 'MATLAB'], ['java', 'Java'],
    ['javascript', 'JavaScript'], ['typescript', 'TypeScript'], ['verilog', 'Verilog'], ['vhdl', 'VHDL'], ['x86asm', 'x86 汇编'], ['armasm', 'ARM 汇编'],
    ['html', 'HTML'], ['svg', 'SVG'], ['mermaid', 'Mermaid'], ['bash', 'Shell'], ['powershell', 'PowerShell'], ['sql', 'SQL'], ['json', 'JSON'], ['yaml', 'YAML'], ['xml', 'XML'], ['css', 'CSS'],
    ['markdown', 'Markdown'], ['latex', 'LaTeX'], ['rust', 'Rust'], ['go', 'Go'], ['kotlin', 'Kotlin'], ['swift', 'Swift'], ['csharp', 'C#'],
    ['r', 'R'], ['julia', 'Julia'], ['scilab', 'Scilab'], ['lua', 'Lua'], ['php', 'PHP'], ['ruby', 'Ruby'], ['makefile', 'Makefile'],
    ['cmake', 'CMake'], ['dockerfile', 'Dockerfile'], ['diff', 'Diff'], ['ini', 'INI / TOML'], ['arduino', 'Arduino'],
  ] as [string, string][],
}
const NAME = Object.fromEntries(LANGS.list)

const FOLD = 18

export function CodeBlockView({ node, updateAttributes, editor }: NodeViewProps) {
  const [copied, setCopied] = useState(false)
  const [open, setOpen] = useState(false)
  const lang: string = node.attrs.language || ''
  const code = node.textContent
  const lines = code.split('\n').length
  const rk = runKind(lang); const pk = renderKind(lang, code)
  const view: 'both' | 'preview' | 'code' = pk ? (node.attrs.view || 'both') : 'code'
  const showCode = view !== 'preview'
  const long = showCode && lines > FOLD
  const [parts, setParts] = useState<OutPart[] | null>(null)
  const [running, setRunning] = useState(false)
  const [ms, setMs] = useState<number | null>(null)
  const [stdinOn, setStdinOn] = useState(false)
  const stdin = useRef('')
  const h = useRef<RunHandle | null>(null)
  useEffect(() => () => h.current?.stop(), [])
  const copy = async () => {
    try { await navigator.clipboard.writeText(code) } catch { /* */ }
    setCopied(true); setTimeout(() => setCopied(false), 1400)
  }
  const go = async () => {
    if (running) { h.current?.stop(); return }
    const acc: OutPart[] = []; setParts([]); setRunning(true); setMs(null)
    const t0 = performance.now()
    let tick = 0
    const flush = () => { tick = 0; setParts([...acc]) }
    h.current = run(lang, code, stdin.current, p => { acc.push(p); if (!tick) tick = requestAnimationFrame(flush) })
    await h.current.done
    cancelAnimationFrame(tick); setParts([...acc]); setRunning(false); setMs(Math.round(performance.now() - t0)); h.current = null
  }
  const nextView = () => updateAttributes({ view: view === 'both' ? 'preview' : view === 'preview' ? 'code' : 'both' })
  return (
    <NodeViewWrapper className={'codeb' + (long && !open ? ' folded' : '') + (showCode ? '' : ' nocode')} data-lang={lang}>
      <div className="cb-head" contentEditable={false}>
        <label className="cb-lang">
          <span>{NAME[lang] || lang || '自动识别'}</span><CaretDown size={10} weight="bold" />
          <select value={lang} disabled={!editor.isEditable} onChange={e => updateAttributes({ language: e.target.value || null })} aria-label="代码语言">
            {LANGS.list.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
        </label>
        <span className="grow" />
        {showCode && <span className="cb-lines">{lines} 行</span>}
        {pk && <button className="cb-btn cb-view" onClick={nextView} aria-label="切换预览">{view === 'both' ? <><Eye size={14} />预览</> : view === 'preview' ? <><Eye size={14} weight="fill" />仅预览</> : <><CodeIcon size={14} />仅代码</>}</button>}
        {rk && rk !== 'sql' && <button className={'cb-btn' + (stdinOn ? ' on' : '')} onClick={() => setStdinOn(!stdinOn)} aria-label="程序输入"><Keyboard size={15} /></button>}
        <button className="cb-btn" onClick={copy} aria-label="复制代码">{copied ? <Check size={15} color="#0F7B6C" weight="bold" /> : <Copy size={15} />}</button>
        {rk && <button className={'cb-run' + (running ? ' stop' : '')} onClick={go} aria-label={running ? '停止' : '运行'}>{running ? <><Stop size={12} weight="fill" />停止</> : <><Play size={12} weight="fill" />运行</>}</button>}
      </div>
      <pre spellCheck={false} hidden={!showCode}><NodeViewContent<'code'> as="code" className={lang ? `language-${lang}` : ''} /></pre>
      {long && <button className="cb-fold" contentEditable={false} onClick={() => setOpen(!open)}>{open ? <><CaretUp size={12} />收起</> : <><CaretDown size={12} />展开全部 {lines} 行</>}</button>}
      {stdinOn && rk && <div className="run-stdin" contentEditable={false}><textarea placeholder="程序输入（stdin），每行一项" defaultValue={stdin.current} onChange={e => { stdin.current = e.target.value }} rows={2} /></div>}
      {pk && view !== 'code' && <div className="run-preview" contentEditable={false}><Preview kind={pk} code={code} /></div>}
      {parts && <Output parts={parts} running={running} ms={ms} onClear={() => setParts(null)} />}
    </NodeViewWrapper>
  )
}
