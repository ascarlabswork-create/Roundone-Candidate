import { useEffect, useState } from 'react'
import { NavLink, useSearchParams } from 'react-router-dom'
import { Bell, HelpCircle, Shield, Trash2, UserRound } from 'lucide-react'
import { accountDeletionConfirmed } from '../account/deletion.ts'
import { NotificationPreferencesCard } from '../components/notifications/NotificationPreferencesCard.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card, FieldLabel, TextInput } from '../components/ui/primitives.tsx'
import { cn } from '../lib/cn.ts'
import { sendPasswordReset } from '../services/auth.ts'
import { deleteMyCandidateAccount, goToAccountDeletedLogin } from '../services/deleteCandidateAccount.ts'
import { prepareExitSurvey, sendExitSurvey } from '../services/exitSurvey.ts'
import { useSession } from '../state/session.tsx'
import { useToast } from '../state/toast.tsx'

const SECTIONS = [
  { id: 'security', label: 'Login & Security', icon: Shield },
  { id: 'notifications', label: 'Notifications', icon: Bell },
] as const

type SectionId = (typeof SECTIONS)[number]['id']

function isSection(value: string | null): value is SectionId {
  return value === 'security' || value === 'notifications'
}

export function SettingsPage() {
  const { account } = useSession()
  const { pushToast } = useToast()
  const [params, setParams] = useSearchParams()
  const section = isSection(params.get('section')) ? params.get('section')! : 'security'
  const [resetBusy, setResetBusy] = useState(false)
  const [deletePhrase, setDeletePhrase] = useState('')
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!params.get('section')) {
      setParams({ section: 'security' }, { replace: true })
    }
  }, [params, setParams])

  async function resetPassword() {
    if (!account?.email) {
      pushToast('No email is attached to this account.')
      return
    }
    setResetBusy(true)
    try {
      await sendPasswordReset(account.email)
      pushToast('We sent a password reset link. Check inbox and spam.')
    } catch (caught) {
      pushToast(caught instanceof Error ? caught.message : 'Could not send a reset link.')
    } finally {
      setResetBusy(false)
    }
  }

  async function deleteAccount() {
    if (!accountDeletionConfirmed(deletePhrase)) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const exitSurvey = await prepareExitSurvey('candidate')
      await deleteMyCandidateAccount()
      await sendExitSurvey(exitSurvey)
      await goToAccountDeletedLogin()
    } catch (caught) {
      setDeleteError(caught instanceof Error ? caught.message : 'Could not delete your account.')
      setDeleting(false)
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-violet-700">Account</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-navy-950">Settings</h1>
        <p className="mt-1 text-sm text-slate-600">Login, password, and alerts. Profile details stay on your Profile page.</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible" aria-label="Settings">
          {SECTIONS.map((item) => (
            <NavLink
              key={item.id}
              to={`/candidate/settings?section=${item.id}`}
              className={cn(
                'flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-sm font-medium whitespace-nowrap',
                section === item.id
                  ? 'bg-slate-100 text-navy-950'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-navy-950',
              )}
            >
              <item.icon className="h-4 w-4 shrink-0" aria-hidden />
              {item.label}
            </NavLink>
          ))}
          <NavLink
            to="/candidate/feedback"
            className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-navy-950"
          >
            <HelpCircle className="h-4 w-4 shrink-0" aria-hidden />
            Feedback
          </NavLink>
          <NavLink
            to="/candidate/profile"
            className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-navy-950"
          >
            <UserRound className="h-4 w-4 shrink-0" aria-hidden />
            Edit profile
          </NavLink>
        </nav>

        <div className="min-w-0">
          {section === 'security' ? (
            <div className="space-y-6">
              <Card className="overflow-hidden">
                <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
                  <h2 className="text-lg font-semibold text-navy-950">Login & Security</h2>
                </div>
                <dl className="divide-y divide-slate-100">
                  <div className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <div>
                      <dt className="text-sm font-semibold text-navy-950">Email</dt>
                      <dd className="mt-1 text-sm text-slate-600">{account?.email || 'No email on this account'}</dd>
                    </div>
                  </div>
                  <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <div>
                      <dt className="text-sm font-semibold text-navy-950">Password</dt>
                      <dd className="mt-1 text-sm text-slate-600">Send a reset link to your email.</dd>
                    </div>
                    <Button variant="outline" size="sm" disabled={resetBusy || !account?.email} onClick={() => void resetPassword()}>
                      {resetBusy ? 'Sending…' : 'Reset password'}
                    </Button>
                  </div>
                </dl>
              </Card>

              <Card className="overflow-hidden border-rose-200/80">
                <div className="border-b border-rose-100 bg-rose-50/60 px-5 py-4 sm:px-6">
                  <h2 className="flex items-center gap-2 text-base font-semibold text-navy-950">
                    <Trash2 className="h-4 w-4 text-rose-600" aria-hidden />
                    Delete my account
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Permanently delete this candidate account and associated data. Type DELETE to confirm.
                  </p>
                </div>
                <div className="px-5 py-4 sm:px-6">
                  <FieldLabel htmlFor="delete-confirm">Confirmation</FieldLabel>
                  <div className="mt-0 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <TextInput
                      id="delete-confirm"
                      aria-label="Type DELETE to confirm account deletion"
                      value={deletePhrase}
                      onChange={(event) => setDeletePhrase(event.target.value)}
                      placeholder="Type DELETE here"
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                    <Button
                      variant="danger"
                      className="sm:w-auto"
                      disabled={!accountDeletionConfirmed(deletePhrase) || deleting}
                      onClick={() => void deleteAccount()}
                    >
                      {deleting ? 'Deleting…' : 'Delete my account'}
                    </Button>
                  </div>
                  {deleteError ? <p className="mt-2 text-sm text-red-700">{deleteError}</p> : null}
                </div>
              </Card>
            </div>
          ) : (
            <NotificationPreferencesCard className="mt-0" />
          )}
        </div>
      </div>
    </div>
  )
}
