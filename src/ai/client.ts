import type { ModelCfg } from '../db'
import { Capacitor, CapacitorHttp } from '@capacitor/core'

import type { ToolDef } from './tools'
export interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }
export interface ChatMsg { role: 'system' | 'user' | 'assistant' | 'tool'; content: string; tool_calls?: ToolCall[]; tool_call_id?: string; reasoning_content?: string }
export interface StreamEvt { content?: string; reasoning?: string; tool?: string }
export interface StreamOut { content: string; reasoning: string; toolCalls: ToolCall[]; finish: string }

const chatUrl = (m: ModelCfg) => { const base = m.baseUrl.trim().replace(/\/+$/, ''); return /\/chat\/completions$/.test(base) ? base : base + '/chat/completions' }
const withProxy = (url: string, proxy: string) => proxy ? proxy.replace(/\/+$/, '') + '/?url=' + encodeURIComponent(url) : url
function endpoint(m: ModelCfg, proxy: string) { return withProxy(chatUrl(m), proxy) }

/* Providers that send no CORS headers (e.g. amr-link.open-design.ai) can't be reached from a web page.
 * In the Android app we fall back to native HTTP, which ignores CORS. Remembered per host. */
const NATIVE = Capacitor.isNativePlatform()
const noCors = new Set<string>(JSON.parse(localStorage.getItem('folio.nocors') || '[]'))
const hostOf = (u: string) => { try { return new URL(u).host } catch { return u } }
const markNoCors = (u: string) => { noCors.add(hostOf(u)); localStorage.setItem('folio.nocors', JSON.stringify([...noCors])) }
const CORS_HINT = '这个模型服务不允许网页直接访问（没有开放跨域）。两种办法：用安卓 App（不受跨域限制），或在「我的 → 模型与 API → 跨域转发」填一个转发地址（仓库 worker/proxy.js 是现成的 Cloudflare Worker）。'

function httpError(status: number, j: any) {
  let msg = `${status}`
  if (j) msg += ' · ' + (j.error?.message || j.message || (typeof j === 'string' ? j.slice(0, 200) : JSON.stringify(j)))
  if (status === 401) msg = 'API Key 无效（401）。请检查「模型与 API」里的 Key。'
  if (status === 402) msg = '账户余额不足（402）。'
  if (status === 429) msg = '请求太频繁或额度已用完（429），稍后再试。'
  if (status === 404) msg += '。检查 Base URL 和模型 ID 是否正确。'
  return Object.assign(new Error(msg), { status })
}

/** Non-streaming request through native HTTP; replays the answer as a fast stream so the UI looks the same. */
async function nativeChat(url: string, headers: Record<string, string>, body: Record<string, unknown>, onEvt: (e: StreamEvt) => void, signal: AbortSignal): Promise<StreamOut> {
  const r = await CapacitorHttp.request({ url, method: 'POST', headers, data: { ...body, stream: false }, responseType: 'json', connectTimeout: 30000, readTimeout: 300000 })
  if (signal.aborted) throw new DOMException('aborted', 'AbortError')
  let j: any = r.data
  if (typeof j === 'string') { try { j = JSON.parse(j) } catch { /* */ } }
  if (r.status < 200 || r.status >= 300) throw httpError(r.status, j)
  if (j?.error) throw new Error(j.error.message || JSON.stringify(j.error))
  const msg = j?.choices?.[0]?.message || {}
  const out: StreamOut = { content: msg.content || '', reasoning: msg.reasoning_content || msg.reasoning || '', finish: j?.choices?.[0]?.finish_reason || 'stop',
    toolCalls: (msg.tool_calls || []).map((c: any, i: number) => ({ id: c.id || `call_${i}_${Date.now()}`, type: 'function', function: { name: c.function?.name || '', arguments: typeof c.function?.arguments === 'string' ? c.function.arguments : JSON.stringify(c.function?.arguments || {}) } })) }
  if (out.reasoning) onEvt({ reasoning: out.reasoning })
  for (const c of out.toolCalls) onEvt({ tool: c.function.name })
  const step = Math.max(6, Math.ceil(out.content.length / 60))
  for (let i = 0; i < out.content.length; i += step) {
    if (signal.aborted) throw new DOMException('aborted', 'AbortError')
    onEvt({ content: out.content.slice(i, i + step) })
    await new Promise(res => setTimeout(res, 16))
  }
  return out
}

/** GET /models — fills the model picker. */
export async function listModels(m: ModelCfg, proxy: string): Promise<string[]> {
  const url = m.baseUrl.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '') + '/models'
  const headers: Record<string, string> = m.apiKey ? { Authorization: `Bearer ${m.apiKey.trim()}` } : {}
  let j: any
  if (NATIVE && !proxy) {
    const r = await CapacitorHttp.request({ url, method: 'GET', headers, responseType: 'json' })
    j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data
    if (r.status >= 300) throw httpError(r.status, j)
  } else {
    let res: Response
    try { res = await fetch(proxy ? withProxy(url, proxy) : url, { headers }) } catch { throw new Error(CORS_HINT) }
    try { j = await res.json() } catch { j = null }
    if (!res.ok) throw httpError(res.status, j)
  }
  const arr = Array.isArray(j) ? j : j?.data || j?.models || []
  return arr.map((x: any) => typeof x === 'string' ? x : x.id || x.name).filter(Boolean).sort()
}

