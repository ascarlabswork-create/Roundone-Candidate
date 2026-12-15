import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

export type ToastTone = 'default' | 'success' | 'warning' | 'danger' | 'info'

export type ToastInput =
  | string
  | {
      message: string
      title?: string
      tone?: ToastTone
      href?: string
      actionLabel?: string
      durationMs?: number
    }

export type Toast = {
  id: number
  message: string
  title?: string
  tone: ToastTone
  href?: string
  actionLabel?: string
}

type ToastContextValue = {
  toasts: Toast[]
  pushToast: (input: ToastInput) => void
  dismissToast: (id: number) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

let toastSeq = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((item) => item.id !== id))
  }, [])

  const pushToast = useCallback(
    (input: ToastInput) => {
      const id = Date.now() * 100 + (toastSeq++ % 100)
      const normalized =
        typeof input === 'string'
          ? { message: input, tone: 'default' as const }
          : {
              message: input.message,
              title: input.title,
              tone: input.tone ?? 'default',
              href: input.href,
              actionLabel: input.actionLabel,
            }
      const durationMs =
        typeof input === 'string'
          ? 2800
          : (input.durationMs ?? (input.href ? 9000 : 2800))
      setToasts((current) => [...current, { id, ...normalized }])
      window.setTimeout(() => dismissToast(id), durationMs)
    },
    [dismissToast],
  )

  const value = useMemo(
    () => ({ toasts, pushToast, dismissToast }),
    [toasts, pushToast, dismissToast],
  )

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
