import { db, type Skill, type Workflow } from '../db'

export const BUILTIN_SKILLS: Skill[] = [
  {
    id: 'sk-explain', name: '讲解知识点', icon: 'BookOpen', desc: '从定义讲到例题', tools: ['read'], builtin: true, order: 0,
    prompt: '用直观的方式讲解用户问的知识点：先一句话说清它是什么，再讲为什么，最后给一个工科例题并完整求解。需要页面内容时用 read_page 读取。',
  },
  {
    id: 'sk-quiz', name: '出练习题', icon: 'PencilSimpleLine', desc: '写入习题集数据库', tools: ['read', 'database'], builtin: true, order: 1,
    prompt: '根据用户给的页面或主题出练习题（默认 3 道，由易到难）。\n1. 用 list_pages 找名字里带「习题」的数据库；找到就用 read_page 看它的属性，按已有属性和选项填写。\n2. 没有就用 create_database 新建「习题集」（属性：难度 select[基础/中等/提高]、状态 status[未开始/进行中/已完成]、日期 date）。\n3. 用 add_database_rows 写入，每题一行：「名称」写题目简称，body 写完整题目、答案和解析（公式用 LaTeX）。\n最后在回答里简要列出题目。',
  },
  {
    id: 'sk-draw', name: '画图', icon: 'ChartLine', desc: '调用可视化工具', tools: ['read', 'page'], builtin: true, order: 2,
    prompt: '把内容画成图。思维导图用 ```mindmap 代码块（第一行中心主题，每级缩进两个空格）；流程图、系统框图用 ```mermaid；函数波形用 ```plot（每行一个关于 t 的表达式，可用 u(t)、rect(t)、sinc(t)、sin、cos、exp，最后一行写 # t ∈ [-5, 5]）。如果用户在某个页面里提出要求，用 edit_page 的 append 把图加到那一页；否则直接写在回答里。',
  },
  {
    id: 'sk-summary', name: '总结页面', icon: 'Article', desc: '生成考前讲义', tools: ['read', 'page'], builtin: true, order: 3,
    prompt: '把用户指定的页面压缩成一页考前讲义：核心公式（LaTeX）、关键结论、易错点、一道典型例题。用 create_page 新建子页面，标题为「原标题 · 讲义」，parent_id 设为原页面 id。回答里只说讲义放在哪、包含什么。',
  },
  {
    id: 'sk-edit', name: '改这一页', icon: 'PencilSimple', desc: '按要求直接修改页面', tools: ['read', 'page'], builtin: true, order: 4,
    prompt: '按用户的要求直接修改页面：先 read_page，再用 edit_page 只改需要改的块，其余保持原样。公式一律用 LaTeX。改完用一两句话说明改了什么。',
  },
  {
    id: 'sk-table', name: '整理成数据库', icon: 'Table', desc: '把列表变成表格', tools: ['read', 'database'], builtin: true, order: 5,
    prompt: '把页面里的列表、表格或零散条目整理成数据库：先 read_page，归纳出合适的属性，用 create_database 新建（parent_id 设为原页面），再用 add_database_rows 写入全部条目。',
  },
  {
    id: 'sk-look', name: '定制外观', icon: 'Palette', desc: '改主题或这一页的样式', tools: ['read', 'style'], builtin: true, order: 6,
    prompt: '按用户的描述定制外观。说的是整个 App（主题、配色、字体、暗色）就先 get_theme 再 set_theme；说的是「这一页」就用 set_page_style。配色要克制、有层次，保证文字和背景对比度足够。改完用一句话说明改了什么，并告诉用户可以在「我的 → 外观」恢复默认。',
  },
  {
    id: 'sk-html', name: '做成网页', icon: 'Browser', desc: '整页 HTML 交互页面', tools: ['read', 'page'], builtin: true, order: 7,
    prompt: '用 create_html_page 做一个整页 HTML 页面（改现有 HTML 页面用 read_page 再 set_page_html）。要求：完整的 HTML 文档，CSS 和 JS 内联，手机竖屏优先，顶部留 64px，字体用 system-ui，配色干净克制；有交互就把控件做大、做顺手；涉及公式和信号时可以用 canvas 画图。不要输出外链图片。'
  },
]

export const BUILTIN_WORKFLOWS: Workflow[] = [
  { id: 'wf-after', name: '课后整理', desc: '整理笔记 → 思维导图 → 练习题', steps: ['sk-edit', 'sk-draw', 'sk-quiz'], builtin: true, order: 0 },
  { id: 'wf-exam', name: '考前复习', desc: '讲义 → 练习题', steps: ['sk-summary', 'sk-quiz'], builtin: true, order: 1 },
]

/** extra instruction for each workflow step (keyed by skill id) */
export const WORKFLOW_HINT: Record<string, string> = {
  'sk-edit': '把这页课堂笔记整理干净：补全标题层级，口语化的句子改成书面表达，公式统一成 LaTeX。不要删掉内容。',
  'sk-draw': '把这一页的知识结构画成思维导图，追加到页面末尾。',
  'sk-quiz': '根据这一页出 3 道练习题并写入习题集。',
  'sk-summary': '为这一页生成考前讲义。',
}

export async function ensureSkills() {
  const have = new Set(await db.skills.toCollection().primaryKeys())
  const missing = BUILTIN_SKILLS.filter(s => !have.has(s.id))
  if (missing.length) await db.skills.bulkPut(missing)
  const haveW = new Set(await db.workflows.toCollection().primaryKeys())
  const missW = BUILTIN_WORKFLOWS.filter(w => !haveW.has(w.id))
  if (missW.length) await db.workflows.bulkPut(missW)
}
