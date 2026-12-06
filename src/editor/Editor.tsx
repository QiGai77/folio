import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useEditor, EditorContent, type Editor as TEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Image from '@tiptap/extension-image'
import Highlight from '@tiptap/extension-highlight'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { Details, DetailsSummary, DetailsContent } from '@tiptap/extension-details'
import { Mathematics } from '@tiptap/extension-mathematics'
import { common, createLowlight } from 'lowlight'
import 'katex/dist/katex.min.css'
import {
  Plus, TextAa, CheckSquare, Image as ImageIcon, Sigma, TextB, TextItalic, TextStrikethrough, LinkSimple, ArrowUUpLeft, ArrowUUpRight, CaretDown, Highlighter, Code,
} from '@phosphor-icons/react'
import { Callout, Viz, PageLink } from './nodes'
import { AiMarks } from './aiMarks'
import { CodeBlockView, LANGS } from './CodeBlock'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { buildCommands, filterCommands, type SlashCmd, type SlashCtx } from './commands'
import MathSheet from './MathSheet'
import { blankData, type VizTool } from '../plugins/registry'
import { Sheet, useDialog } from '../components/ui'
import './editor.css'

export const lowlight = createLowlight(common)
for (const [name, fn] of Object.entries(LANGS.extra)) lowlight.register(name, fn as any)

export async function fileToDataURL(file: File, max = 1600): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new window.Image(); i.onload = () => res(i); i.onerror = rej; i.src = url })
    const k = Math.min(1, max / Math.max(img.width, img.height))
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.86)
  } finally { URL.revokeObjectURL(url) }
}


