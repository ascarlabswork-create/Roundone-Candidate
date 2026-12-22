import { ArrowRight, CalendarDays, ClipboardCheck, Sparkles, Target } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { cn } from '../../lib/cn.ts'
import { Link } from 'react-router-dom'
import { CandidateFeedbackAction } from '../interviews/CandidateFeedbackAction.tsx'
import { CandidateReviewAction } from '../interviews/CandidateReviewAction.tsx'
import { SkillMatchCard, SkillMatchCardSkeleton } from '../interviewer/SkillMatchCard.tsx'
import { Button } from '../ui/Button.tsx'
import { Card, EmptyState, ErrorState, Skeleton } from '../ui/primitives.tsx'
import { formatBookingTime, formatCivilDateWithYear, isoDateInZone } from '../../availability/index.ts'
import { candidateDisplayTimezone } from '../../lib/candidateTimezone.ts'
import { useAsync } from '../../lib/useAsync.ts'
import { enrichRecommendedBooking, recommendMatchedInterviewers } from '../../matching/index.ts'
import { getCandidateDashboard, type CandidateDashboard } from '../../services/candidateDashboard.ts'
import { interviewStatusLabel } from '../../services/interviewSessions.ts'
import {
  formatPracticeDate,
  formatPracticeScore,
  getPracticeProgress,
} from '../../services/practiceProgress.ts'
import { emptyPreferences } from '../../state/matching.tsx'
import { useNotifications } from '../../state/notifications.tsx'
import { useSession } from '../../state/session.tsx'

const metricTones = [
  'from-coral-500 to-sky-500',
  'from-violet-500 to-coral-500',
  'from-mint-500 to-sky-500',
  'from-amber-500 to-rose-500',
] as const

function Metric({ label, value, tone }: { label: string; value: number | null; tone: (typeof metricTones)[number] }) {
  return (
    <Card className="overflow-hidden p-0">
      <div className={cn('h-0.5 bg-gradient-to-r', tone)} />
      <div className="px-3 py-2.5">
        <p className="text-[11px] font-medium text-slate-500">{label}</p>
        <p className="mt-1 text-lg font-semibold tracking-tight text-navy-950">{value == null ? '—' : value}</p>
      </div>
    </Card>
  )
}

function DashboardSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-24 rounded-2xl" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
      </div>
      <Skeleton className="h-32 rounded-2xl" />
    </div>
  )
}

function ProfilePrompt({ missing }: { missing: string[] }) {
  if (missing.length === 0) return null

  return (
    <Card className="p-5">
      <p className="text-xs font-medium text-coral-700">Profile</p>
      <h2 className="mt-2 font-semibold text-navy-950">Complete your profile</h2>
      <p className="mt-1 text-sm text-slate-600">Add {missing.join(', ')} so matches can use your real preferences.</p>
      <Link to="/candidate/profile" className="mt-3 inline-block">
        <Button size="sm">Complete your profile</Button>
      </Link>
    </Card>
  )
}

function Shortcut({
  to,
  icon,
  title,
  body,
}: {
  to: string
  icon: ReactNode
  title: string
  body: string
}) {
  return (
    <Link
      to={to}
      className="group flex min-h-11 flex-col rounded-xl border border-black/[0.06] bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:border-violet-200 hover:shadow-md hover:shadow-violet-100"
    >
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-coral-100 to-violet-100 text-violet-700">
        {icon}
      </span>
      <span className="mt-2 flex items-center gap-1 text-sm font-semibold text-navy-950">
        {title}
        <ArrowRight className="h-3.5 w-3.5 opacity-0 transition group-hover:opacity-100" />
      </span>
      <span className="mt-0.5 text-xs leading-5 text-slate-600">{body}</span>
    </Link>
  )
}

