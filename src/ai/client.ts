import type { ModelCfg } from '../db'

export interface ChatMsg { role: 'system' | 'user' | 'assistant'; content: string }
export interface StreamEvt { content?: string; reasoning?: string }

function endpoint(m: ModelCfg, proxy: string) {
  const base = m.baseUrl.replace(/\/+$/, '')
  const url = /\/chat\/completions$/.test(base) ? base : base + (/\/v\d+$/.test(base) ? '' : '') + '/chat/completions'
  if (!proxy) return url
  return proxy.replace(/\/+$/, '') + '/?url=' + encodeURIComponent(url)
}

/** OpenAI-compatible streaming chat. Works with DeepSeek, OpenAI, Moonshot, Qwen, SiliconFlow, OpenRouter, Ollama … */
export async function streamChat(m: ModelCfg, messages: ChatMsg[], proxy: string, onEvt: (e: StreamEvt) => void, signal: AbortSignal) {
  if (!m.apiKey && !/localhost|127\.0\.0\.1/.test(m.baseUrl)) throw new Error('还没有填写这个模型的 API Key。到「我的 → 模型与 API」里填写。')
  const body: Record<string, unknown> = { model: m.model, messages, stream: true }
  if (m.provider === 'deepseek') body.thinking = { type: m.thinking ? 'enabled' : 'disabled' }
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
    throw new Error(msg)
  }
  const reader = res.body!.getReader(); const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    const lines = buf.split('\n'); buf = lines.pop() || ''
    for (const raw of lines) {
      const line = raw.trim()
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') return
      try {
        const j = JSON.parse(data)
        const d = j.choices?.[0]?.delta || {}
        const ev: StreamEvt = {}
        if (d.content) ev.content = d.content
        if (d.reasoning_content) ev.reasoning = d.reasoning_content
        else if (d.reasoning) ev.reasoning = d.reasoning
        if (ev.content || ev.reasoning) onEvt(ev)
      } catch { /* partial line */ }
    }
  }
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
