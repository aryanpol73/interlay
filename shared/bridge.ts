import { z } from 'zod'
import { safeURL, stateSchema } from './domain.ts'
const id = z.uuid()
const path = z.string().max(3000)
const url = z
  .string()
  .max(4096)
  .refine((s) => !!safeURL(s))
const empty = z.object({})
export const inputs = {
  load: empty,
  closed: empty,
  save: stateSchema,
  choose: empty,
  revoke: z.object({ token: id }),
  forget: z.object({ space: id }),
  list: z.object({ token: id, path }),
  read: z.object({ token: id, path }),
  write: z.object({ token: id, path, text: z.string().max(2_000_000), revision: z.string().length(64) }),
  git: z.object({ token: id }),
  start: z.object({
    id,
    token: id,
    command: z
      .string()
      .trim()
      .min(1)
      .max(4000)
      .regex(/^[^\r\n\0]+$/),
  }),
  stop: z.object({ id }),
  stdin: z.object({ id, line: z.string().max(4096) }),
  browse: z.object({
    id,
    space: id,
    url: url.optional(),
    action: z.enum(['back', 'forward', 'reload', 'hide', 'close', 'show', 'inspect']),
    bounds: z
      .object({
        x: z.int().nonnegative(),
        y: z.int().nonnegative(),
        width: z.int().positive(),
        height: z.int().positive(),
      })
      .optional(),
  }),
  external: z.object({ url }),
  system: empty,
  key: z.object({ value: z.string().max(512) }),
  ask: z.object({
    id,
    provider: z.enum(['Ollama', 'OpenAI']),
    model: z.string().trim().min(1).max(120),
    question: z.string().max(16000),
    context: z.string().max(16000),
  }),
  speech: z.object({ audio: z.instanceof(Uint8Array).refine((a) => a.byteLength < 16_000_000) }),
  shortcut: z.object({ key: z.enum(['K', 'P', 'J']) }),
  windows: z.object({
    action: z.enum(['list', 'left', 'right', 'focus', 'launch']),
    handle: z
      .string()
      .regex(/^\d{1,20}$/)
      .optional(),
  }),
}
export type FileItem = { name: string; directory: boolean }
export type Metrics = {
  platform: string
  cpu: string
  memory: number
  free: number
  processMB: number
  cpuPercent: number
  version: string
  key: boolean
}
export type Reply = { answer: string; tokens?: number }
export type Win = { handle: string; title: string }
export type Output = {
  closed: void
  load: z.infer<typeof stateSchema> | null
  save: void
  choose: { name: string; token: string } | null
  revoke: void
  forget: void
  list: FileItem[]
  read: { data: string; revision: string }
  write: string
  git: string
  start: number
  stop: void
  stdin: void
  browse: string[] | void
  external: void
  system: Metrics
  key: void
  ask: Reply
  speech: string
  shortcut: boolean
  windows: Win[]
}
export type DesktopEvent =
  | { type: 'terminal'; id: string; data: string; exit?: number }
  | { type: 'browser'; id: string; url: string; loading: boolean; error?: string }
  | { type: 'palette' }
  | { type: 'closing' }
export interface Bridge {
  call<K extends keyof typeof inputs>(method: K, input: z.input<(typeof inputs)[K]>): Promise<Output[K]>
  subscribe(fn: (event: DesktopEvent) => void): () => void
}
declare global {
  interface Window {
    interlay?: Bridge
  }
}
