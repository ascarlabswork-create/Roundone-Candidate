import { useNavigate } from 'react-router-dom'
import { cn } from '../../lib/cn.ts'
import type { Toast, ToastTone } from '../../state/toast.tsx'

function toneClass(tone: ToastTone) {
  if (tone === 'success') return 'border-emerald-400/40 bg-navy-950'
  if (tone === 'warning') return 'border-amber-400/50 bg-navy-950'
  if (tone === 'danger') return 'border-rose-400/50 bg-navy-950'
  if (tone === 'info') return 'border-sky-400/40 bg-navy-950'
  return 'border-white/10 bg-navy-950'
}

function toneDot(tone: ToastTone) {
  if (tone === 'success') return 'bg-emerald-400'
  if (tone === 'warning') return 'bg-amber-400'
  if (tone === 'danger') return 'bg-rose-400'
  if (tone === 'info') return 'bg-sky-400'
  return 'bg-coral-500'
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: Toast[]
  onDismiss: (id: number) => void
}) {
  const navigate = useNavigate()

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex max-w-[calc(100vw-2rem)] flex-col gap-2 sm:max-w-sm">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cn(
            'pointer-events-auto rounded-2xl border px-4 py-3 text-left text-sm text-white shadow-xl',
            toneClass(toast.tone),
          )}
        >
          <div className="flex items-start gap-3">
            <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', toneDot(toast.tone))} />
            <div className="min-w-0 flex-1">
              {toast.title ? <p className="text-xs font-semibold uppercase tracking-wide text-white/70">{toast.title}</p> : null}
              <p className={cn('leading-snug text-white', toast.title ? 'mt-1' : '')}>{toast.message}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {toast.href ? (
                  <button
                    type="button"
                    className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-navy-950"
                    onClick={() => {
                      onDismiss(toast.id)
                      navigate(toast.href!)
                    }}
                  >
                    {toast.actionLabel || 'Open'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="rounded-lg px-2 py-1 text-xs font-medium text-white/70 hover:text-white"
                  onClick={() => onDismiss(toast.id)}
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
