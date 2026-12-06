import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { FileText, Table, ArrowSquareOut } from '@phosphor-icons/react'
import { db } from '../db'
import { VizPreview, VizEditor } from '../plugins/VizBlocks'
import { vizMeta, type VizTool } from '../plugins/registry'
import { EmojiPicker } from '../components/ui'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: { setCallout: (emoji?: string) => ReturnType }
    viz: { insertViz: (tool: VizTool, data: unknown) => ReturnType }
    pageLink: { insertPageLink: (pageId: string) => ReturnType }
  }
}

/* ---------- Callout ---------- */
function CalloutView({ node, updateAttributes, editor }: NodeViewProps) {
  const [pick, setPick] = useState(false)
  return (
    <NodeViewWrapper className="callout">
      <button contentEditable={false} className="callout-emoji" onClick={() => editor.isEditable && setPick(true)}>{node.attrs.emoji || '💡'}</button>
      <NodeViewContent className="callout-body" />
      <EmojiPicker open={pick} onClose={() => setPick(false)} onPick={e => updateAttributes({ emoji: e || '💡' })} />
    </NodeViewWrapper>
  )
}
export const Callout = Node.create({
  name: 'callout', group: 'block', content: 'paragraph+', defining: true,
  addAttributes: () => ({ emoji: { default: '💡' } }),
  parseHTML: () => [{ tag: 'div[data-callout]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '' }), 0],
  addNodeView() { return ReactNodeViewRenderer(CalloutView) },
  addCommands() {
    return { setCallout: (emoji = '💡') => ({ commands }) => commands.wrapIn(this.name, { emoji }) }
  },
})

/* ---------- Visualization block (plugin) ---------- */
function VizView({ node, updateAttributes, selected, editor, getPos }: NodeViewProps) {
  const [open, setOpen] = useState<boolean>(!!node.attrs.autoOpen)
  const tool = node.attrs.tool as VizTool
  let data: unknown = null
  try { data = JSON.parse(node.attrs.data || 'null') } catch { /* ignore */ }
  return (
    <NodeViewWrapper className={'viz-block' + (selected ? ' sel' : '')} data-drag-handle>
      <div contentEditable={false}>
        <button className="viz-click" onClick={() => editor.isEditable && setOpen(true)}>
          <VizPreview tool={tool} data={data} />
        </button>
        <div className="viz-cap">{vizMeta(tool)?.name}</div>
        {open && <VizEditor tool={tool} data={data}
          onSave={d => updateAttributes({ data: JSON.stringify(d), autoOpen: false })}
          onClose={() => {
            setOpen(false); updateAttributes({ autoOpen: false })
            const pos = typeof getPos === 'function' ? getPos() : undefined
            if (typeof pos === 'number') setTimeout(() => editor.chain().focus(Math.min(pos + node.nodeSize + 1, editor.state.doc.content.size)).run(), 30)
          }} />}
      </div>
    </NodeViewWrapper>
  )
}
export const Viz = Node.create({
  name: 'viz', group: 'block', atom: true, draggable: true, selectable: true,
  addAttributes: () => ({ tool: { default: 'mindmap' }, data: { default: 'null' }, autoOpen: { default: false, rendered: false } }),
  parseHTML: () => [{ tag: 'div[data-viz]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-viz': '' })],
  addNodeView() { return ReactNodeViewRenderer(VizView) },
  addCommands() {
    return {
      insertViz: (tool, data) => ({ commands }) =>
        commands.insertContent([{ type: this.name, attrs: { tool, data: JSON.stringify(data), autoOpen: true } }, { type: 'paragraph' }]),
    }
  },
})

/* ---------- Sub page link ---------- */
function PageLinkView({ node }: NodeViewProps) {
  const nav = useNavigate()
  const p = useLiveQuery(() => db.pages.get(node.attrs.pageId as string), [node.attrs.pageId])
  if (p === undefined) return <NodeViewWrapper className="pagelink" />
  const gone = !p || p.deletedAt
  return (
    <NodeViewWrapper className="pagelink">
      <button contentEditable={false} className={'pagelink-btn' + (gone ? ' gone' : '')} onClick={() => !gone && nav(`/p/${p!.id}`)}>
        <span className="pl-ic">{p?.icon || (p?.kind === 'database' ? <Table size={18} /> : <FileText size={18} />)}</span>
        <span className="pl-t">{gone ? '页面已删除' : (p!.title || '无标题')}</span>
        {!gone && <ArrowSquareOut size={14} className="faint" />}
      </button>
    </NodeViewWrapper>
  )
}
export const PageLink = Node.create({
  name: 'pageLink', group: 'block', atom: true, selectable: true, draggable: true,
  addAttributes: () => ({ pageId: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-pagelink]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-pagelink': '' })],
  addNodeView() { return ReactNodeViewRenderer(PageLinkView) },
  addCommands() {
    return { insertPageLink: pageId => ({ commands }) => commands.insertContent([{ type: this.name, attrs: { pageId } }, { type: 'paragraph' }]) }
  },
})
