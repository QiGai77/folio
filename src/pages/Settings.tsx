import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useParams } from 'react-router-dom'
import { CaretLeft, Plus, Check, Trash, ArrowCounterClockwise, Eye, EyeSlash, CaretRight } from '@phosphor-icons/react'
import { db, uid, restorePage, destroyPage, DEFAULT_MODEL, ensureDefaults, type ModelCfg } from '../db'
import { useSettings, setSetting } from '../lib/settings'
import { PRESETS, testModel, listModels } from '../ai/client'
import { Sheet, Toggle, useDialog, useToast, ago } from '../components/ui'
import { ModelLogo } from './AI'
import { PageIcon } from './Home'
import { getTheme, setTheme, type Look } from '../lib/theme'
import { getKV, setKV } from '../db'

function Top({ title }: { title: string }) {
  const nav = useNavigate()
  return (
    <header className="set-top">
      <button className="glass glass-btn" onClick={() => nav(-1)} aria-label="返回"><CaretLeft size={22} weight="bold" /></button>
      <span className="grow" style={{ textAlign: 'center', fontWeight: 500, fontSize: 16 }}>{title}</span>
      <span style={{ width: 44 }} />
    </header>
  )
}

/* ------------------------------ appearance ------------------------------ */
function ThemeBox() {
  const th = useLiveQuery(() => getTheme(), [])
  const prev = useLiveQuery(() => getKV<Look | null | undefined>('theme.prev', undefined), [th])
  const toast = useToast(); const nav = useNavigate()
  const [css, setCss] = useState<string | null>(null)
  const colors = Object.entries(th?.vars || {}).filter(([, v]) => /^#|^rgb|^hsl/i.test(v)).slice(0, 8)
  return (
    <>
      <p className="sec-label pad" style={{ margin: '24px 0 10px' }}>主题</p>
      <div className="pad">
        <div className="theme-card">
          <div className="theme-sw">{(colors.length ? colors.map(([, v]) => v) : ['#FFFFFF', '#37352F', '#787774', '#2383E2']).map((c, i) => <span key={i} style={{ background: c }} />)}</div>
          <div className="grow"><div style={{ fontSize: 15, fontWeight: 500 }}>{th ? th.name || '自定义主题' : '默认 · Notion 浅色'}</div>
            <div className="faint" style={{ fontSize: 12.5, lineHeight: 1.5, marginTop: 2 }}>{th ? `${Object.keys(th.vars || {}).length} 个变量 · ${(th.css || '').length} 字符 CSS` : '在 AI 里说「换成薄荷绿」「做个暗色主题」就能定制'}</div></div>
        </div>
        <div className="theme-act">
          <button className="btn ghost" onClick={() => nav('/ai?q=' + encodeURIComponent('帮我定制主题：'))}>让 AI 定制</button>
          {prev !== undefined && <button className="btn ghost" onClick={async () => { await setKV('theme.prev', th ?? null); await setTheme(prev ?? null); toast('已撤销上次主题修改') }}>撤销上次修改</button>}
          {th && <button className="btn ghost" onClick={async () => { await setKV('theme.prev', th); await setTheme(null); toast('已恢复默认主题') }}>恢复默认</button>}
          <button className="btn ghost" onClick={() => setCss(css === null ? th?.css || '' : null)}>{css === null ? '编辑 CSS' : '收起'}</button>
        </div>
        {css !== null && <>
          <textarea className="theme-css" spellCheck={false} value={css} placeholder=".prose h1 { color: #2383E2; }" onChange={e => setCss(e.target.value)} rows={8} />
          <button className="btn" style={{ marginTop: 8 }} onClick={async () => { await setKV('theme.prev', th ?? null); await setTheme({ ...(th || {}), css, at: Date.now() }); toast('已应用') }}>应用</button>
        </>}
      </div>
    </>
  )
}

function Appearance() {
  const s = useSettings(); const dlg = useDialog()
  return (
    <>
      <Top title="外观与字体" />
      <ThemeBox />
      <div className="pad">
        <p className="sec-label" style={{ margin: '18px 0 10px' }}>正文字体</p>
        <div className="font-pick">
          {([['serif', '衬线', '思源宋体'], ['sans', '无衬线', 'Google Sans · 思源黑体']] as const).map(([k, n, d]) => (
            <button key={k} className={'fp' + (s.bodyFont === k ? ' on' : '')} onClick={() => setSetting('bodyFont', k)}>
              <span style={{ fontFamily: k === 'serif' ? 'var(--serif)' : 'var(--ui)', fontSize: 26 }}>文 Aa</span>
              <span style={{ fontSize: 14, fontWeight: 500, marginTop: 8 }}>{n}</span><span className="faint" style={{ fontSize: 12 }}>{d}</span>
            </button>
          ))}
        </div>
        <p className="sec-label" style={{ margin: '24px 0 10px' }}>字号 · {s.bodySize}px</p>
        <input type="range" min={14} max={20} step={1} value={s.bodySize} onChange={e => setSetting('bodySize', Number(e.target.value))} style={{ width: '100%' }} />
        <div className="fp-prev" style={{ fontFamily: s.bodyFont === 'serif' ? 'var(--serif)' : 'var(--ui)', fontSize: s.bodySize }}>
          连续时间信号 x(t) 的傅里叶变换把时域的卷积变成频域的乘积。
        </div>
      </div>
      <p className="sec-label pad" style={{ margin: '24px 0 2px' }}>工作空间</p>
      <button className="list-row" onClick={async () => { const t = await dlg.prompt('工作空间名称', s.workspace); if (t) setSetting('workspace', t) }}>
        <span className="grow">名称</span><span className="val">{s.workspace}</span><CaretRight size={14} color="var(--tx4)" />
      </button>
    </>
  )
}

/* ------------------------------ AI & voice ------------------------------ */
function AiSettings() {
  const s = useSettings()
  const R = ({ k, t, d, dis }: { k: 'aiWrite' | 'aiConfirm' | 'voiceSpeak'; t: string; d: string; dis?: boolean }) => (
    <div className="list-row" style={{ minHeight: 62, opacity: dis ? .45 : 1 }}>
      <span className="grow"><span style={{ display: 'block', fontSize: 15.5 }}>{t}</span><span className="faint" style={{ fontSize: 12.5, lineHeight: 1.5 }}>{d}</span></span>
      <Toggle on={!!s[k]} onChange={v => !dis && setSetting(k, v)} label={t} />
    </div>
  )
  return (
    <>
      <Top title="AI 权限与语音" />
      <p className="sec-label pad" style={{ margin: '18px 0 2px' }}>权限</p>
      <R k="aiWrite" t="允许 AI 修改笔记" d="新建页面、直接改正文、写入数据库。关掉后 AI 只能读取和回答。" />
      <R k="aiConfirm" t="每次修改前先问我" d="关掉时 AI 直接改，改过的地方会标蓝，可以一键撤销。" dis={!s.aiWrite} />
      <p className="faint pad" style={{ fontSize: 12.5, lineHeight: 1.7, margin: '8px 0 0' }}>AI 每次修改页面前都会自动存一个历史版本，可以在页面的「页面历史」里找回。数据库里 AI 写入的行会带一个小蓝点。</p>
      <p className="sec-label pad" style={{ margin: '26px 0 2px' }}>语音</p>
      <R k="voiceSpeak" t="朗读 AI 的回答" d="语音模式下用系统语音读出回答，读完自动继续听。" />
      <div className="pad" style={{ opacity: s.voiceSpeak ? 1 : .45 }}>
        <p className="sec-label" style={{ margin: '14px 0 8px' }}>语速 · {s.voiceRate.toFixed(1)}×</p>
        <input type="range" min={0.6} max={1.8} step={0.1} value={s.voiceRate} disabled={!s.voiceSpeak} onChange={e => setSetting('voiceRate', Number(e.target.value))} style={{ width: '100%' }} />
      </div>
      <p className="faint pad" style={{ fontSize: 12.5, lineHeight: 1.7, marginTop: 14 }}>在 AI 页或页面右下角的 ✦ 里，长按输入框左边的 + 进入语音。语音识别用的是系统或浏览器自带的服务，网页版请用 Chrome 或 Edge。</p>
    </>
  )
}

/* ------------------------------ models ------------------------------ */
function ModelForm({ m, onClose }: { m: ModelCfg | null; onClose: () => void }) {
  const toast = useToast(); const dlg = useDialog(); const s = useSettings()
  const [f, setF] = useState<ModelCfg | null>(m)
  const [show, setShow] = useState(false)
  const [testing, setTesting] = useState('')
  const [ids, setIds] = useState<string[] | null>([])
  useEffect(() => { setF(m); setTesting(''); setShow(false); setIds([]) }, [m])
  if (!f) return null
  const set = (p: Partial<ModelCfg>) => setF({ ...f, ...p })
  const save = async () => {
    if (!f.baseUrl.trim() || !f.model.trim()) { toast('请填写 Base URL 和模型 ID'); return }
    await db.models.put({ ...f, name: f.name.trim() || f.model, baseUrl: f.baseUrl.trim(), model: f.model.trim(), apiKey: f.apiKey.trim() })
    toast('已保存'); onClose()
  }
  return (
    <Sheet open={!!m} onClose={onClose} title={f.builtin ? f.name : (m && m.name ? '编辑模型' : '添加模型')} full>
      <label className="lab">显示名称</label>
      <input className="field" value={f.name} onChange={e => set({ name: e.target.value })} placeholder="例如 GPT-5 mini" />
      <label className="lab">Base URL（OpenAI 兼容）</label>
      <input className="field mono" value={f.baseUrl} onChange={e => set({ baseUrl: e.target.value })} placeholder="https://api.example.com/v1" autoCapitalize="off" spellCheck={false} />
      <label className="lab">模型 ID</label>
      <div className="row">
        <input className="field mono grow" list="model-ids" value={f.model} onChange={e => set({ model: e.target.value })} placeholder="请求里的 model 字段" autoCapitalize="off" spellCheck={false} />
        <button className="btn ghost" style={{ flex: 'none' }} disabled={ids === null} onClick={async () => {
          if (!f.baseUrl.trim()) { toast('先填 Base URL'); return }
          setIds(null)
          try { const l = await listModels(f, s.proxyUrl); setIds(l); toast(l.length ? `找到 ${l.length} 个模型` : '没有返回模型列表') } catch (e) { setIds([]); setTesting((e as Error).message) }
        }}>{ids === null ? '获取中…' : '获取列表'}</button>
      </div>
      <datalist id="model-ids">{(ids || []).map(x => <option key={x} value={x} />)}</datalist>
      {!!ids?.length && <div className="model-chips">{ids.slice(0, 40).map(x => <button key={x} className={'mchip' + (f.model === x ? ' on' : '')} onClick={() => set({ model: x, name: f.name || x })}>{x}</button>)}</div>}
      <label className="lab">API Key</label>
      <div className="row">
        <input className="field mono grow" type={show ? 'text' : 'password'} value={f.apiKey} onChange={e => set({ apiKey: e.target.value })} placeholder="sk-…" autoComplete="off" autoCapitalize="off" spellCheck={false} />
        <button className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? '隐藏' : '显示'}>{show ? <EyeSlash size={20} /> : <Eye size={20} />}</button>
      </div>
      <p className="faint" style={{ fontSize: 12, lineHeight: 1.6, margin: '6px 0 0' }}>Key 只保存在这台设备里，请求从这台设备直接发给模型服务商。</p>
      {f.provider === 'deepseek' && (
        <div className="row" style={{ marginTop: 16 }}><span className="grow">默认开启深度思考</span><Toggle on={f.thinking} onChange={v => set({ thinking: v })} /></div>
      )}
      {testing && <div className={testing.startsWith('✓') ? 'test-ok' : 'ai-err'} style={{ marginTop: 14 }}>{testing}</div>}
      <div className="row" style={{ marginTop: 20, flexWrap: 'wrap' }}>
        {!f.builtin && m?.name && <button className="btn danger" onClick={async () => { if (await dlg.confirm(`删除模型「${f.name}」？`, '删除', true)) { await db.models.delete(f.id); onClose() } }}>删除</button>}
        <span className="grow" />
        <button className="btn ghost" disabled={testing === '测试中…'} onClick={async () => {
          setTesting('测试中…')
          try { const r = await testModel(f, s.proxyUrl); setTesting('✓ 连接成功，模型回复：' + r.slice(0, 40)) } catch (e) { setTesting((e as Error).message) }
        }}>测试连接</button>
        <button className="btn primary" onClick={save}>保存</button>
      </div>
      {f.provider === 'deepseek' && <p className="faint" style={{ fontSize: 12, lineHeight: 1.7, marginTop: 16 }}>DeepSeek 的 Key 在 platform.deepseek.com 的「API keys」页面创建。模型 ID deepseek-flash 对应 DeepSeek V4.1 Flash。</p>}
    </Sheet>
  )
}

