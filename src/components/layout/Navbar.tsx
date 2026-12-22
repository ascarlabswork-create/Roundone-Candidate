import { Bell, Gift, HelpCircle, LogOut, Menu, Settings, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { cn } from '../../lib/cn.ts'
import { useBodyScrollLock } from '../../lib/bodyScrollLock.ts'
import { useAuthModal } from '../../state/authModal.tsx'
import { useNotifications } from '../../state/notifications.tsx'
import { useSession } from '../../state/session.tsx'
import { NotificationBell } from '../notifications/NotificationBell.tsx'
import { Button } from '../ui/Button.tsx'
import { Avatar } from '../ui/identity.tsx'
import { Logo } from './Logo.tsx'
import { Sidebar } from './Sidebar.tsx'

const publicNav = [
  { label: 'How it works', hash: 'how-it-works' },
  { label: 'AI Practice', to: '/candidate/practice' },
  { label: 'Resources', to: '/candidate/resources' },
] as const

function PublicNavItem({
  label,
  to,
  hash,
  onNavigate,
}: {
  label: string
  to?: string
  hash?: string
  onNavigate?: () => void
}) {
  const { pathname } = useLocation()

  if (hash) {
    const href = pathname === '/' ? `#${hash}` : `/#${hash}`
    return (
      <a
        href={href}
        onClick={onNavigate}
        className="rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-black/[0.04] hover:text-navy-950"
      >
        {label}
      </a>
    )
  }

  return (
    <NavLink
      to={to!}
      end={to === '/'}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-gradient-to-r from-coral-50 to-violet-50 text-violet-700'
                    : 'text-slate-600 hover:bg-violet-50/70 hover:text-navy-950',
        )
      }
    >
      {label}
    </NavLink>
  )
}

export function Navbar() {
  const { pathname } = useLocation()
  const { account, status } = useSession()
  const { unreadCount } = useNotifications()
  const { openAuth } = useAuthModal()
  const [open, setOpen] = useState(false)
  const signedIn = status === 'authenticated' && Boolean(account)

  useBodyScrollLock(open)

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  const unreadBadge = unreadCount != null && unreadCount > 0 ? (unreadCount > 99 ? '99+' : String(unreadCount)) : null

  if (signedIn) {
    return (
      <header className="sticky top-0 z-40 border-b border-black/[0.06] bg-white/90 backdrop-blur-md lg:hidden">
        <div className="flex h-14 items-center justify-between gap-2 px-3 sm:px-4">
          <Logo compact />
          <div className="flex min-w-0 items-center gap-1">
            <ReferLink compact />
            <NotificationBell />
            <AccountMenu compact />
            <button
              type="button"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl hover:bg-black/[0.04]"
              onClick={() => setOpen((value) => !value)}
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
            >
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {open ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-navy-950/30"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
            />
            <div className="absolute inset-y-0 left-0 w-[min(100%,18rem)] shadow-xl">
              <Sidebar unreadBadge={unreadBadge} onNavigate={() => setOpen(false)} />
            </div>
          </div>
        ) : null}
      </header>
    )
  }

  return (
    <header className="sticky top-0 z-40 border-b border-black/[0.06] bg-white/95 shadow-[0_1px_0_rgba(16,28,53,0.04)] backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Primary">
          {publicNav.map((link) => (
            <PublicNavItem key={link.label} label={link.label} to={'to' in link ? link.to : undefined} hash={'hash' in link ? link.hash : undefined} />
          ))}
        </nav>
        <div className="hidden items-center gap-3 lg:flex">
          <button type="button" className="text-sm font-medium text-slate-600 hover:text-navy-950" onClick={() => openAuth('login')}>
            Sign in
          </button>
          <Button
            size="sm"
            className="bg-[#2563eb] shadow-sm hover:bg-[#1d4ed8]"
            style={{ backgroundImage: 'none' }}
            onClick={() => openAuth('register')}
          >
            Get started
          </Button>
        </div>
        <button
          type="button"
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl hover:bg-black/[0.04] lg:hidden"
          onClick={() => setOpen((value) => !value)}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open ? (
        <div className="border-t border-black/[0.06] bg-white px-4 py-4 lg:hidden">
          <nav className="flex flex-col gap-1" aria-label="Primary mobile">
            {publicNav.map((link) => (
              <PublicNavItem
                key={link.label}
                label={link.label}
                to={'to' in link ? link.to : undefined}
                hash={'hash' in link ? link.hash : undefined}
                onNavigate={() => setOpen(false)}
              />
            ))}
            <div className="mt-3 flex gap-2">
              <Button variant="outline" fullWidth onClick={() => openAuth('login')}>
                Sign in
              </Button>
              <Button
                fullWidth
                className="bg-[#2563eb] hover:bg-[#1d4ed8]"
                style={{ backgroundImage: 'none' }}
                onClick={() => openAuth('register')}
              >
                Get started
              </Button>
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  )
}

