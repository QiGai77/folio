import MarkdownIt from 'markdown-it'
import katex from 'katex'
import { db, type Page } from '../db'
import { signalToMermaid } from '../plugins/signal'
import hljs from 'highlight.js/lib/common'
import matlab from 'highlight.js/lib/languages/matlab'
import verilog from 'highlight.js/lib/languages/verilog'
import vhdl from 'highlight.js/lib/languages/vhdl'
import latexLang from 'highlight.js/lib/languages/latex'
import x86asm from 'highlight.js/lib/languages/x86asm'
import julia from 'highlight.js/lib/languages/julia'
for (const [n, f] of Object.entries({ matlab, verilog, vhdl, latex: latexLang, x86asm, julia })) if (!hljs.getLanguage(n)) hljs.registerLanguage(n, f)

type J = { type: string; attrs?: any; content?: J[]; text?: string; marks?: { type: string; attrs?: any }[] }

function inline(nodes: J[] = []): string {
  return nodes.map(n => {
    if (n.type === 'text') {
      let t = n.text || ''
      for (const m of n.marks || []) {
        if (m.type === 'bold') t = `**${t}**`
        else if (m.type === 'italic') t = `*${t}*`
        else if (m.type === 'strike') t = `~~${t}~~`
        else if (m.type === 'code') t = '`' + t + '`'
        else if (m.type === 'highlight') t = `==${t}==`
        else if (m.type === 'link') t = `[${t}](${m.attrs?.href})`
      }
      return t
    }
    if (n.type === 'inlineMath') return `$${n.attrs?.latex}$`
    if (n.type === 'hardBreak') return '  \n'
    return inline(n.content)
  }).join('')
}

export async function nodeToMarkdown(n: any): Promise<string> { return block(n as J) }
async function block(n: J, ind = ''): Promise<string> {
  const kids = async (arr: J[] = [], i = ind) => (await Promise.all(arr.map(c => block(c, i)))).join('\n')
  switch (n.type) {
    case 'doc': return (await Promise.all((n.content || []).map(c => block(c)))).join('\n\n')
    case 'paragraph': return ind + inline(n.content)
    case 'heading': return '#'.repeat(n.attrs?.level || 1) + ' ' + inline(n.content)
    case 'bulletList': return (await Promise.all((n.content || []).map(async li => ind + '- ' + (await kids(li.content, ind + '  ')).trimStart()))).join('\n')
    case 'orderedList': return (await Promise.all((n.content || []).map(async (li, i) => ind + `${i + 1}. ` + (await kids(li.content, ind + '   ')).trimStart()))).join('\n')
    case 'taskList': return (await Promise.all((n.content || []).map(async li => ind + `- [${li.attrs?.checked ? 'x' : ' '}] ` + (await kids(li.content, ind + '  ')).trimStart()))).join('\n')
    case 'blockquote': return (await kids(n.content)).split('\n').map(l => '> ' + l).join('\n')
    case 'callout': return (await kids(n.content)).split('\n').map((l, i) => '> ' + (i === 0 ? (n.attrs?.emoji || '💡') + ' ' : '') + l).join('\n')
    case 'codeBlock': return '```' + (n.attrs?.language || '') + '\n' + (n.content?.map(c => c.text).join('') || '') + '\n```'
    case 'horizontalRule': return '---'
    case 'blockMath': return '$$\n' + n.attrs?.latex + '\n$$'
    case 'image': return `![${n.attrs?.alt || ''}](${n.attrs?.src})`
    case 'details': {
      const sum = n.content?.find(c => c.type === 'detailsSummary'), body = n.content?.find(c => c.type === 'detailsContent')
      return `<details>\n<summary>${inline(sum?.content)}</summary>\n\n${await kids(body?.content)}\n\n</details>`
    }
    case 'pageLink': { const p = await db.pages.get(n.attrs?.pageId); return `📄 ${p?.title || '无标题'}` }
    case 'viz': {
      let d: any = null; try { d = JSON.parse(n.attrs?.data) } catch { /* */ }
      const t = n.attrs?.tool
      if (t === 'mindmap') return '```mindmap\n' + (d?.src || '') + '\n```'
      if (t === 'flow') return '```mermaid\n' + (d?.code || '') + '\n```'
      if (t === 'signal') return '```mermaid\n' + signalToMermaid(d) + '\n```'
      if (t === 'plot') return '```plot\n' + (d?.curves || []).map((c: any) => c.expr).join('\n') + `\n# t ∈ [${d?.xmin}, ${d?.xmax}]\n` + '```'
      if (t === 'excalidraw') return d?.svg ? `![手绘白板](data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(d.svg)))})` : ''
      return ''
    }
    default: return inline(n.content)
  }
}

export async function pageToMarkdown(p: Page): Promise<string> {
  const head = `# ${p.icon ? p.icon + ' ' : ''}${p.title || '无标题'}\n\n`
  if (p.kind === 'database') {
    const rows = await db.pages.where('dbId').equals(p.id).filter(r => !r.deletedAt).toArray()
    const props = p.schema?.props || []
    const cell = (r: Page, pr: any) => {
      if (pr.type === 'title') return r.title || ''
      const v = r.props[pr.id]
      if (v == null) return ''
      if (pr.type === 'select' || pr.type === 'status') return pr.options?.find((o: any) => o.id === v)?.name || ''
      if (pr.type === 'multi') return (v as string[]).map(id => pr.options?.find((o: any) => o.id === id)?.name).filter(Boolean).join(', ')
      if (pr.type === 'checkbox') return v ? '✓' : ''
      return String(v)
    }
    return head + '| ' + props.map(x => x.name).join(' | ') + ' |\n|' + props.map(() => ' --- ').join('|') + '|\n' +
      rows.map(r => '| ' + props.map(pr => cell(r, pr).replace(/\|/g, '\\|')).join(' | ') + ' |').join('\n') + '\n'
  }
  if (!p.content || typeof p.content === 'string') return head + (p.text || '')
  return head + await block(p.content as J) + '\n'
}

