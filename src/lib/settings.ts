import { useLiveQuery } from 'dexie-react-hooks'
import { db, setKV } from '../db'

export interface Settings {
  name: string; major: string; workspace: string
  bodyFont: 'serif' | 'sans'; bodySize: number
  vizPlugin: boolean
  defaultModel: string
  proxyUrl: string
  aiWrite: boolean; aiConfirm: boolean
  voiceSpeak: boolean; voiceRate: number
}
export const DEFAULTS: Settings = {
  name: '', major: '', workspace: '我的工作空间', bodyFont: 'serif', bodySize: 16, vizPlugin: true, defaultModel: 'deepseek-flash', proxyUrl: '', aiWrite: true, aiConfirm: false, voiceSpeak: true, voiceRate: 1,
}
export function useSettings(): Settings {
  const rows = useLiveQuery(() => db.kv.where('key').startsWith('s.').toArray(), [])
  const s: Settings = { ...DEFAULTS }
  for (const r of rows || []) (s as any)[r.key.slice(2)] = r.value
  return s
}
export const setSetting = <K extends keyof Settings>(k: K, v: Settings[K]) => setKV('s.' + k, v)
export async function readSettings(): Promise<Settings> {
  const rows = await db.kv.where('key').startsWith('s.').toArray()
  const s: Settings = { ...DEFAULTS }
  for (const r of rows) (s as any)[r.key.slice(2)] = r.value
  return s
}
export function applyAppearance(s: Settings) {
  document.documentElement.dataset.body = s.bodyFont
  document.documentElement.style.setProperty('--body-size', s.bodySize + 'px')
}
