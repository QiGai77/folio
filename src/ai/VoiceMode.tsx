import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ClosedCaptioning, ArrowCounterClockwise, Microphone, MicrophoneSlash, X, CircleNotch } from '@phosphor-icons/react'
import type { Step } from '../db'
import { listen, speak, stopSpeaking, micLevel, type Listener } from './speech'
import { readSettings } from '../lib/settings'
import './voice.css'

type Phase = 'listening' | 'thinking' | 'speaking' | 'paused' | 'error'

export default function VoiceMode({ open, onClose, run, onUndo, canUndo }: {
  open: boolean; onClose: () => void
  run: (text: string, onStep: (s: Step) => void, signal: AbortSignal) => Promise<string>
  onUndo?: () => void; canUndo?: boolean
}) {
  const [phase, setPhase] = useState<Phase>('listening')
  const [heard, setHeard] = useState('')
  const [reply, setReply] = useState('')
  const [status, setStatus] = useState('')
  const [captions, setCaptions] = useState(true)
  const [err, setErr] = useState('')
  const orb = useRef<HTMLDivElement>(null)
  const lis = useRef<Listener | null>(null)
  const ctl = useRef<AbortController | null>(null)
  const alive = useRef(false)
  const phaseRef = useRef<Phase>('listening'); phaseRef.current = phase
  const runRef = useRef(run); runRef.current = run

  const startListening = async () => {
    if (!alive.current) return
    setPhase('listening'); setHeard(''); setErr(''); setStatus('')
    lis.current = await listen({
      onPartial: t => setHeard(t),
      onError: m => { if (!alive.current) return; setErr(m); setPhase('error') },
      onFinal: async t => {
        if (!alive.current || phaseRef.current === 'paused') return
        const text = t.trim()
        if (!text) { setTimeout(startListening, 250); return }
        setHeard(text); setReply(''); setPhase('thinking'); setStatus('正在想…')
        const c = new AbortController(); ctl.current = c
        try {
          const ans = await runRef.current(text, s => setStatus(s.status === 'run' ? `${s.label}…` : s.status === 'done' ? `✓ ${s.label}` : `没成功：${s.detail || s.label}`), c.signal)
          if (!alive.current) return
          setReply(ans); setStatus('')
          const st = await readSettings()
          if (st.voiceSpeak && ans) { setPhase('speaking'); await speak(ans, st.voiceRate) }
        } catch (e) {
          if ((e as Error).name !== 'AbortError') { setErr((e as Error).message); setPhase('error'); return }
        }
        if (alive.current && (phaseRef.current as Phase) !== 'paused') startListening()
      },
    })
  }

  useEffect(() => {
    if (!open) return
    alive.current = true
    setCaptions(true); setReply(''); setHeard('')
    startListening()
    // mic level → orb (web only)
    let raf = 0; let meter: Awaited<ReturnType<typeof micLevel>> = null; let lvl = 0
    micLevel().then(m => { meter = m; if (!alive.current) m?.close() })
    const tick = () => {
      const target = meter && phaseRef.current === 'listening' ? meter.read() : 0
      lvl += (target - lvl) * 0.25
      orb.current?.style.setProperty('--lvl', lvl.toFixed(3))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      alive.current = false
      cancelAnimationFrame(raf); meter?.close()
      lis.current?.stop(); ctl.current?.abort(); stopSpeaking()
    }
  }, [open]) // eslint-disable-line

  if (!open) return null
  const pause = () => {
    if (phase === 'paused' || phase === 'error') { startListening(); return }
    setPhase('paused'); lis.current?.stop(); stopSpeaking()
  }
  const tapOrb = () => { if (phase === 'speaking') { stopSpeaking() } else if (phase === 'thinking') { ctl.current?.abort(); startListening() } }
  const label = phase === 'listening' ? (heard ? '' : '在听，说吧') : phase === 'thinking' ? '' : phase === 'speaking' ? '轻点光球打断' : phase === 'paused' ? '已暂停' : ''

  return createPortal(
    <div className="voice-layer" role="dialog" aria-label="语音对话">
      <div className={'voice-card glass ' + phase}>
        <button className="orb-btn" onClick={tapOrb} aria-label="光球">
          <div className="v-glow" />
          <div ref={orb} className="v-orb"><i className="b1" /><i className="b2" /><i className="b3" /><i className="b4" /></div>
        </button>
        <div className="v-bars" aria-hidden>{Array.from({ length: 13 }, (_, i) => <i key={i} style={{ animationDelay: `${(i * 97) % 700}ms` }} />)}</div>
        {captions && (
          <div className="v-text serif">
            {phase === 'error' ? <span className="v-err">{err}</span>
              : reply && phase !== 'listening' ? reply
              : heard ? <>“{heard}”</>
              : <span className="faint">{label}</span>}
          </div>
        )}
        <div className="v-status">{status ? <><CircleNotch size={13} className="spin" />{status}</> : label && phase === 'speaking' ? <span className="faint">{label}</span> : null}</div>
        <div className="v-ctl">
          <button className={'vb' + (captions ? ' on' : '')} onClick={() => setCaptions(!captions)} aria-label="字幕"><ClosedCaptioning size={22} /></button>
          <button className="vb" disabled={!canUndo} onClick={onUndo} aria-label="撤销 AI 的修改"><ArrowCounterClockwise size={22} /></button>
          <button className="vb" onClick={pause} aria-label={phase === 'paused' ? '继续' : '暂停'}>{phase === 'paused' || phase === 'error' ? <Microphone size={22} /> : <MicrophoneSlash size={22} />}</button>
          <button className="vb end" onClick={onClose} aria-label="结束语音"><X size={22} weight="bold" /></button>
        </div>
      </div>
    </div>, document.body)
}