const md = new MarkdownIt({ html: false, linkify: true, breaks: false })
export function markdownToHTML(src: string) {
  // math first: $$..$$ blocks and $..$ inline → tiptap math nodes
  const blocks: string[] = []
  src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_m, t) => { blocks.push(t.trim()); return `\n\nMATHBLOCK${blocks.length - 1}\n\n` })
  const inl: string[] = []
  src = src.replace(/(?<![\\$])\$([^$\n]+?)\$/g, (_m, t) => { inl.push(t.trim()); return `MATHINL${inl.length - 1}X` })
  let html = md.render(src)
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  html = html.replace(/<p>MATHBLOCK(\d+)<\/p>/g, (_m, i) => `<div data-type="block-math" data-latex="${esc(blocks[+i])}"></div>`)
  html = html.replace(/MATHINL(\d+)X/g, (_m, i) => `<span data-type="inline-math" data-latex="${esc(inl[+i])}"></span>`)
  // task lists
  html = html.replace(/<ul>\s*<li>\[( |x)\]/g, m => m.replace('<ul>', '<ul data-type="taskList">'))
  html = html.replace(/<li>\[( |x)\]\s?/g, (_m, c) => `<li data-type="taskItem" data-checked="${c === 'x'}">`)
  return html
}
export function plainFromMarkdown(src: string) { return src.replace(/[#>*_`~\-[\]()!|]/g, ' ').replace(/\s+/g, ' ').trim() }

const LANG_NAME: Record<string, string> = { py: 'Python', python: 'Python', c: 'C', cpp: 'C++', 'c++': 'C++', matlab: 'MATLAB', m: 'MATLAB', js: 'JavaScript', javascript: 'JavaScript', ts: 'TypeScript', typescript: 'TypeScript', java: 'Java', verilog: 'Verilog', v: 'Verilog', vhdl: 'VHDL', bash: 'Shell', sh: 'Shell', shell: 'Shell', json: 'JSON', sql: 'SQL', rust: 'Rust', go: 'Go', latex: 'LaTeX', tex: 'LaTeX', html: 'HTML', xml: 'XML', css: 'CSS', yaml: 'YAML', mindmap: '思维导图', mermaid: 'Mermaid', plot: '函数图' }
const escH = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const amd = new MarkdownIt({ html: false, linkify: true, breaks: false })
amd.renderer.rules.fence = (tokens, idx) => {
  const tk = tokens[idx]; const lang = (tk.info || '').trim().split(/\s+/)[0].toLowerCase()
  const code = tk.content.replace(/\n$/, '')
  let html = escH(code); let shown = LANG_NAME[lang] || lang
  try {
    if (lang && hljs.getLanguage(lang)) html = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
    else if (!['mindmap', 'mermaid', 'plot', 'text', 'plaintext'].includes(lang) && code.length > 12) { const r = hljs.highlightAuto(code); html = r.value; if (!shown && r.language) shown = LANG_NAME[r.language] || r.language }
  } catch { /* plain */ }
  return `<div class="codeb"><div class="cb-head"><span class="cb-lang">${escH(shown || '代码')}</span><span class="grow"></span><button class="cb-btn" data-copy aria-label="复制代码"><svg width="15" height="15" viewBox="0 0 256 256" fill="currentColor"><path d="M216,32H88a8,8,0,0,0-8,8V80H40a8,8,0,0,0-8,8V216a8,8,0,0,0,8,8H168a8,8,0,0,0,8-8V176h40a8,8,0,0,0,8-8V40A8,8,0,0,0,216,32ZM160,208H48V96H160Zm48-48H176V88a8,8,0,0,0-8-8H96V48H208Z"/></svg></button></div><pre><code class="hljs">${html}</code></pre></div>`
}
export function renderMarkdownSafe(src: string) {
  // for AI answers: markdown + KaTeX
  const blocks: string[] = []
  src = src.replace(/\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$/g, (_m, a, b) => { blocks.push((a ?? b).trim()); return `\n\nKTXB${blocks.length - 1}Q\n\n` })
  const inl: string[] = []
  src = src.replace(/\\\(([\s\S]+?)\\\)|(?<![\\$\w])\$([^$\n]+?)\$(?!\w)/g, (_m, a, b) => { inl.push((a ?? b).trim()); return `KTXI${inl.length - 1}Q` })
  let html = amd.render(src)
  const k = (t: string, d: boolean) => { try { return katex.renderToString(t, { displayMode: d, throwOnError: false }) } catch { return t } }
  html = html.replace(/<p>KTXB(\d+)Q<\/p>|KTXB(\d+)Q/g, (_m, a, b) => k(blocks[+(a ?? b)], true))
  html = html.replace(/KTXI(\d+)Q/g, (_m, i) => k(inl[+i], false))
  return html
}

export function download(name: string, data: string | Blob, type = 'text/plain') {
  const blob = typeof data === 'string' ? new Blob([data], { type: type + ';charset=utf-8' }) : data
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
