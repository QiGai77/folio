import type { PlotData } from './plot'
import { blankSignal, type SignalData } from './signal'

export type VizTool = 'excalidraw' | 'mindmap' | 'plot' | 'flow' | 'signal'
export interface VizMeta { id: VizTool; name: string; desc: string; slash: string[] }
export const VIZ: VizMeta[] = [
  { id: 'excalidraw', name: 'Excalidraw 手绘白板', desc: '手绘风草图、框图，随手推导', slash: ['白板', '手绘', 'excalidraw', 'draw', 'hb'] },
  { id: 'mindmap', name: '思维导图', desc: '把一章知识点展开成树', slash: ['思维导图', '导图', 'mindmap', 'swdt'] },
  { id: 'plot', name: '函数绘图', desc: '输入表达式，画出波形与频谱', slash: ['函数', '绘图', '波形', 'plot', 'hs'] },
  { id: 'flow', name: '流程图', desc: '算法步骤、判断分支（Mermaid）', slash: ['流程图', 'mermaid', 'flow', 'lct'] },
  { id: 'signal', name: '信号框图', desc: '系统级联、反馈与传递函数', slash: ['框图', '信号', '系统', 'block', 'kt'] },
]
export const vizMeta = (t: VizTool) => VIZ.find(v => v.id === t)!

export function blankData(t: VizTool): unknown {
  switch (t) {
    case 'excalidraw': return { elements: [], files: {}, svg: '' }
    case 'mindmap': return { src: '' }
    case 'plot': return { curves: [{ expr: '', color: '#2383E2' }], xmin: -5, xmax: 5, ymin: null, ymax: null, xlabel: 't', ylabel: '' } satisfies PlotData
    case 'flow': return { code: 'flowchart TD\n  A[开始] --> B[结束]' }
    case 'signal': return blankSignal() satisfies SignalData
  }
}