/** OpenAI-compatible streaming chat. Works with DeepSeek, OpenAI, Moonshot, Qwen, SiliconFlow, OpenRouter, Ollama … */
export async function streamChat(m: ModelCfg, messages: ChatMsg[], proxy: string, onEvt: (e: StreamEvt) => void, signal: AbortSignal, tools?: ToolDef[]): Promise<StreamOut> {
  if (!m.apiKey && !/localhost|127\.0\.0\.1/.test(m.baseUrl)) throw new Error('还没有填写这个模型的 API Key。到「我的 → 模型与 API」里填写。')
  const body: Record<string, unknown> = { model: m.model, messages, stream: true }
  if (m.provider === 'deepseek') body.thinking = { type: m.thinking ? 'enabled' : 'disabled' }
  if (tools?.length) { body.tools = tools; body.tool_choice = 'auto' }
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(m.apiKey ? { Authorization: `Bearer ${m.apiKey.trim()}` } : {}) }
  const url = chatUrl(m)
  if (NATIVE && !proxy && noCors.has(hostOf(url))) return nativeChat(url, headers, body, onEvt, signal)
  let res: Response
  try {
    res = await fetch(endpoint(m, proxy), { method: 'POST', signal, headers, body: JSON.stringify(body) })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    if (NATIVE && !proxy) { markNoCors(url); return nativeChat(url, headers, body, onEvt, signal) }
    throw new Error(/localhost|127\.0\.0\.1/.test(url) ? '连不上本机的模型服务，确认它已经启动。' : CORS_HINT)
  }
  if (!res.ok) {
    let j: any = null
    try { j = await res.json() } catch { /* */ }
    throw httpError(res.status, j)
  }
  const out: StreamOut = { content: '', reasoning: '', toolCalls: [], finish: '' }
  const calls: { id: string; name: string; args: string }[] = []
  const reader = res.body!.getReader(); const dec = new TextDecoder()
  let buf = ''
  const handle = (data: string) => {
    let j: any
    try { j = JSON.parse(data) } catch { return }
    if (j.error) throw new Error(j.error.message || JSON.stringify(j.error))
    const ch = j.choices?.[0]; if (!ch) return
    const d = ch.delta || ch.message || {}
    const ev: StreamEvt = {}
    if (d.content) { ev.content = d.content; out.content += d.content }
    const r = d.reasoning_content ?? d.reasoning
    if (r) { ev.reasoning = r; out.reasoning += r }
    for (const tc of d.tool_calls || []) {
      const i = tc.index ?? calls.length
      calls[i] ||= { id: '', name: '', args: '' }
      if (tc.id) calls[i].id = tc.id
      if (tc.function?.name) { calls[i].name += tc.function.name; ev.tool = calls[i].name }
      if (tc.function?.arguments) calls[i].args += tc.function.arguments
    }
    if (ch.finish_reason) out.finish = ch.finish_reason
    if (ev.content || ev.reasoning || ev.tool) onEvt(ev)
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    const lines = buf.split('\n'); buf = lines.pop() || ''
    let stop = false
    for (const raw of lines) {
      const line = raw.trim()
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') { stop = true; break }
      handle(data)
    }
    if (stop) break
  }
  if (buf.trim().startsWith('data:') && buf.trim().slice(5).trim() !== '[DONE]') handle(buf.trim().slice(5).trim())
  out.toolCalls = calls.filter(c => c && c.name).map((c, i) => ({ id: c.id || `call_${i}_${Date.now()}`, type: 'function', function: { name: c.name, arguments: c.args || '{}' } }))
  return out
}

export async function testModel(m: ModelCfg, proxy: string) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 30000)
  let out = ''
  try {
    await streamChat({ ...m, thinking: false }, [{ role: 'user', content: '只回复「好」一个字。' }], proxy, e => { out += e.content || '' }, ctl.signal)
    return out.trim() || '（连接成功）'
  } finally { clearTimeout(t) }
}

export const PRESETS: Omit<ModelCfg, 'id' | 'apiKey' | 'order'>[] = [
  { name: 'DeepSeek V4.1 Flash', provider: 'deepseek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', thinking: true },
  { name: 'OpenAI', provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: '', thinking: false },
  { name: 'Open Design（AMR Link）', provider: 'opendesign', baseUrl: 'https://amr-link.open-design.ai/v1', model: '', thinking: false },
  { name: 'OpenRouter', provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', model: '', thinking: false },
  { name: '通义千问（百炼）', provider: 'qwen', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: '', thinking: false },
  { name: 'Kimi（Moonshot）', provider: 'moonshot', baseUrl: 'https://api.moonshot.cn/v1', model: '', thinking: false },
  { name: '硅基流动', provider: 'siliconflow', baseUrl: 'https://api.siliconflow.cn/v1', model: '', thinking: false },
  { name: 'Ollama（本机）', provider: 'ollama', baseUrl: 'http://localhost:11434/v1', model: '', thinking: false },
  { name: '自定义（OpenAI 兼容）', provider: 'custom', baseUrl: '', model: '', thinking: false },
]
