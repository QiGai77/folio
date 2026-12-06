import { generateJSON } from '@tiptap/core'
import { buildExtensions } from '../editor/Editor'
import { markdownToHTML, plainFromMarkdown } from './markdown'
import { db, updatePage, createPage } from '../db'

const PALETTE = ['#2383E2', '#EB5757', '#0F7B6C', '#D9730D', '#9065B0']
/** fenced ```mindmap / ```mermaid / ```plot become visual blocks */
function vizFromCode(n: any): any {
  if (n?.type !== 'codeBlock') return n
  const lang = (n.attrs?.language || '').toLowerCase()
  const code: string = (n.content || []).map((c: any) => c.text || '').join('')
  if (lang === 'mindmap') return { type: 'viz', attrs: { tool: 'mindmap', data: JSON.stringify({ src: code.trim() }) } }
  if (lang === 'mermaid') return { type: 'viz', attrs: { tool: 'flow', data: JSON.stringify({ code: code.trim() }) } }
  if (lang === 'plot') {
    const lines = code.split('\n').map(l => l.trim()).filter(Boolean)
    let xmin = -5, xmax = 5
    const exprs: string[] = []
    for (const l of lines) {
      const m = l.match(/^#.*?\[\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\]/)
      if (m) { xmin = +m[1]; xmax = +m[2]; continue }
      if (l.startsWith('#')) continue
      exprs.push(l.replace(/^[a-zA-Z]\w*\(t\)\s*=\s*/, '').replace(/^y\s*=\s*/, ''))
    }
    if (!exprs.length) return n
    return { type: 'viz', attrs: { tool: 'plot', data: JSON.stringify({ curves: exprs.slice(0, 5).map((expr, i) => ({ expr, color: PALETTE[i] })), xmin, xmax, ymin: null, ymax: null, xlabel: 't', ylabel: '' }) } }
  }
  return n
}
export function mdToDoc(md: string) {
  const doc = generateJSON(markdownToHTML(md), buildExtensions()) as { type: 'doc'; content: unknown[] }
  doc.content = (doc.content || []).map(vizFromCode)
  return doc
}

export async function appendMarkdown(pageId: string, md: string) {
  const p = await db.pages.get(pageId); if (!p) return
  const add = mdToDoc(md)
  const cur = (p.content && typeof p.content === 'object' ? p.content : { type: 'doc', content: [] }) as { type: 'doc'; content: unknown[] }
  const content = { type: 'doc', content: [...(cur.content || []).filter((n: any) => !(n.type === 'paragraph' && !n.content)), { type: 'horizontalRule' }, ...add.content] }
  await updatePage(pageId, { content, text: (p.text || '') + '\n' + plainFromMarkdown(md) })
}

export async function pageFromMarkdown(title: string, md: string, parentId: string | null = null) {
  return createPage({ title, parentId, content: mdToDoc(md), text: plainFromMarkdown(md) })
}
