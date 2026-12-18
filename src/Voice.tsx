import { useEffect, useRef, useState } from 'react'
import { Mic, Square, ArrowUp } from 'lucide-react'
import { Dialog, Orb } from './ui'
import { call, desktop, errorText, modal, useStore } from './store'
import { send } from './assistant'
interface Recognition {
  interimResults: boolean
  continuous: boolean
  start(): void
  abort(): void
  stop(): void
  onresult: (e: { results: ArrayLike<[{ transcript: string }]> }) => void
  onend: () => void
  onerror: (e: { error: string }) => void
  onstart: () => void
}
async function wav(chunks: Blob[]) {
  const ctx = new AudioContext({ sampleRate: 16000 })
  try {
    const buf = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer())
    const samples = buf.getChannelData(0),
      bytes = new Uint8Array(44 + samples.length * 2),
      v = new DataView(bytes.buffer)
    for (const [i, s] of [
      [0, 'RIFF'],
      [8, 'WAVEfmt '],
      [36, 'data'],
    ] as const)
      bytes.set(new TextEncoder().encode(s), i)
    for (const [i, n] of [
      [4, bytes.length - 8],
      [16, 16],
      [24, 16000],
      [28, 32000],
      [40, bytes.length - 44],
    ])
      v.setUint32(i, n, true)
    for (const [i, n] of [
      [20, 1],
      [22, 1],
      [32, 2],
      [34, 16],
    ])
      v.setUint16(i, n, true)
    samples.forEach((n, i) => v.setInt16(i * 2 + 44, Math.max(-1, Math.min(1, n)) * 32767, true))
    return bytes
  } finally {
    await ctx.close()
  }
}
export function Voice() {
  const { speech } = useStore()
  const [text, set] = useState(''),
    [status, phase] = useState('Ready'),
    [error, err] = useState('')
  const session = useRef<{ stop: () => void; cancel: () => void }>(undefined)
  const alive = useRef(true)
  const listening = status === 'Listening'
  useEffect(
    () => () => {
      alive.current = false
      session.current?.cancel()
    },
    [],
  )
  function fail(e: unknown) {
    err(errorText(e))
    phase('Ready')
  }
  async function start() {
    err('')
    phase('Requesting microphone')
    try {
      if (speech === 'System') {
        const api = window as Window & {
          SpeechRecognition?: new () => Recognition
          webkitSpeechRecognition?: new () => Recognition
        }
        const ctor = api.SpeechRecognition || api.webkitSpeechRecognition
        if (!ctor)
          throw Error(
            'Speech recognition is unavailable. Type a command or select Whisper in desktop settings.',
          )
        const rec = new ctor()
        rec.interimResults = true
        rec.onresult = (e) => set(Array.from(e.results, (x) => x[0].transcript).join(' '))
        rec.onstart = () => phase('Listening')
        rec.onend = () => phase('Ready')
        rec.onerror = (e) =>
          fail('Speech unavailable (' + e.error + '). Try typing or select local Whisper.')
        session.current = { cancel: () => rec.abort(), stop: () => rec.stop() }
        rec.start()
      } else {
        if (!desktop) throw Error('Whisper requires Interlay Desktop.')
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        const close = () => stream.getTracks().forEach((t) => t.stop())
        if (!alive.current) {
          close()
          return
        }
        try {
          const recorder = new MediaRecorder(stream),
            chunks: Blob[] = []
          recorder.ondataavailable = (e) => chunks.push(e.data)
          const timeout = setTimeout(() => recorder.stop(), 60000)
          recorder.onstop = async () => {
            close()
            clearTimeout(timeout)
            if (!alive.current) return
            phase('Transcribing')
            try {
              const audio = await wav(chunks)
              if (!alive.current) return
              set(await call('speech', { audio }))
              phase('Ready')
            } catch (e) {
              fail(e)
            }
          }
          session.current = {
            stop: () => recorder.stop(),
            cancel: () => {
              clearTimeout(timeout)
              close()
            },
          }
          recorder.start()
          phase('Listening')
        } catch (e) {
          close()
          throw e
        }
      }
    } catch (e) {
      fail(e)
    }
  }
  return (
    <Dialog title="Voice command">
      <div className={'voice ' + (listening ? 'listening' : '')}>
        <Orb size={86} />
        <h2>{status}</h2>
        <p>
          {error ||
            (speech === 'System'
              ? 'Your system speech service may process audio online.'
              : 'Whisper on this device · 60 second maximum')}
        </p>
        <button
          className="primary"
          disabled={!listening && status !== 'Ready'}
          onClick={() => (listening ? session.current?.stop() : void start())}
        >
          {listening ? <Square size={16} /> : <Mic size={16} />}
          {listening ? 'Stop listening' : 'Start listening'}
        </button>
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          modal()
          void send(text)
        }}
      >
        <input
          aria-label="Transcript"
          placeholder="Review or type a command"
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        <button className="primary" disabled={!text.trim() || status !== 'Ready'}>
          <ArrowUp size={16} />
          Send
        </button>
      </form>
    </Dialog>
  )
}
