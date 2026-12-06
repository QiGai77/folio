import type { Editor } from '@tiptap/core'
import type { ReactNode } from 'react'
import {
  TextT, TextHOne, TextHTwo, TextHThree, ListBullets, ListNumbers, CheckSquare, CaretCircleRight, Quotes, Lightbulb, Minus, Code,
  Sigma, MathOperations, Image as ImageIcon, FileText, Table, PencilSimpleLine, TreeStructure, ChartLine, FlowArrow, Cpu,
} from '@phosphor-icons/react'
import type { VizTool } from '../plugins/registry'

export interface SlashCmd {
  id: string; group: string; title: string; desc: string; icon: ReactNode; keys: string[]
  run: (e: Editor, ctx: SlashCtx) => void
}
export interface SlashCtx {
  openMath: (display: boolean) => void
  pickImage: () => void
  newSubPage: (kind: 'page' | 'database') => void
  insertViz: (tool: VizTool) => void
}
const I = (C: any) => <C size={20} />

export function buildCommands(pluginOn: boolean): SlashCmd[] {
  const base: SlashCmd[] = [
    { id: 'p', group: '基础区块', title: '正文', desc: '普通文字段落', icon: I(TextT), keys: ['text', 'zw', '文本', '正文'], run: e => e.chain().focus().setParagraph().run() },
    { id: 'h1', group: '基础区块', title: '标题 1', desc: '大标题', icon: I(TextHOne), keys: ['h1', 'bt', '标题'], run: e => e.chain().focus().setHeading({ level: 1 }).run() },
    { id: 'h2', group: '基础区块', title: '标题 2', desc: '中标题', icon: I(TextHTwo), keys: ['h2', 'bt', '标题'], run: e => e.chain().focus().setHeading({ level: 2 }).run() },
    { id: 'h3', group: '基础区块', title: '标题 3', desc: '小标题', icon: I(TextHThree), keys: ['h3', 'bt', '标题'], run: e => e.chain().focus().setHeading({ level: 3 }).run() },
    { id: 'todo', group: '基础区块', title: '待办清单', desc: '可勾选的任务', icon: I(CheckSquare), keys: ['todo', 'dbqd', '待办', '任务', 'check'], run: e => e.chain().focus().toggleTaskList().run() },
    { id: 'ul', group: '基础区块', title: '项目符号列表', desc: '无序列表', icon: I(ListBullets), keys: ['ul', 'list', 'lb', '列表'], run: e => e.chain().focus().toggleBulletList().run() },
    { id: 'ol', group: '基础区块', title: '编号列表', desc: '有序列表', icon: I(ListNumbers), keys: ['ol', 'bh', '编号'], run: e => e.chain().focus().toggleOrderedList().run() },
    { id: 'toggle', group: '基础区块', title: '开关列表', desc: '折叠起推导过程', icon: I(CaretCircleRight), keys: ['toggle', 'kg', '开关', '折叠'], run: e => e.chain().focus().setDetails().run() },
    { id: 'quote', group: '基础区块', title: '引用', desc: '引述一段话', icon: I(Quotes), keys: ['quote', 'yy', '引用'], run: e => e.chain().focus().toggleBlockquote().run() },
    { id: 'callout', group: '基础区块', title: '提示框', desc: '突出一段提醒', icon: I(Lightbulb), keys: ['callout', 'tsk', '提示', '标注'], run: e => e.chain().focus().setCallout().run() },
    { id: 'hr', group: '基础区块', title: '分割线', desc: '分隔内容', icon: I(Minus), keys: ['hr', 'fgx', '分割', 'divider'], run: e => e.chain().focus().setHorizontalRule().run() },
    { id: 'code', group: '基础区块', title: '代码', desc: '记录代码片段，支持高亮', icon: I(Code), keys: ['code', 'dm', '代码'], run: e => e.chain().focus().toggleCodeBlock().run() },
    { id: 'bmath', group: '公式', title: '公式块', desc: '插入 LaTeX 独立公式', icon: I(Sigma), keys: ['math', 'gs', '公式', 'latex', 'tex'], run: (_e, c) => c.openMath(true) },
    { id: 'imath', group: '公式', title: '行内公式', desc: '在文字里插入公式', icon: I(MathOperations), keys: ['inline', 'hngs', '行内', '公式'], run: (_e, c) => c.openMath(false) },
    { id: 'img', group: '媒体', title: '图片', desc: '从相册或文件插入', icon: I(ImageIcon), keys: ['image', 'tp', '图片', '照片'], run: (_e, c) => c.pickImage() },
    { id: 'page', group: '页面', title: '子页面', desc: '在此页下新建页面', icon: I(FileText), keys: ['page', 'ym', '页面', '子页面'], run: (_e, c) => c.newSubPage('page') },
    { id: 'db', group: '页面', title: '数据库', desc: '表格、看板、日历等视图', icon: I(Table), keys: ['db', 'database', 'sjk', '数据库', '表格'], run: (_e, c) => c.newSubPage('database') },
  ]
  if (!pluginOn) return base
  const viz: [VizTool, string, string, any, string[]][] = [
    ['excalidraw', 'Excalidraw 手绘白板', '手绘风草图、框图', PencilSimpleLine, ['白板', '手绘', 'excalidraw', 'hb', 'draw', '画']],
    ['mindmap', '思维导图', '把知识点展开成树', TreeStructure, ['思维导图', '导图', 'mindmap', 'swdt', '画']],
    ['plot', '函数绘图', '输入表达式画波形', ChartLine, ['函数', '绘图', '波形', 'plot', 'hs', '画']],
    ['flow', '流程图', '算法步骤与分支', FlowArrow, ['流程图', 'flow', 'mermaid', 'lct', '画']],
    ['signal', '信号框图', '系统级联与反馈', Cpu, ['框图', '信号', '系统', 'kt', 'block', '画']],
  ]
  return [...base, ...viz.map(([tool, title, desc, ic, keys]) => ({ id: 'viz-' + tool, group: '可视化工具', title, desc, icon: I(ic), keys, run: (_e: Editor, c: SlashCtx) => c.insertViz(tool) }))]
}

export function filterCommands(all: SlashCmd[], q: string) {
  const s = q.trim().toLowerCase()
  if (!s) return all
  const score = (c: SlashCmd) => c.keys.some(k => k.toLowerCase() === s) ? 0 : c.title.toLowerCase().startsWith(s) || c.keys.some(k => k.toLowerCase().startsWith(s)) ? 1 : 2
  return all.filter(c => c.title.toLowerCase().includes(s) || c.keys.some(k => k.toLowerCase().includes(s)))
    .map((c, i) => ({ c, i, s: score(c) })).sort((a, b) => a.s - b.s || a.i - b.i).map(x => x.c)
}
