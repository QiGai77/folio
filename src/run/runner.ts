/* Code execution / rendering for code blocks.
 * - python: Pyodide in a Web Worker (numpy / scipy / matplotlib etc. load on demand)
 * - javascript: a sandboxed iframe, console captured
 * - sql: sql.js (SQLite in WebAssembly)
 * - html / svg / mermaid / latex: rendered previews (see Preview in RunOutput.tsx)
 */
export type OutPart =
  | { t: 'out'; text: string }
  | { t: 'err'; text: string }
  | { t: 'img'; src: string }
  | { t: 'table'; cols: string[]; rows: unknown[][] }
  | { t: 'ret'; text: string }
  | { t: 'status'; text: string }

export type RunKind = 'python' | 'javascript' | 'sql'
export type RenderKind = 'html' | 'svg' | 'mermaid' | 'latex'

const RUN: Record<string, RunKind> = { python: 'python', py: 'python', javascript: 'javascript', js: 'javascript', sql: 'sql', sqlite: 'sql' }
const RENDER: Record<string, RenderKind> = { html: 'html', xml: 'html', svg: 'svg', mermaid: 'mermaid', latex: 'latex', tex: 'latex' }
export const runKind = (lang: string): RunKind | null => RUN[lang] || null
export const renderKind = (lang: string, code = ''): RenderKind | null => {
  const k = RENDER[lang]
  if (k === 'html' && lang === 'xml' && /^\s*<svg[\s>]/i.test(code)) return 'svg'
  return k || null
}

export interface RunHandle { done: Promise<void>; stop: () => void }

/* ---------------------------------- Python ---------------------------------- */
const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.28.3/full/'
const WORKER_SRC = `
importScripts(${JSON.stringify(PYODIDE)} + 'pyodide.js');
let py = null;
const PRE = "import sys\\n";
const MPL_PRE = "import matplotlib\\nmatplotlib.use('AGG')\\nimport matplotlib.pyplot as _plt\\n_plt.rcParams['figure.dpi']=110\\n_plt.show=lambda *a,**k: None\\n";
const MPL_POST = "import io as _io, base64 as _b64\\n_imgs=[]\\nfor _n in _plt.get_fignums():\\n    _b=_io.BytesIO(); _plt.figure(_n).savefig(_b, format='png', bbox_inches='tight'); _imgs.append(_b64.b64encode(_b.getvalue()).decode())\\n_plt.close('all')\\n_imgs";
onmessage = async (e) => {
  const { id, code, stdin } = e.data;
  const post = (t, text) => postMessage({ id, t, text });
  try {
    if (!py) { post('status', '正在加载 Python（第一次约需十几秒）…'); py = await loadPyodide({ indexURL: ${JSON.stringify(PYODIDE)} }); }
    const lines = String(stdin || '').split('\\n');
    py.setStdin({ stdin: () => lines.length ? lines.shift() : undefined });
    py.setStdout({ batched: (s) => post('out', s + '\\n') });
    py.setStderr({ batched: (s) => post('err', s + '\\n') });
    await py.loadPackagesFromImports(code, { messageCallback: (m) => { if (/^Loading/.test(m)) post('status', '安装 ' + m.replace(/^Loading /, '')); }, errorCallback: () => {} });
    const mpl = /matplotlib|pyplot/.test(code);
    if (mpl) await py.runPythonAsync(MPL_PRE);
    post('status', '');
    const r = await py.runPythonAsync(PRE + code);
    if (r !== undefined && r !== null) { let s = ''; try { s = r.toString(); } catch (_) {} if (r.destroy) r.destroy(); if (s && s !== 'None') post('ret', s); }
    if (mpl) { const imgs = await py.runPythonAsync(MPL_POST); for (const b of imgs.toJs()) postMessage({ id, t: 'img', text: 'data:image/png;base64,' + b }); imgs.destroy(); }
  } catch (err) {
    let msg = String(err && err.message || err);
    const i = msg.indexOf('File "<exec>"'); if (i > 0) msg = 'Traceback (most recent call last):\\n  ' + msg.slice(i);
    post('err', msg.trim() + '\\n');
  }
  postMessage({ id, t: 'done' });
};`
let worker: Worker | null = null
let wid = 0
function getWorker() {
  if (!worker) worker = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })))
  return worker
}
function runPython(code: string, stdin: string, on: (p: OutPart) => void): RunHandle {
  const w = getWorker(); const id = ++wid
  let stop = () => {}
  const done = new Promise<void>(res => {
    const h = (e: MessageEvent) => {
      const d = e.data; if (d.id !== id) return
      if (d.t === 'done') { w.removeEventListener('message', h); res(); return }
      if (d.t === 'img') on({ t: 'img', src: d.text })
      else on({ t: d.t, text: d.text })
    }
    w.addEventListener('message', h)
    w.postMessage({ id, code, stdin })
    stop = () => { w.removeEventListener('message', h); w.terminate(); worker = null; on({ t: 'err', text: '已停止（Python 会在下次运行时重新加载）\n' }); res() }
  })
  return { done, stop: () => stop() }
}

