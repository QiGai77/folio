import { useState } from 'react'
import { NodeViewWrapper, NodeViewContent, type NodeViewProps } from '@tiptap/react'
import { Copy, Check, CaretDown, CaretUp } from '@phosphor-icons/react'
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
    ['bash', 'Shell'], ['powershell', 'PowerShell'], ['sql', 'SQL'], ['json', 'JSON'], ['yaml', 'YAML'], ['xml', 'HTML / XML'], ['css', 'CSS'],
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
  const lines = node.textContent.split('\n').length
  const long = lines > FOLD
  const copy = async () => {
    try { await navigator.clipboard.writeText(node.textContent) } catch { /* */ }
    setCopied(true); setTimeout(() => setCopied(false), 1400)
  }
  return (
    <NodeViewWrapper className={'codeb' + (long && !open ? ' folded' : '')}>
      <div className="cb-head" contentEditable={false}>
        <label className="cb-lang">
          <span>{NAME[lang] || lang || '自动识别'}</span><CaretDown size={10} weight="bold" />
          <select value={lang} disabled={!editor.isEditable} onChange={e => updateAttributes({ language: e.target.value || null })} aria-label="代码语言">
            {LANGS.list.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
        </label>
        <span className="grow" />
        <span className="cb-lines">{lines} 行</span>
        <button className="cb-btn" onClick={copy} aria-label="复制代码">{copied ? <Check size={15} color="#0F7B6C" weight="bold" /> : <Copy size={15} />}</button>
      </div>
      <pre spellCheck={false}><NodeViewContent<'code'> as="code" className={lang ? `language-${lang}` : ''} /></pre>
      {long && <button className="cb-fold" contentEditable={false} onClick={() => setOpen(!open)}>{open ? <><CaretUp size={12} />收起</> : <><CaretDown size={12} />展开全部 {lines} 行</>}</button>}
    </NodeViewWrapper>
  )
}
