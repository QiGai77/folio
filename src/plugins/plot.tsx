// Safe expression compiler + SVG function plotter (engineering friendly: u, rect, tri, sinc, sgn …)
const FN: Record<string, string> = {
  sin: 'Math.sin', cos: 'Math.cos', tan: 'Math.tan', asin: 'Math.asin', acos: 'Math.acos', atan: 'Math.atan', atan2: 'Math.atan2',
  sinh: 'Math.sinh', cosh: 'Math.cosh', tanh: 'Math.tanh', exp: 'Math.exp', ln: 'Math.log', log: 'Math.log10', log10: 'Math.log10', log2: 'Math.log2',
  sqrt: 'Math.sqrt', abs: 'Math.abs', floor: 'Math.floor', ceil: 'Math.ceil', round: 'Math.round', min: 'Math.min', max: 'Math.max', pow: 'Math.pow',
  sgn: '_sgn', sign: '_sgn', u: '_u', step: '_u', rect: '_rect', tri: '_tri', sinc: '_sinc', mod: '_mod',
}
const CONST: Record<string, string> = { pi: 'Math.PI', π: 'Math.PI', e: 'Math.E' }
const H = {
  _sgn: (x: number) => Math.sign(x),
  _u: (x: number) => (x >= 0 ? 1 : 0),
  _rect: (x: number) => (Math.abs(x) <= 0.5 ? 1 : 0),
  _tri: (x: number) => Math.max(0, 1 - Math.abs(x)),
  _sinc: (x: number) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)),
  _mod: (a: number, b: number) => ((a % b) + b) % b,
}

export function compile(expr: string): ((x: number) => number) | string {
  let src = expr.trim()
  if (!src) return '空表达式'
  src = src.replace(/^\s*[a-zA-Z]\s*\(\s*[a-z]\s*\)\s*=/, '') // allow "f(x) ="
  src = src.replace(/^\s*y\s*=/, '')
  const tokens = src.match(/\d*\.?\d+(?:e[+-]?\d+)?|[a-zA-Zπ_][a-zA-Z0-9_]*|\*\*|[-+*/^(),<>=!?:.]|\s+/gi)
  if (!tokens || tokens.join('') !== src) return '无法识别的字符'
  const out: string[] = []
  let prev = ''
  for (const tk of tokens) {
    if (/^\s+$/.test(tk)) continue
    const isNum = /^\d|^\.\d/.test(tk), isId = /^[a-zA-Zπ_]/.test(tk)
    const prevVal = prev && (/^\d|^\.\d/.test(prev) || prev === ')' || /^[a-zA-Zπ_]/.test(prev) && !FN[prev])
    if (prevVal && (isNum || isId || tk === '(')) out.push('*') // implicit multiplication
    if (isId) {
      if (tk === 'x' || tk === 't' || tk === 'w' || tk === 'ω') out.push('x')
      else if (FN[tk]) out.push(FN[tk])
      else if (CONST[tk]) out.push(CONST[tk])
      else return `未知名称「${tk}」`
    } else if (tk === '^') out.push('**')
    else out.push(tk)
    prev = tk
  }
  try {
    const f = new Function('_sgn', '_u', '_rect', '_tri', '_sinc', '_mod', `return (x) => (${out.join(' ')});`)(H._sgn, H._u, H._rect, H._tri, H._sinc, H._mod)
    const v = f(0.123)
    if (typeof v !== 'number' && typeof v !== 'boolean') return '结果不是数字'
    return (x: number) => Number(f(x))
  } catch {
    return '语法错误'
  }
}

export interface Curve { expr: string; color: string }
export interface PlotData { curves: Curve[]; xmin: number; xmax: number; ymin?: number | null; ymax?: number | null; xlabel?: string; ylabel?: string }
export const PLOT_COLORS = ['#2383E2', '#EB5757', '#0F7B6C', '#D9730D', '#9065B0', '#37352F']

function nice(span: number, n = 5) {
  const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p
}
const fmt = (v: number) => { const r = Math.round(v * 1e6) / 1e6; return Math.abs(r) >= 1e4 || (Math.abs(r) < 1e-3 && r !== 0) ? r.toExponential(1) : String(r) }

