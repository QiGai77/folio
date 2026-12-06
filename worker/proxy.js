// Folio AI proxy (Cloudflare Worker). Optional: only needed for model providers that block browser CORS.
// Deploy: npx wrangler deploy worker/proxy.js --name folio-proxy
// Then paste the worker URL into Folio → 我的 → 模型与 API → 跨域转发.
// Usage: POST https://<worker>/?url=<encoded upstream chat/completions URL>
// The Authorization header from the app is forwarded as-is; the worker stores no keys and logs nothing.
const ALLOW = [/^https:\/\/api\.deepseek\.com\//, /^https:\/\/api\.openai\.com\//, /^https:\/\/openrouter\.ai\//, /^https:\/\/dashscope\.aliyuncs\.com\//, /^https:\/\/api\.moonshot\.cn\//, /^https:\/\/api\.siliconflow\.cn\//, /^https:\/\/[a-z0-9.-]+\/(v\d+\/)?chat\/completions$/, /^https:\/\/[a-z0-9.-]+\/(v\d+\/)?models$/]
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400' }
export default {
  async fetch(req) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
    const target = new URL(req.url).searchParams.get('url') || ''
    if (!target) return new Response('Folio proxy', { headers: cors })
    if (!ALLOW.some(r => r.test(target))) return new Response(JSON.stringify({ error: { message: '目标地址不在允许列表' } }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } })
    const up = await fetch(target, req.method === 'GET' ? { headers: { Authorization: req.headers.get('Authorization') || '' } } : { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: req.headers.get('Authorization') || '' }, body: req.body })
    const h = new Headers(up.headers); for (const [k, v] of Object.entries(cors)) h.set(k, v)
    return new Response(up.body, { status: up.status, headers: h })
  },
}
