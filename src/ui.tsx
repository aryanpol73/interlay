import { useEffect, useRef, useState, type ReactNode, type ButtonHTMLAttributes } from 'react'
import {
  LayoutGrid,
  Sparkles,
  Orbit,
  Workflow,
  Blocks,
  History,
  Settings2,
  Activity,
  PanelsTopLeft,
  CodeXml,
  Telescope,
  Coffee,
  PenLine,
  Layers3,
  BookOpen,
  Music,
  Rocket,
  SquareTerminal,
  FileText,
  Globe2,
  Folder,
  Check,
  CalendarDays,
  Calculator,
  GitBranch,
  Cpu,
  PanelsLeftBottom,
  AppWindow,
  FileCode2,
  ArrowUp,
  Mic,
  ChevronRight,
  X,
  Plus,
  Compass,
  ListTodo,
  SquareCode,
  type LucideIcon,
} from 'lucide-react'
import { apps, type AppID, type View } from '../shared/domain'
import { modal, useUI } from './store'
export const viewIcons: Record<View, LucideIcon> = {
  'Workspace hub': LayoutGrid,
  Assistant: Sparkles,
  'Mission control': Orbit,
  Automations: Workflow,
  Integrations: Blocks,
  Activity: History,
  Settings: Settings2,
  Diagnostics: Activity,
  Workspace: PanelsTopLeft,
}
export const spaceIcons = {
  code: CodeXml,
  scope: Telescope,
  coffee: Coffee,
  pen: PenLine,
  layers: Layers3,
  book: BookOpen,
  music: Music,
  rocket: Rocket,
}
export const icons: Record<AppID, LucideIcon> = {
  browser: Globe2,
  files: Folder,
  terminal: SquareTerminal,
  notes: FileText,
  tasks: ListTodo,
  calendar: CalendarDays,
  calculator: Calculator,
  editor: FileCode2,
  git: GitBranch,
  pdf: FileText,
  system: Cpu,
  board: PanelsLeftBottom,
  windows: AppWindow,
}
export function IconButton({
  icon: I,
  label,
  className = '',
  size = 18,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; size?: number }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={'icon-btn ' + className}
      {...props}
    >
      <I size={size} />
    </button>
  )
}
export function AppIcon({ app, size = 42 }: { app: AppID; size?: number }) {
  const I = icons[app]
  return (
    <span title={apps[app][0]} aria-hidden className={'app-icon ai-' + app} style={{ fontSize: size }}>
      {app === 'browser' ? (
        <Compass />
      ) : app === 'terminal' ? (
        <span className="prompt-glyph">
          <ChevronRight />
          <i />
        </span>
      ) : app === 'files' ? (
        <span />
      ) : app === 'notes' ? (
        <span />
      ) : app === 'tasks' ? (
        <Check strokeWidth={3} />
      ) : app === 'calendar' ? (
        <b>{new Date().getDate()}</b>
      ) : app === 'editor' ? (
        <SquareCode />
      ) : (
        <I />
      )}
    </span>
  )
}
export function Orb({ size = 34 }: { size?: number }) {
  return (
    <span className="orb" aria-hidden style={{ fontSize: size }}>
      <i />
      <i />
      <i />
    </span>
  )
}
export function Prompt({
  onSend,
  placeholder = 'Ask Interlay anything...',
}: {
  onSend: (text: string) => void
  placeholder?: string
}) {
  const [text, set] = useState('')
  return (
    <form
      className="prompt"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) {
          onSend(text.trim())
          set('')
        } else modal({ type: 'palette' })
      }}
    >
      <Orb size={36} />
      <input
        value={text}
        onChange={(e) => set(e.target.value)}
        aria-label="Ask Interlay"
        placeholder={placeholder}
        maxLength={4000}
        autoComplete="off"
      />
      <IconButton icon={Mic} label="Voice command" size={21} onClick={() => modal({ type: 'voice' })} />
      <IconButton icon={ArrowUp} label="Send command" size={22} className="send" type="submit" />
    </form>
  )
}
export function useNow(interval = 15000) {
  const [now, set] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => set(new Date()), interval)
    return () => clearInterval(t)
  }, [interval])
  return now
}
export function Dialog({
  title,
  children,
  wide = false,
  onClose,
}: {
  title: string
  children: ReactNode
  wide?: boolean
  onClose?: () => void
}) {
  const close = onClose || (() => modal())
  const { message } = useUI()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-head">
          <h2>{title}</h2>
          <IconButton label="Close" icon={X} onClick={close} />
        </div>
        {children}
        {message && <p role="status">{message}</p>}
      </div>
    </dialog>
  )
}
export function Empty({
  icon: I,
  title,
  children,
  action,
  label,
}: {
  icon: LucideIcon
  title: string
  children?: ReactNode
  action?: () => void
  label?: string
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <I size={25} />
      </span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action && (
        <button className="primary" onClick={action}>
          <Plus size={16} />
          {label}
        </button>
      )}
    </div>
  )
}
export function Header({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children?: ReactNode
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div className="actions">{children}</div>
    </div>
  )
}
export function Menu({ children, close }: { children: ReactNode; close: () => void }) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!el.current?.contains(e.target as Node)) close()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
    }
  }, [close])
  return (
    <div ref={el} className="menu" onClick={close}>
      {children}
    </div>
  )
}
