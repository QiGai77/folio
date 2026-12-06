import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getKV, setKV } from '../db'

/** A look = CSS custom properties + free CSS. Used for the app theme (global) and per-page styles. */
export interface Look { name?: string; vars?: Record<string, string>; css?: string; at?: number }

export const THEME_VARS: [string, string][] = [
  ['--bg', '页面背景'], ['--bg2', '次级背景（代码块、引用、卡片）'], ['--hov', '悬停/按下背景'], ['--div', '分隔线'],
  ['--tx', '主文字'], ['--tx2', '次要文字'], ['--tx3', '更淡的文字'], ['--blue', '强调色（链接、选中、按钮）'], ['--red', '危险/错误色'],
  ['--serif', '正文衬线字体栈'], ['--ui', '界面字体栈'], ['--body', '正文实际使用的字体，可设为 var(--ui)'], ['--body-size', '正文字号，如 17px'], ['--l', '左右页边距，如 24px'],
]

const cleanVal = (v: unknown) => String(v ?? '').replace(/[;{}<>]/g, '').slice(0, 300).trim()
export function cleanVars(v: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (v && typeof v === 'object') for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    const key = k.startsWith('--') ? k : '--' + k
    if (/^--[a-zA-Z0-9-]{1,40}$/.test(key) && cleanVal(val)) out[key] = cleanVal(val)
  }
  return out
}
export const cleanCss = (c: unknown) => String(c ?? '').replace(/<\/?style/gi, '').replace(/@import[^;]*;?/gi, '').slice(0, 40000)

const varsBlock = (v?: Record<string, string>) => Object.entries(v || {}).map(([k, x]) => `${k}: ${x};`).join(' ')

export function themeCss(t: Look | null | undefined) {
  if (!t) return ''
  return `${t.vars && Object.keys(t.vars).length ? `:root { ${varsBlock(t.vars)} }\n` : ''}${t.css || ''}`
}
/** Page style is nested under the page's own class, so plain selectors only hit this page. */
export const pageScope = (id: string) => 'pg-' + id.replace(/[^a-zA-Z0-9_-]/g, '')
export function pageCss(id: string, l: Look | null | undefined) {
  if (!l || (!l.css && !l.vars)) return ''
  return `.${pageScope(id)} { ${varsBlock(l.vars)}\n${l.css || ''}\n}`
}

export const getTheme = () => getKV<Look | null>('theme', null)
export const setTheme = (t: Look | null) => setKV('theme', t)

export function useThemeStyle() {
  const t = useLiveQuery(() => getTheme(), [])
  useEffect(() => {
    let el = document.getElementById('folio-theme') as HTMLStyleElement | null
    if (!el) { el = document.createElement('style'); el.id = 'folio-theme'; document.head.appendChild(el) }
    el.textContent = themeCss(t)
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg || '#FFFFFF')
  }, [t])
  return t
}

export function htmlText(html: string) {
  return html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 20000)
}
void db
