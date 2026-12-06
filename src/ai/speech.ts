import { Capacitor } from '@capacitor/core'
import { SpeechRecognition } from '@capacitor-community/speech-recognition'
import { TextToSpeech } from '@capacitor-community/text-to-speech'

export interface ListenHandlers { onPartial: (t: string) => void; onFinal: (t: string) => void; onError: (msg: string) => void }
export interface Listener { stop: () => void }

const native = () => Capacitor.isNativePlatform()
const WebSR: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null

export function speechSupported() { return native() || !!WebSR }

export async function listen(h: ListenHandlers): Promise<Listener> {
  if (native()) {
    const av = await SpeechRecognition.available().catch(() => ({ available: false }))
    if (!av.available) { h.onError('这台手机没有可用的语音识别服务（需要 Google 语音服务或系统自带的识别）。'); return { stop() {} } }
    const perm = await SpeechRecognition.requestPermissions().catch(() => null)
    if (perm && perm.speechRecognition !== 'granted') { h.onError('没有麦克风权限。到系统设置里给 Folio 打开麦克风。'); return { stop() {} } }
    let last = ''; let done = false
    await SpeechRecognition.removeAllListeners()
    await SpeechRecognition.addListener('partialResults', d => { last = d.matches?.[0] || last; h.onPartial(last) })
    await SpeechRecognition.addListener('listeningState', d => { if (d.status === 'stopped' && !done) { done = true; h.onFinal(last) } })
    SpeechRecognition.start({ language: 'zh-CN', partialResults: true, popup: false, maxResults: 1 }).catch(e => { if (!done) { done = true; last ? h.onFinal(last) : h.onError(String(e?.message || e)) } })
    return { stop: () => { SpeechRecognition.stop().catch(() => {}) } }
  }
  if (!WebSR) { h.onError('当前浏览器不支持语音识别。请用 Chrome、Edge 或安卓 App。'); return { stop() {} } }
  const r = new WebSR()
  r.lang = 'zh-CN'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1
  let final = '', interim = '', ended = false
  r.onresult = (e: any) => {
    interim = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript
      if (e.results[i].isFinal) final += t; else interim += t
    }
    h.onPartial(final + interim)
  }
  r.onerror = (e: any) => {
    if (ended) return
    if (e.error === 'no-speech' || e.error === 'aborted') return
    ended = true
    h.onError(e.error === 'not-allowed' ? '没有麦克风权限。请在浏览器地址栏左侧允许使用麦克风。' : e.error === 'network' ? '语音识别需要联网。' : '语音识别出错：' + e.error)
  }
  r.onend = () => { if (ended) return; ended = true; h.onFinal((final + interim).trim()) }
  try { r.start() } catch (e) { h.onError(String((e as Error).message)) }
  return { stop: () => { try { r.stop() } catch { /* */ } } }
}

/** strip markdown / latex so TTS reads it naturally */
export function speakable(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, '（代码见屏幕）')
    .replace(/\$\$[\s\S]*?\$\$/g, '（公式见屏幕）')
    .replace(/\$([^$\n]+)\$/g, (_m, t) => t.replace(/\\[a-zA-Z]+/g, ' ').replace(/[{}^_]/g, ' '))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*`|_~-]+/g, ' ').replace(/\s+/g, ' ').trim()
}

let speaking = false
export async function speak(text: string, rate = 1): Promise<void> {
  const t = speakable(text); if (!t) return
  speaking = true
  try {
    if (native()) { await TextToSpeech.speak({ text: t, lang: 'zh-CN', rate, pitch: 1, volume: 1, category: 'playback' }); return }
    const ss = window.speechSynthesis; if (!ss) return
    ss.cancel()
    await new Promise<void>(res => {
      const u = new SpeechSynthesisUtterance(t)
      u.lang = 'zh-CN'; u.rate = rate
      const v = ss.getVoices().find(v => /zh[-_]CN/i.test(v.lang)) || ss.getVoices().find(v => /^zh/i.test(v.lang))
      if (v) u.voice = v
      u.onend = () => res(); u.onerror = () => res()
      ss.speak(u)
      setTimeout(res, Math.min(60000, 1500 + t.length * 260)) // safety net
    })
  } finally { speaking = false }
}
export function stopSpeaking() {
  if (!speaking) return
  if (native()) TextToSpeech.stop().catch(() => {})
  else window.speechSynthesis?.cancel()
}

/** microphone level 0..1 (web only; native returns null and the orb animates on its own) */
export async function micLevel(): Promise<{ read: () => number; close: () => void } | null> {
  if (native() || !navigator.mediaDevices?.getUserMedia) return null
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const ac = new AudioContext(); const src = ac.createMediaStreamSource(stream); const an = ac.createAnalyser()
    an.fftSize = 512; src.connect(an)
    const buf = new Uint8Array(an.fftSize)
    return {
      read: () => { an.getByteTimeDomainData(buf); let s = 0; for (const v of buf) { const x = (v - 128) / 128; s += x * x } return Math.min(1, Math.sqrt(s / buf.length) * 4) },
      close: () => { stream.getTracks().forEach(t => t.stop()); ac.close() },
    }
  } catch { return null }
}
