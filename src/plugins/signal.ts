// Structured signal/system block diagram → Mermaid flowchart
export interface SignalData {
  input: string; output: string
  blocks: string[]                 // forward path, in series
  feedback: { on: boolean; block: string; sign: '-' | '+' }
  direction: 'LR' | 'TB'
}
export const blankSignal = (): SignalData => ({ input: 'x(t)', output: 'y(t)', blocks: ['h(t)'], feedback: { on: false, block: 'G(s)', sign: '-' }, direction: 'LR' })

const q = (s: string) => '"' + s.replace(/"/g, "'") + '"'
export function signalToMermaid(d: SignalData) {
  const L: string[] = [`flowchart ${d.direction}`]
  L.push(`  IN[${q(d.input || ' ')}]:::io`)
  L.push(`  OUT[${q(d.output || ' ')}]:::io`)
  const ids = d.blocks.map((b, i) => { L.push(`  B${i}[${q(b || ' ')}]:::blk`); return `B${i}` })
  let first = ids[0] ?? 'OUT'
  if (d.feedback.on) {
    L.push(`  S((Σ)):::sum`)
    L.push(`  IN -->|+| S`)
    first = 'S'
    L.push(`  F[${q(d.feedback.block || ' ')}]:::blk`)
  } else L.push(`  IN --> ${ids[0] ?? 'OUT'}`)
  const chain = d.feedback.on ? ['S', ...ids] : ids
  for (let i = 0; i < chain.length - 1; i++) L.push(`  ${chain[i]} --> ${chain[i + 1]}`)
  const last = chain[chain.length - 1] ?? first
  if (last !== 'OUT') L.push(`  ${last} --> OUT`)
  if (d.feedback.on) {
    L.push(`  ${last} --> F`)
    L.push(`  F -->|${d.feedback.sign === '-' ? '−' : '+'}| S`)
  }
  L.push('  classDef io fill:none,stroke:none,font-style:italic')
  L.push('  classDef blk fill:#E7F3F8,stroke:#2383E2,stroke-width:1.4px,color:#183347')
  L.push('  classDef sum fill:#fff,stroke:#37352F,stroke-width:1.4px')
  return L.join('\n')
}