/* -------------------------------- JavaScript -------------------------------- */
function runJS(code: string, on: (p: OutPart) => void): RunHandle {
  const f = document.createElement('iframe')
  f.setAttribute('sandbox', 'allow-scripts')
  f.style.display = 'none'
  const key = 'r' + Math.random().toString(36).slice(2)
  const src = `<script>
const K=${JSON.stringify(key)};const P=(t,text)=>parent.postMessage({k:K,t,text},'*');
const fmt=v=>{if(typeof v==='string')return v;try{if(v instanceof Error)return v.stack||String(v);return JSON.stringify(v,(k,x)=>typeof x==='bigint'?x+'n':x,2)??String(v)}catch(e){return String(v)}};
['log','info','debug','table'].forEach(m=>console[m]=(...a)=>P('out',a.map(fmt).join(' ')+'\\n'));
['warn','error'].forEach(m=>console[m]=(...a)=>P('err',a.map(fmt).join(' ')+'\\n'));
window.onerror=(m,s,l,c,e)=>{P('err',(e&&e.stack)||m);P('done')};
window.onunhandledrejection=e=>{P('err',String(e.reason&&e.reason.stack||e.reason));P('done')};
(async()=>{try{const r=await (async()=>{${'\n'}${code.replace(/<\/script/gi, '<\\/script')}${'\n'}})();if(r!==undefined)P('ret',fmt(r))}catch(e){P('err',(e&&e.stack)||String(e))}P('done')})();
<\/script>`
  let fin = () => {}
  const done = new Promise<void>(res => {
    const t = window.setTimeout(() => { on({ t: 'err', text: '运行超过 10 秒，已停止。\n' }); fin() }, 10000)
    const h = (e: MessageEvent) => {
      if (e.data?.k !== key) return
      if (e.data.t === 'done') fin(); else on({ t: e.data.t, text: e.data.text })
    }
    fin = () => { clearTimeout(t); window.removeEventListener('message', h); f.remove(); res() }
    window.addEventListener('message', h)
    f.srcdoc = src
    document.body.appendChild(f)
  })
  return { done, stop: () => { on({ t: 'err', text: '已停止\n' }); fin() } }
}

/* ----------------------------------- SQL ----------------------------------- */
const SQLJS = 'https://cdn.jsdelivr.net/npm/sql.js@1.13.0/dist/'
let sqlP: Promise<any> | null = null
function loadSql() {
  if (!sqlP) sqlP = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = SQLJS + 'sql-wasm.js'
    s.onload = () => (window as any).initSqlJs({ locateFile: (f: string) => SQLJS + f }).then(res, rej)
    s.onerror = () => { sqlP = null; rej(new Error('SQL 引擎加载失败，检查网络')) }
    document.head.appendChild(s)
  })
  return sqlP
}
function runSQL(code: string, on: (p: OutPart) => void): RunHandle {
  const done = (async () => {
    try {
      on({ t: 'status', text: '正在加载 SQLite…' })
      const SQL = await loadSql()
      on({ t: 'status', text: '' })
      const d = new SQL.Database()
      try {
        const res = d.exec(code) as { columns: string[]; values: unknown[][] }[]
        if (!res.length) on({ t: 'out', text: `执行完成，影响 ${d.getRowsModified()} 行。\n` })
        for (const r of res) on({ t: 'table', cols: r.columns, rows: r.values })
      } finally { d.close() }
    } catch (e) { on({ t: 'err', text: (e as Error).message + '\n' }) }
  })()
  return { done, stop: () => {} }
}

export function run(lang: string, code: string, stdin: string, on: (p: OutPart) => void): RunHandle {
  const k = runKind(lang)
  if (k === 'python') return runPython(code, stdin, on)
  if (k === 'javascript') return runJS(code, on)
  if (k === 'sql') return runSQL(code, on)
  on({ t: 'err', text: '这种语言还不能运行。' })
  return { done: Promise.resolve(), stop: () => {} }
}

/* ------------------------------ HTML documents ------------------------------ */
/** Wrap a (possibly partial) HTML snippet into a full document that reports its height to the parent. */
export function htmlDoc(code: string, key: string, opts: { fill?: boolean } = {}) {
  const full = /<html[\s>]|<!doctype/i.test(code)
  const reporter = `<script>(function(){var K=${JSON.stringify(key)};function h(){parent.postMessage({fh:K,h:Math.ceil(document.documentElement.scrollHeight)},'*')}
addEventListener('load',h);new ResizeObserver(h).observe(document.documentElement);setTimeout(h,50);
addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(a&&!a.getAttribute('href').startsWith('#')){e.preventDefault();parent.postMessage({fopen:K,href:a.href},'*')}},true)})()<\/script>`
  const base = `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0}body{font-family:'Google Sans','PingFang SC','Noto Sans SC',system-ui,sans-serif;color:#37352F;${opts.fill ? '' : 'padding:12px;'}}</style>`
  if (full) return code.replace(/<head([^>]*)>/i, `<head$1>${base}`).replace(/<\/body>/i, reporter + '</body>') + (/<\/body>/i.test(code) ? '' : reporter)
  return `<!doctype html><html><head>${base}</head><body>${code}${reporter}</body></html>`
}
export const IFRAME_SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads'