function RecentInterviewRow({ dashboard }: { dashboard: CandidateDashboard }) {
  if (dashboard.recentCompleted.length === 0) {
    return (
      <EmptyState title="You haven't completed an interview yet." body="Finished interviews and feedback will show up here." />
    )
  }

  return (
    <ul className="space-y-3">
      {dashboard.recentCompleted.map((item) => {
        const zone = item.displayTimezone
        return (
          <li key={item.id} className="rounded-xl border border-black/[0.06] bg-paper p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="font-semibold text-navy-950">{item.serviceName}</p>
                <p className="mt-1 text-sm text-slate-600">{item.interviewerName}</p>
                <p className="mt-1 text-sm text-slate-500">
                  {formatCivilDateWithYear(isoDateInZone(new Date(item.startsAtUtc), zone))} · {formatBookingTime(item.startsAtUtc, zone)}
                </p>
                <p className="mt-1 text-xs font-medium text-emerald-700">{interviewStatusLabel(item.status)}</p>
              </div>
              <div className="flex flex-col gap-2 sm:items-end">
                <CandidateFeedbackAction bookingId={item.id} status={item.status} hasFeedback={item.hasFeedback} />
                <CandidateReviewAction bookingId={item.id} status={item.status} hasReview={item.hasReview} />
                <Link to={`/candidate/interview/${item.id}`} className="text-sm font-medium text-coral-700">
                  JobRound feedback
                </Link>
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function AvailableMatches({ timezone, userId }: { timezone: string; userId: string | undefined }) {
  const [retryNonce, setRetryNonce] = useState(0)
  // Empty preferences → matching falls back to the candidate's saved + resume skills,
  // and no date filter means "any open slot". Only bookable interviewers are shown.
  const state = useAsync(async () => {
    const skillMatches = await recommendMatchedInterviewers(emptyPreferences, timezone)
    return enrichRecommendedBooking(skillMatches, emptyPreferences, timezone)
  }, [userId, timezone, retryNonce])

  return (
    <div>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-coral-700">Available now</p>
          <h2 className="mt-1 text-lg font-semibold text-navy-950">Interviewers for your skills</h2>
        </div>
        <Link to="/candidate/matches" className="text-sm font-semibold text-coral-700">
          View all
        </Link>
      </div>

      {state.status === 'loading' ? (
        <div className="space-y-4">
          <SkillMatchCardSkeleton />
          <SkillMatchCardSkeleton />
        </div>
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title="Couldn't load interviewer matches"
          body={state.error || 'Please try again.'}
          onRetry={() => setRetryNonce((value) => value + 1)}
        />
      ) : null}

      {state.status === 'success' && state.data.length === 0 ? (
        <EmptyState
          title="No available interviewers yet"
          body="No interviewers who share your skills have open booking times right now. Try again later or add more skills to widen matches."
          action={
            <Link to="/candidate/find">
              <Button>Find an Interviewer</Button>
            </Link>
          }
        />
      ) : null}

      {state.status === 'success' && state.data.length > 0 ? (
        <div className="space-y-4">
          {state.data.slice(0, 3).map(({ interviewer, match, booking }) => (
            <SkillMatchCard
              key={interviewer.id}
              interviewer={interviewer}
              skillMatch={match.skillMatch}
              booking={booking}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}

function PracticeDashboardCard({ userId }: { userId: string | undefined }) {
  const [retryNonce, setRetryNonce] = useState(0)
  const state = useAsync(() => getPracticeProgress(), [userId, retryNonce])

  return (
    <Card className="h-full p-6">
      <p className="text-xs font-medium text-coral-700">Practice log</p>
      <h2 className="mt-2 font-semibold text-navy-950">AI Practice</h2>
      {state.status === 'loading' ? <Skeleton className="mt-3 h-12 w-48" /> : null}
      {state.status === 'error' ? (
        <div className="mt-2">
          <p className="text-sm text-slate-600">Unable to load practice progress.</p>
          <button type="button" className="mt-1 text-sm font-medium text-coral-700" onClick={() => setRetryNonce((value) => value + 1)}>
            Try again
          </button>
        </div>
      ) : null}
      {state.status === 'success' && state.data.sessionCount === 0 ? (
        <p className="mt-2 text-sm text-slate-600">You haven&apos;t completed an AI practice session yet.</p>
      ) : null}
      {state.status === 'success' && state.data.sessionCount > 0 ? (
        <>
          <p className="mt-2 text-sm text-slate-600">
            {state.data.sessionCount} session{state.data.sessionCount === 1 ? '' : 's'} · Average{' '}
            {formatPracticeScore(state.data.averageScore)}
          </p>
          {state.data.latest ? (
            <div className="mt-3 rounded-xl bg-paper p-3">
              <p className="text-xs font-medium text-slate-500">Recent practice</p>
              <p className="mt-1 text-sm font-medium text-navy-950">
                {state.data.latest.targetRole} · {state.data.latest.interviewType}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {formatPracticeScore(state.data.latest.averageScore)} · {formatPracticeDate(state.data.latest.completedAt)}
              </p>
            </div>
          ) : null}
        </>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to="/candidate/practice/history">
          <Button size="sm" variant="outline">
            View Progress
          </Button>
        </Link>
        {state.status === 'success' && state.data.latest ? (
          <Link to={`/candidate/practice/history/${state.data.latest.id}`}>
            <Button size="sm" variant="outline">
              View Practice
            </Button>
          </Link>
        ) : null}
      </div>
    </Card>
  )
}

export function CandidateDashboard() {
  const { account } = useSession()
  const { unreadCount } = useNotifications()
  const [retryNonce, setRetryNonce] = useState(0)
  const state = useAsync(() => getCandidateDashboard(), [account?.userId, retryNonce])
  const unreadBadge = unreadCount != null && unreadCount > 0 ? (unreadCount > 99 ? '99+' : String(unreadCount)) : null
  const firstName = account?.profile.full_name?.trim().split(/\s+/)[0]
  const displayTimezone = candidateDisplayTimezone(account?.profile.timezone)

  return (
    <section className="pb-8">
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-5 sm:px-6">
        <Card className="overflow-hidden border-0 bg-gradient-to-br from-navy-950 via-[#1e40af] to-violet-700 p-0 text-white shadow-md shadow-violet-900/15">
          <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-200">Dashboard</p>
              <h1 className="mt-1 text-lg font-semibold tracking-tight sm:text-xl">
                {firstName ? `Welcome back, ${firstName}` : 'Your jobround.ai overview'}
              </h1>
              <p className="mt-1 max-w-xl text-xs leading-5 text-blue-100 sm:text-sm">
                Your next interview, practice score, and anything that needs attention — in one place.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/candidate/find">
                <Button size="sm" className="shadow-lg">Find My Interviewer</Button>
              </Link>
              <Link to="/candidate/practice/mock?fresh=1">
                <Button size="sm" variant="outline" className="border-white/30 bg-white/10 text-white hover:bg-white/20">
                  Start AI Interview
                </Button>
              </Link>
            </div>
          </div>
        </Card>
        {state.status === 'success' ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Metric label="Interviews completed" value={state.data.counts.completed} tone={metricTones[0]} />
            <Metric label="Upcoming interviews" value={state.data.counts.upcoming} tone={metricTones[1]} />
            <Metric label="Feedback received" value={state.data.counts.feedbackReceived} tone={metricTones[2]} />
            <Metric label="Reviews submitted" value={state.data.counts.reviewsSubmitted} tone={metricTones[3]} />
          </div>
        ) : null}

        {state.status === 'loading' ? <DashboardSkeleton /> : null}
        {state.status === 'error' ? (
          <ErrorState title="Unable to load your dashboard" body={state.error} onRetry={() => setRetryNonce((value) => value + 1)} />
        ) : null}

        {state.status === 'success' ? (
          <>
            {state.data.pendingActions.length > 0 ? (
              <Card className="p-6">
                <p className="text-xs font-medium text-coral-700">Needs attention</p>
                <h2 className="mt-2 text-lg font-semibold text-navy-950">Finish these before the next round</h2>
                <ul className="mt-4 space-y-3">
                  {state.data.pendingActions.map((action) => (
                    <li
                      key={action.id}
                      className="flex flex-col gap-3 rounded-xl border border-black/[0.06] bg-paper p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="text-sm font-semibold text-navy-950">{action.title}</p>
                        <p className="mt-1 text-sm text-slate-600">{action.body}</p>
                      </div>
                      <Link to={action.href}>
                        <Button size="sm">{action.cta}</Button>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}

            <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
              <AvailableMatches timezone={displayTimezone} userId={account?.userId} />
              <PracticeDashboardCard userId={account?.userId} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Shortcut
                to="/candidate/find"
                icon={<Target className="h-5 w-5" />}
                title="Find Interviewer"
                body="Match with someone who has run the loop you are practicing."
              />
              <Shortcut
                to="/candidate/practice"
                icon={<Sparkles className="h-5 w-5" />}
                title="AI Practice"
                body="Warm up with generated questions before the live round."
              />
              <Shortcut
                to="/candidate/preparation"
                icon={<ClipboardCheck className="h-5 w-5" />}
                title="AI Prep"
                body="Build a plan from your role, skills, and target company."
              />
              <Shortcut
                to="/candidate/interviews"
                icon={<CalendarDays className="h-5 w-5" />}
                title="My Interviews"
                body="Bookings, scorecards, and reviews in one history."
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card className="p-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-coral-700">History</p>
                    <h2 className="mt-1 font-semibold text-navy-950">Recent interviews</h2>
                  </div>
                  <Link to="/candidate/interviews" className="text-sm font-medium text-coral-700">
                    View all
                  </Link>
                </div>
                <div className="mt-4">
                  <RecentInterviewRow dashboard={state.data} />
                </div>
              </Card>
              <Card className="p-6">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-coral-700">After the round</p>
                <h2 className="mt-1 font-semibold text-navy-950">Feedback & reviews</h2>
                {state.data.counts.feedbackReceived == null ? (
                  <p className="mt-2 text-sm text-slate-600">Feedback summary is unavailable right now.</p>
                ) : state.data.counts.feedbackReceived > 0 ? (
                  <p className="mt-2 text-sm text-slate-600">
                    Feedback received on {state.data.counts.feedbackReceived} interview
                    {state.data.counts.feedbackReceived === 1 ? '' : 's'}.
                    {state.data.recentCompleted.some((item) => item.hasFeedback) ? ' Latest feedback is available.' : ''}
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-slate-600">No feedback available yet.</p>
                )}
                <p className="mt-3 text-sm text-slate-600">
                  Reviews submitted:{' '}
                  {state.data.counts.reviewsSubmitted == null ? 'unavailable' : state.data.counts.reviewsSubmitted}
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Link to="/candidate/find">
                    <Button size="sm">Find an Interviewer</Button>
                  </Link>
                  <Link to="/candidate/interviews">
                    <Button size="sm" variant="outline">
                      View My Interviews
                    </Button>
                  </Link>
                  <Link to="/candidate/notifications">
                    <Button size="sm" variant="outline">
                      View Notifications
                      {unreadBadge ? ` (${unreadBadge})` : ''}
                    </Button>
                  </Link>
                </div>
              </Card>
            </div>

            <ProfilePrompt missing={state.data.missingProfileItems} />
          </>
        ) : null}
      </div>
    </section>
  )
}