export function PlotSVG({ data, height = 220 }: { data: PlotData; height?: number }) {
  const W = 600, Hh = height * 600 / 360, PL = 44, PR = 12, PT = 12, PB = 30
  const { xmin, xmax } = data
  const N = 800
  const series = data.curves.map(c => {
    const f = compile(c.expr)
    if (typeof f === 'string') return { c, err: f, pts: [] as [number, number][] }
    const pts: [number, number][] = []
    for (let i = 0; i <= N; i++) { const x = xmin + (xmax - xmin) * i / N; const y = f(x); pts.push([x, isFinite(y) ? y : NaN]) }
    return { c, err: '', pts }
  })
  let ymin = data.ymin ?? Infinity, ymax = data.ymax ?? -Infinity
  if (data.ymin == null || data.ymax == null) {
    const ys = series.flatMap(s => s.pts.map(p => p[1])).filter(v => isFinite(v)).sort((a, b) => a - b)
    if (ys.length) {
      const lo = ys[Math.floor(ys.length * 0.01)], hi = ys[Math.ceil(ys.length * 0.99) - 1]
      const pad = (hi - lo) * 0.12 || 1
      if (data.ymin == null) ymin = Math.min(lo - pad, ys[0] >= 0 && lo - pad < 0 && lo >= 0 ? -pad * 0.4 : lo - pad)
      if (data.ymax == null) ymax = hi + pad
    } else { ymin = -1; ymax = 1 }
  }
  if (!(ymax > ymin)) { ymin -= 1; ymax += 1 }
  const sx = (x: number) => PL + (x - xmin) / (xmax - xmin) * (W - PL - PR)
  const sy = (y: number) => PT + (ymax - y) / (ymax - ymin) * (Hh - PT - PB)
  const dx = nice(xmax - xmin), dy = nice(ymax - ymin, 4)
  const xt: number[] = [], yt: number[] = []
  for (let v = Math.ceil(xmin / dx) * dx; v <= xmax + 1e-9; v += dx) xt.push(v)
  for (let v = Math.ceil(ymin / dy) * dy; v <= ymax + 1e-9; v += dy) yt.push(v)
  const x0 = xmin <= 0 && xmax >= 0 ? sx(0) : PL, y0 = ymin <= 0 && ymax >= 0 ? sy(0) : Hh - PB
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} width="100%" style={{ display: 'block', fontFamily: 'var(--ui)' }}>
      {xt.map(v => <line key={'gx' + v} x1={sx(v)} x2={sx(v)} y1={PT} y2={Hh - PB} stroke="#F1F1EF" />)}
      {yt.map(v => <line key={'gy' + v} x1={PL} x2={W - PR} y1={sy(v)} y2={sy(v)} stroke="#F1F1EF" />)}
      <line x1={PL} x2={W - PR} y1={y0} y2={y0} stroke="#C7C6C4" />
      <line x1={x0} x2={x0} y1={PT} y2={Hh - PB} stroke="#C7C6C4" />
      {xt.map(v => <text key={'tx' + v} x={sx(v)} y={Hh - PB + 18} fontSize={12} fill="#9B9A97" textAnchor="middle">{fmt(v)}</text>)}
      {yt.map(v => <text key={'ty' + v} x={PL - 8} y={sy(v) + 4} fontSize={12} fill="#9B9A97" textAnchor="end">{fmt(v)}</text>)}
      <defs><clipPath id="plotclip"><rect x={PL} y={PT} width={W - PL - PR} height={Hh - PT - PB} /></clipPath></defs>
      <g clipPath="url(#plotclip)">
        {series.map((s, i) => {
          let d = '', pen = false
          for (const [x, y] of s.pts) {
            if (!isFinite(y) || Math.abs(sy(y)) > 1e5) { pen = false; continue }
            d += (pen ? 'L' : 'M') + sx(x).toFixed(1) + ',' + sy(y).toFixed(1); pen = true
          }
          return <path key={i} d={d} fill="none" stroke={s.c.color} strokeWidth={2.2} strokeLinejoin="round" />
        })}
      </g>
      {data.xlabel && <text x={W - PR} y={y0 - 6} fontSize={13} fill="#787774" textAnchor="end" fontStyle="italic" fontFamily="var(--serif)">{data.xlabel}</text>}
      {data.ylabel && <text x={x0 + 6} y={PT + 12} fontSize={13} fill="#787774" fontStyle="italic" fontFamily="var(--serif)">{data.ylabel}</text>}
    </svg>
  )
}