function AccountMenu({ compact = false }: { compact?: boolean }) {
  const { account, signOut } = useSession()
  const name = account?.profile.full_name || 'Profile'
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  return (
    <div className="flex min-w-0 items-center gap-1">
      <Link
        to="/candidate/profile"
        className="inline-flex min-w-0 items-center gap-2 rounded-xl px-1.5 py-1 hover:bg-black/[0.04]"
        aria-label="Profile"
      >
        <Avatar src={account?.profile.avatar_url ?? ''} name={name} size="sm" />
        <span
          className={cn(
            'truncate text-sm font-medium text-navy-950',
            compact ? 'max-w-[8rem] max-sm:hidden' : 'max-w-[12rem]',
          )}
        >
          {name}
        </span>
      </Link>
      <div className="relative" ref={rootRef}>
        <button
          type="button"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-black/[0.04] hover:text-navy-950"
          aria-label="Account menu"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <span className="text-lg leading-none">⋯</span>
        </button>
        {open ? (
          <div className="absolute right-0 z-50 mt-1 w-48 rounded-2xl border border-black/[0.08] bg-white py-1.5 shadow-[0_12px_32px_-16px_rgba(12,18,32,0.45)]">
            <Link
              to="/candidate/feedback"
              className="flex items-center gap-2.5 px-3 py-2.5 text-sm text-navy-950 hover:bg-slate-50"
              onClick={() => setOpen(false)}
            >
              <HelpCircle className="h-4 w-4 text-slate-500" aria-hidden />
              Feedback
            </Link>
            <Link
              to="/candidate/notifications"
              className="flex items-center gap-2.5 px-3 py-2.5 text-sm text-navy-950 hover:bg-slate-50"
              onClick={() => setOpen(false)}
            >
              <Bell className="h-4 w-4 text-slate-500" aria-hidden />
              Notifications
            </Link>
            <Link
              to="/candidate/settings"
              className="flex items-center gap-2.5 px-3 py-2.5 text-sm text-navy-950 hover:bg-slate-50"
              onClick={() => setOpen(false)}
            >
              <Settings className="h-4 w-4 text-slate-500" aria-hidden />
              Settings
            </Link>
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                void signOut()
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm text-navy-950 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4 text-slate-500" aria-hidden />
              Logout
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}

function ReferLink({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      to="/candidate/refer"
      className={cn(
        'inline-flex items-center gap-2 rounded-full bg-navy-950 font-semibold text-white hover:bg-navy-900',
        compact ? 'h-9 pl-1.5 pr-2.5 text-xs' : 'mr-1 h-10 pl-2 pr-3.5 text-sm',
      )}
    >
      <span
        className={cn(
          'flex items-center justify-center rounded-lg bg-white text-navy-950',
          compact ? 'h-6 w-6' : 'h-7 w-7',
        )}
      >
        <Gift className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden />
      </span>
      Refer
    </Link>
  )
}

export function SignedInDesktopBar() {
  return (
    <div className="hidden h-16 items-center justify-end gap-1 border-b border-black/[0.06] bg-white px-6 lg:flex">
      <ReferLink />
      <NotificationBell />
      <AccountMenu />
    </div>
  )
}

