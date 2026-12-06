import { generateJSON } from '@tiptap/core'
import { buildExtensions } from '../editor/Editor'
import { markdownToHTML, plainFromMarkdown } from './markdown'
import { db, updatePage, createPage } from '../db'

export function mdToDoc(md: string) {
  return generateJSON(markdownToHTML(md), buildExtensions()) as { type: 'doc'; content: unknown[] }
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