function Models() {
  const s = useSettings()
  const [edit, setEdit] = useState<ModelCfg | null>(null)
  const [add, setAdd] = useState(false)
  const [proxy, setProxy] = useState(s.proxyUrl)
  useEffect(() => { ensureDefaults() }, [])
  useEffect(() => setProxy(s.proxyUrl), [s.proxyUrl])
  const models = useLiveQuery(() => db.models.orderBy('order').toArray(), []) || []
  return (
    <>
      <Top title="模型与 API" />
      <p className="sec-label pad" style={{ margin: '18px 0 2px' }}>模型 · 点圆圈设为默认</p>
      {models.map(m => (
        <div key={m.id} className="list-row">
          <button onClick={() => setSetting('defaultModel', m.id)} aria-label="设为默认" className={'radio' + (s.defaultModel === m.id ? ' on' : '')}>{s.defaultModel === m.id && <Check size={12} weight="bold" color="#fff" />}</button>
          <ModelLogo m={m} size={22} />
          <button className="grow" style={{ textAlign: 'left', minWidth: 0 }} onClick={() => setEdit(m)}>
            <span style={{ display: 'block', fontSize: 15.5 }} className="ellipsis">{m.name}</span>
            <span className="faint ellipsis" style={{ display: 'block', fontSize: 12 }}>{m.model} · {m.apiKey ? 'Key 已填写' : '未填写 Key'}</span>
          </button>
          <CaretRight size={14} color="var(--tx4)" />
        </div>
      ))}
      <button className="list-row" onClick={() => setAdd(true)} style={{ color: 'var(--blue)' }}><Plus size={18} /> 添加模型</button>

      <p className="sec-label pad" style={{ margin: '26px 0 8px' }}>跨域转发（可选）</p>
      <div className="pad">
        <input className="field mono" value={proxy} onChange={e => setProxy(e.target.value)} onBlur={() => setSetting('proxyUrl', proxy.trim())} placeholder="https://folio-proxy.你的账号.workers.dev" autoCapitalize="off" spellCheck={false} />
        <p className="faint" style={{ fontSize: 12.5, lineHeight: 1.7 }}>DeepSeek 和大多数服务商允许浏览器直接调用，这里留空即可。少数服务商不允许跨域请求时，部署仓库 worker/ 目录里的 Cloudflare Worker，把地址填在这里。</p>
      </div>

      <Sheet open={add} onClose={() => setAdd(false)} title="选择服务商">
        <div className="menu">
          {PRESETS.map(p => (
            <button key={p.name} className="menu-item" onClick={() => {
              setAdd(false)
              setEdit({ ...p, id: uid(), apiKey: '', order: Date.now(), name: p.provider === 'custom' ? '' : p.name, builtin: false } as ModelCfg)
            }}>{p.name}<span className="grow" /><span className="faint mono" style={{ fontSize: 11 }}>{p.baseUrl.replace(/^https?:\/\//, '').slice(0, 28)}</span></button>
          ))}
        </div>
      </Sheet>
      <ModelForm m={edit} onClose={() => setEdit(null)} />
    </>
  )
}

/* ------------------------------ trash ------------------------------ */
function TrashPage() {
  const nav = useNavigate(); const dlg = useDialog(); const toast = useToast()
  const items = useLiveQuery(async () => {
    const all = await db.pages.filter(p => p.deletedAt > 0).toArray()
    const ids = new Set(all.map(p => p.id))
    // only show top-most trashed items
    return all.filter(p => !(p.parentId && ids.has(p.parentId)) && !(p.dbId && ids.has(p.dbId))).sort((a, b) => b.deletedAt - a.deletedAt)
  }, []) || []
  return (
    <>
      <Top title="回收站" />
      {items.map(p => (
        <div key={p.id} className="list-row">
          <span className="tree-ic"><PageIcon p={p} /></span>
          <button className="grow" style={{ textAlign: 'left', minWidth: 0 }} onClick={() => nav(`/p/${p.id}`)}>
            <span className="serif ellipsis" style={{ display: 'block' }}>{p.title || '无标题'}</span>
            <span className="faint" style={{ fontSize: 12 }}>删除于 {ago(p.deletedAt)}</span>
          </button>
          <button className="icon-btn" onClick={async () => { await restorePage(p.id); toast('已恢复') }} aria-label="恢复"><ArrowCounterClockwise size={19} /></button>
          <button className="icon-btn" onClick={async () => { if (await dlg.confirm(`永久删除「${p.title || '无标题'}」及其子页面？无法撤销。`, '永久删除', true)) destroyPage(p.id) }} aria-label="永久删除"><Trash size={19} color="var(--red)" /></button>
        </div>
      ))}
      {!items.length && <div className="empty">回收站是空的</div>}
      {!!items.length && <div className="pad" style={{ marginTop: 16 }}>
        <button className="btn danger" onClick={async () => { if (await dlg.confirm('清空回收站？所有页面将被永久删除。', '清空', true)) { for (const p of items) await destroyPage(p.id); toast('已清空') } }}>清空回收站</button>
      </div>}
    </>
  )
}

/* ------------------------------ about ------------------------------ */
function About() {
  return (
    <>
      <Top title="关于 Folio" />
      <div className="pad about">
        <h2 className="serif">Folio</h2>
        <p className="muted">为工科学习而做的笔记。页面、公式、数据库视图、可视化工具和 AI，都在本地运行。</p>
        <p className="sec-label" style={{ margin: '22px 0 6px' }}>开源组件与署名</p>
        <ul>
          <li>Tiptap / ProseMirror · MIT</li>
          <li>KaTeX · MIT</li>
          <li>Excalidraw · MIT</li>
          <li>Mermaid · MIT</li>
          <li>Dexie.js · Apache-2.0</li>
          <li>Phosphor Icons · MIT</li>
          <li>Google Sans · SIL Open Font License</li>
          <li>Noto Serif SC 思源宋体 · SIL Open Font License</li>
          <li>DeepSeek 名称与标志归 DeepSeek 所有，仅用于标识模型</li>
        </ul>
      </div>
    </>
  )
}

export default function Settings() {
  const { section } = useParams()
  return (
    <div className="screen no-tab settings">
      {section === 'models' ? <Models /> : section === 'ai' ? <AiSettings /> : section === 'trash' ? <TrashPage /> : section === 'about' ? <About /> : <Appearance />}
    </div>
  )
}
export { DEFAULT_MODEL }
