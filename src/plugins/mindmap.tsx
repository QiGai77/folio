// Outline text → horizontal tree (SVG). Each line is a node; indentation (2 spaces / tab / leading "-") sets depth.
export interface MNode { text: string; children: MNode[] }

export function parseOutline(src: string): MNode | null {
  const lines = src.split('\n').map(l => l.replace(/\t/g, '  ')).filter(l => l.trim())
  if (!lines.length) return null
  const items = lines.map(l => {
    const m = l.match(/^(\s*)(?:[-*+]\s+|\d+[.)]\s+)?(.*)$/)!
    return { depth: Math.floor(m[1].length / 2), text: m[2].trim() }
  })
  const root: MNode = { text: items[0].text, children: [] }
  const stack: { node: MNode; depth: number }[] = [{ node: root, depth: items[0].depth }]
  for (const it of items.slice(1)) {
    const node: MNode = { text: it.text, children: [] }
    while (stack.length > 1 && stack[stack.length - 1].depth >= it.depth) stack.pop()
    stack[stack.length - 1].node.children.push(node)
    stack.push({ node, depth: it.depth })
  }
  return root
}

const BRANCH = ['#5B97BD', '#6C9B7D', '#D9730D', '#A782C3', '#CB9433', '#C14C8A', '#CD5A50']
function measure(t: string, size: number) {
  let w = 0
  for (const ch of t) w += /[\u2E80-\uFFFF]/.test(ch) ? size : size * 0.56
  return w
}

interface Laid { x: number; y: number; w: number; h: number; text: string; depth: number; color: string; kids: Laid[] }

export function layout(root: MNode) {
  const GAPX = 44, GAPY = 12
  const sz = (d: number) => (d === 0 ? 17 : d === 1 ? 15 : 14)
  let maxX = 0
  function build(n: MNode, depth: number, color: string): Laid {
    const s = sz(depth)
    const w = measure(n.text || ' ', s) + (depth === 0 ? 32 : depth === 1 ? 24 : 8)
    const h = depth === 0 ? 40 : depth === 1 ? 32 : 26
    return { x: 0, y: 0, w, h, text: n.text, depth, color, kids: n.children.map((c, i) => build(c, depth + 1, depth === 0 ? BRANCH[i % BRANCH.length] : color)) }
  }
  const t = build(root, 0, '#37352F')
  function height(n: Laid): number {
    if (!n.kids.length) return n.h
    return Math.max(n.h, n.kids.reduce((a, k) => a + height(k), 0) + GAPY * (n.kids.length - 1))
  }
  function place(n: Laid, x: number, top: number) {
    const H = height(n)
    n.x = x; n.y = top + H / 2 - n.h / 2
    maxX = Math.max(maxX, x + n.w)
    let cy = top + (H - (n.kids.reduce((a, k) => a + height(k), 0) + GAPY * (n.kids.length - 1))) / 2
    for (const k of n.kids) { place(k, x + n.w + GAPX, cy); cy += height(k) + GAPY }
  }
  const H = height(t)
  place(t, 0, 0)
  return { tree: t, width: maxX, height: H }
}

export function MindMapSVG({ src, maxHeight }: { src: string; maxHeight?: number }) {
  const root = parseOutline(src)
  if (!root) return <div className="faint" style={{ padding: 24, textAlign: 'center', fontSize: 14 }}>写下第一行作为中心主题</div>
  const { tree, width, height } = layout(root)
  const P = 12
  const els: React.ReactNode[] = []
  let k = 0
  function draw(n: Laid) {
    for (const c of n.kids) {
      const x1 = n.x + n.w, y1 = n.y + n.h / 2, x2 = c.x, y2 = c.y + c.h / 2, mx = (x1 + x2) / 2
      els.push(<path key={k++} d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} fill="none" stroke={c.color} strokeWidth={c.depth === 1 ? 2 : 1.4} strokeLinecap="round" opacity={0.9} />)
      draw(c)
    }
    if (n.depth === 0) {
      els.push(<rect key={k++} x={n.x} y={n.y} width={n.w} height={n.h} rx={n.h / 2} fill="#37352F" />)
      els.push(<text key={k++} x={n.x + n.w / 2} y={n.y + n.h / 2 + 6} textAnchor="middle" fontSize={17} fontWeight={700} fill="#fff" fontFamily="var(--serif)">{n.text}</text>)
    } else if (n.depth === 1) {
      els.push(<rect key={k++} x={n.x} y={n.y} width={n.w} height={n.h} rx={8} fill="#fff" stroke={n.color} strokeWidth={1.6} />)
      els.push(<text key={k++} x={n.x + n.w / 2} y={n.y + n.h / 2 + 5} textAnchor="middle" fontSize={15} fontWeight={500} fill="#37352F" fontFamily="var(--ui)">{n.text}</text>)
    } else {
      els.push(<text key={k++} x={n.x + 4} y={n.y + n.h / 2 + 5} fontSize={14} fill="#37352F" fontFamily="var(--ui)">{n.text}</text>)
      els.push(<line key={k++} x1={n.x} x2={n.x + n.w} y1={n.y + n.h} y2={n.y + n.h} stroke={n.color} strokeWidth={1.4} strokeLinecap="round" />)
    }
  }
  draw(tree)
  return (
    <svg viewBox={`${-P} ${-P} ${width + 2 * P} ${height + 2 * P}`} width="100%" style={{ display: 'block', maxHeight, overflow: 'visible' }}>
      {els}
    </svg>
  )
}
