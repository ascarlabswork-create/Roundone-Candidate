import { Link } from 'react-router-dom'
import { cn } from '../../lib/cn.ts'

export function Logo({
  className,
  compact = false,
  inverted = false,
  to = '/',
}: {
  className?: string
  compact?: boolean
  inverted?: boolean
  to?: string
}) {
  return (
    <Link to={to} className={cn('inline-flex items-center gap-2', className)} aria-label="jobround.ai home">
      <span
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded-xl text-sm font-black shadow-sm',
          inverted ? 'bg-white text-[#2563eb]' : 'bg-[#2563eb] text-white',
        )}
      >
        J
      </span>
      {compact ? null : (
        <span
          className={cn(
            'text-[15px] font-semibold tracking-tight',
            inverted ? 'text-white' : 'text-navy-950',
          )}
        >
          jobround.ai
        </span>
      )}
    </Link>
  )
}
