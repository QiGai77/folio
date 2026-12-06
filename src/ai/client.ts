import type { ModelCfg } from '../db'

import type { ToolDef } from './tools'
export interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }
export interface ChatMsg { role: 'system' | 'user' | 'assistant' | 'tool'; content: string; tool_calls?: ToolCall[]; tool_call_id?: string; reasoning_content?: string }
export interface StreamEvt { content?: string; reasoning?: string; tool?: string }
export interface StreamOut { content: string; reasoning: string; toolCalls: ToolCall[]; finish: string }

function endpoint(m: ModelCfg, proxy: string) {
  const base = m.baseUrl.replace(/\/+$/, '')
  const url = /\/chat\/completions$/.test(base) ? base : base + (/\/v\d+$/.test(base) ? '' : '') + '/chat/completions'
  if (!proxy) return url
  return proxy.replace(/\/+$/, '') + '/?url=' + encodeURIComponent(url)
}

/** OpenAI-compatible streaming chat. Works with DeepSeek, OpenAI, Moonshot, Qwen, SiliconFlow, OpenRouter, Ollama … */
export async function streamChat(m: ModelCfg, messages: ChatMsg[], proxy: string, onEvt: (e: StreamEvt) => void, signal: AbortSignal, tools?: ToolDef[]): Promise<StreamOut> {
  if (!m.apiKey && !/localhost|127\.0\.0\.1/.test(m.baseUrl)) throw new Error('还没有填写这个模型的 API Key。到「我的 → 模型与 API」里填写。')
  const body: Record<string, unknown> = { model: m.model, messages, stream: true }
  if (m.provider === 'deepseek') body.thinking = { type: m.thinking ? 'enabled' : 'disabled' }
  if (tools?.length) { body.tools = tools; body.tool_choice = 'auto' }
  let res: Response
  try {
    res = await fetch(endpoint(m, proxy), {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', ...(m.apiKey ? { Authorization: `Bearer ${m.apiKey}` } : {}) },
      body: JSON.stringify(body),
    })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new Error('连不上模型服务。如果是浏览器跨域限制，可以在「模型与 API」里填一个转发地址（仓库 worker/ 目录里有现成的 Cloudflare Worker）。')
  }
  if (!res.ok) {
    let msg = `${res.status}`
    try { const j = await res.json(); msg += ' · ' + (j.error?.message || j.message || JSON.stringify(j)) } catch { /* */ }
    if (res.status === 401) msg = 'API Key 无效（401）。请检查「模型与 API」里的 Key。'
    if (res.status === 402) msg = '账户余额不足（402）。'
    if (res.status === 429) msg = '请求太频繁或额度已用完（429），稍后再试。'
    throw Object.assign(new Error(msg), { status: res.status })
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
  { name: 'OpenRouter', provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', model: '', thinking: false },
  { name: '通义千问（百炼）', provider: 'qwen', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: '', thinking: false },
  { name: 'Kimi（Moonshot）', provider: 'moonshot', baseUrl: 'https://api.moonshot.cn/v1', model: '', thinking: false },
  { name: '硅基流动', provider: 'siliconflow', baseUrl: 'https://api.siliconflow.cn/v1', model: '', thinking: false },
  { name: 'Ollama（本机）', provider: 'ollama', baseUrl: 'http://localhost:11434/v1', model: '', thinking: false },
  { name: '自定义（OpenAI 兼容）', provider: 'custom', baseUrl: '', model: '', thinking: false },
]