export function buildExtensions(h: { onInlineMath?: (n: any, pos: number) => void; onBlockMath?: (n: any, pos: number) => void } = {}) {
  return [
      StarterKit.configure({ codeBlock: false, link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener', target: '_blank' } } }),
      Placeholder.configure({
        placeholder: ({ node }) => node.type.name === 'heading' ? `标题 ${node.attrs.level}` : node.type.name === 'detailsSummary' ? '开关标题' : '输入 / 插入区块',
        includeChildren: true,
      }),
      TaskList, TaskItem.configure({ nested: true }),
      Image.configure({ allowBase64: true }),
      Highlight,
      CodeBlockLowlight.extend({
        addAttributes() { return { ...this.parent?.(), view: { default: null, parseHTML: el => el.getAttribute('data-view'), renderHTML: a => (a.view ? { 'data-view': a.view } : {}) } } },
        addNodeView() { return ReactNodeViewRenderer(CodeBlockView) },
      }).configure({ lowlight, defaultLanguage: null }),
      Details.configure({ persist: true, HTMLAttributes: { class: 'details' } }), DetailsSummary, DetailsContent,
      Mathematics.configure({
        katexOptions: { throwOnError: false },
        inlineOptions: { onClick: h.onInlineMath },
        blockOptions: { onClick: h.onBlockMath },
      }),
      Callout, Viz, PageLink, AiMarks,
  ]
}

interface SlashState { from: number; to: number; q: string; x: number; y: number; below: boolean }

export default function Editor({ content, onChange, pluginOn, onNewSubPage, autofocus, onReady, onFocusChange }: {
  content: unknown; onChange: (json: unknown, text: string) => void; pluginOn: boolean
  onNewSubPage: (kind: 'page' | 'database') => Promise<string | null>; autofocus?: boolean
  onReady?: (e: TEditor) => void; onFocusChange?: (f: boolean) => void
}) {
  const dlg = useDialog()
  const [slash, setSlash] = useState<SlashState | null>(null)
  const [sel, setSel] = useState(0)
  const [math, setMath] = useState<{ display: boolean; tex: string; pos?: number } | null>(null)
  const [turnInto, setTurnInto] = useState(false)
  const [focused, setFocused] = useState(false)
  const [kb, setKb] = useState(0)
  const fileRef = useRef<HTMLInputElement>(null)
  const cmds = useMemo(() => buildCommands(pluginOn), [pluginOn])
  const list = slash ? filterCommands(cmds, slash.q) : []
  const st = useRef({ slash, list, sel }); st.current = { slash, list, sel }
  const edRef = useRef<TEditor | null>(null)

  const ctx: SlashCtx = {
    openMath: display => setMath({ display, tex: '' }),
    pickImage: () => fileRef.current?.click(),
    newSubPage: async kind => { const id = await onNewSubPage(kind); if (id) edRef.current?.chain().focus().insertPageLink(id).run() },
    insertViz: (tool: VizTool) => edRef.current?.chain().focus().insertViz(tool, blankData(tool)).run(),
  }
  const runCmd = (c: SlashCmd) => {
    const e = edRef.current; const s = st.current.slash
    if (!e || !s) return
    e.chain().focus().deleteRange({ from: s.from, to: s.to }).run()
    setSlash(null)
    c.run(e, ctx)
  }

  const editor = useEditor({
    extensions: buildExtensions({
      onInlineMath: (node, pos) => setMath({ display: false, tex: node.attrs.latex, pos }),
      onBlockMath: (node, pos) => setMath({ display: true, tex: node.attrs.latex, pos }),
    }),
    content: (content as object) || '',
    autofocus: autofocus ? 'end' : false,
    editorProps: {
      attributes: { class: 'prose', spellcheck: 'false' },
      handleKeyDown: (_v, ev) => {
        const { slash, list, sel } = st.current
        if (!slash || !list.length) return false
        if (ev.key === 'ArrowDown') { setSel((sel + 1) % list.length); return true }
        if (ev.key === 'ArrowUp') { setSel((sel - 1 + list.length) % list.length); return true }
        if (ev.key === 'Enter') { runCmd(list[sel]); return true }
        if (ev.key === 'Escape') { setSlash(null); return true }
        return false
      },
      handlePaste: (_v, ev) => {
        const f = Array.from(ev.clipboardData?.files || []).find(f => f.type.startsWith('image/'))
        if (!f) return false
        fileToDataURL(f).then(src => edRef.current?.chain().focus().setImage({ src }).run())
        return true
      },
    },
    onUpdate: ({ editor }) => { onChange(editor.getJSON(), editor.getText()); detect(editor) },
    onSelectionUpdate: ({ editor }) => detect(editor),
    onFocus: () => setFocused(true),
    onBlur: () => setTimeout(() => { if (!document.activeElement?.closest('.ed-toolbar, .sheet')) setFocused(false) }, 120),
  })
  edRef.current = editor
  useEffect(() => { if (editor) onReady?.(editor) }, [editor]) // eslint-disable-line
  useEffect(() => { onFocusChange?.(focused) }, [focused]) // eslint-disable-line

  function detect(e: TEditor) {
    const { $from, empty } = e.state.selection
    if (!empty || $from.parent.type.spec.code) return setSlash(null)
    const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')
    const m = before.match(/(?:^|\s)\/([^\s/]{0,20})$/)
    if (!m) return setSlash(null)
    const from = $from.pos - m[1].length - 1
    const c = e.view.coordsAtPos($from.pos)
    const below = c.bottom + 320 < (window.visualViewport?.height || window.innerHeight)
    setSlash(s => { if (!s || s.q !== m[1]) setSel(0); return { from, to: $from.pos, q: m[1], x: c.left, y: below ? c.bottom + 6 : c.top - 6, below } })
  }

  // keyboard height (iOS / Android) for the toolbar
  useEffect(() => {
    const vv = window.visualViewport; if (!vv) return
    const f = () => setKb(Math.max(0, window.innerHeight - vv.height - vv.offsetTop))
    vv.addEventListener('resize', f); vv.addEventListener('scroll', f); f()
    return () => { vv.removeEventListener('resize', f); vv.removeEventListener('scroll', f) }
  }, [])

  const setLink = async () => {
    if (!editor) return
    const prev = editor.getAttributes('link').href || ''
    const url = await dlg.prompt('链接地址', prev, 'https://')
    if (url === null) return
    if (!url) editor.chain().focus().extendMarkRange('link').unsetLink().run()
    else editor.chain().focus().extendMarkRange('link').setLink({ href: /^https?:|^mailto:/.test(url) ? url : 'https://' + url }).run()
  }

  if (!editor) return null
  const openSlash = () => { editor.chain().focus().insertContent('/').run() }

  return (
    <div className="editor">
      <EditorContent editor={editor} />
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={async e => {
        const f = e.target.files?.[0]; e.target.value = ''
        if (f) editor.chain().focus().setImage({ src: await fileToDataURL(f) }).run()
      }} />

      {slash && list.length > 0 && createPortal(
        <div className="slash glass" style={{ left: Math.min(Math.max(12, slash.x - 16), window.innerWidth - 332), top: slash.below ? slash.y : undefined, bottom: slash.below ? undefined : window.innerHeight - slash.y }}
          onMouseDown={e => e.preventDefault()}>
          <div className="slash-scroll">
            {list.map((c, i) => (
              <div key={c.id}>
                {(i === 0 || list[i - 1].group !== c.group) && <div className="slash-group">{c.group}</div>}
                <button className={'slash-item' + (i === sel ? ' on' : '')} onMouseEnter={() => setSel(i)} onClick={() => runCmd(c)}>
                  <span className="slash-ic">{c.icon}</span>
                  <span className="grow"><span className="slash-t">{c.title}</span><span className="slash-d">{c.desc}</span></span>
                </button>
              </div>
            ))}
          </div>
        </div>, document.body)}

      {focused && createPortal(
        <div className="ed-toolbar glass" style={{ bottom: kb > 80 ? kb + 8 : `calc(14px + var(--safe-b))` }} onMouseDown={e => e.preventDefault()}>
          <div className="tb-scroll">
            <button onClick={openSlash} aria-label="插入"><Plus size={22} color="var(--blue)" weight="bold" /></button>
            <button onClick={() => setTurnInto(true)} aria-label="转换"><TextAa size={22} /><CaretDown size={10} /></button>
            <button className={editor.isActive('bold') ? 'on' : ''} onClick={() => editor.chain().focus().toggleBold().run()} aria-label="粗体"><TextB size={21} /></button>
            <button className={editor.isActive('italic') ? 'on' : ''} onClick={() => editor.chain().focus().toggleItalic().run()} aria-label="斜体"><TextItalic size={21} /></button>
            <button className={editor.isActive('strike') ? 'on' : ''} onClick={() => editor.chain().focus().toggleStrike().run()} aria-label="删除线"><TextStrikethrough size={21} /></button>
            <button className={editor.isActive('highlight') ? 'on' : ''} onClick={() => editor.chain().focus().toggleHighlight().run()} aria-label="高亮"><Highlighter size={21} /></button>
            <button className={editor.isActive('code') ? 'on' : ''} onClick={() => editor.chain().focus().toggleCode().run()} aria-label="行内代码"><Code size={21} /></button>
            <button className={editor.isActive('taskList') ? 'on' : ''} onClick={() => editor.chain().focus().toggleTaskList().run()} aria-label="待办"><CheckSquare size={21} /></button>
            <button onClick={() => setMath({ display: false, tex: '' })} aria-label="公式"><Sigma size={21} /></button>
            <button onClick={() => fileRef.current?.click()} aria-label="图片"><ImageIcon size={21} /></button>
            <button className={editor.isActive('link') ? 'on' : ''} onClick={setLink} aria-label="链接"><LinkSimple size={21} /></button>
            <button disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()} aria-label="撤销"><ArrowUUpLeft size={21} /></button>
            <button disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()} aria-label="重做"><ArrowUUpRight size={21} /></button>
          </div>
        </div>, document.body)}

      <Sheet open={turnInto} onClose={() => setTurnInto(false)} title="转换为">
        <div className="menu">
          {buildCommands(false).filter(c => ['p', 'h1', 'h2', 'h3', 'todo', 'ul', 'ol', 'toggle', 'quote', 'callout', 'code'].includes(c.id)).map(c => (
            <button key={c.id} className="menu-item" onClick={() => { setTurnInto(false); c.run(editor, ctx) }}><span className="mi-icon">{c.icon}</span>{c.title}</button>
          ))}
        </div>
      </Sheet>

      <MathSheet open={!!math} initial={math?.tex || ''} display={!!math?.display} onClose={() => setMath(null)}
        onDelete={math?.pos !== undefined ? () => {
          if (math.display) editor.chain().focus().deleteBlockMath({ pos: math.pos }).run()
          else editor.chain().focus().deleteInlineMath({ pos: math.pos }).run()
        } : undefined}
        onDone={tex => {
          if (!math) return
          if (math.pos !== undefined) {
            if (math.display) editor.chain().focus().updateBlockMath({ latex: tex, pos: math.pos }).run()
            else editor.chain().focus().updateInlineMath({ latex: tex, pos: math.pos }).run()
          } else if (math.display) editor.chain().focus().insertBlockMath({ latex: tex }).run()
          else editor.chain().focus().insertInlineMath({ latex: tex }).run()
        }} />
    </div>
  )
}
