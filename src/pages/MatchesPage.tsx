import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { SkillMatchCard, SkillMatchCardSkeleton } from '../components/interviewer/SkillMatchCard.tsx'
import { Button } from '../components/ui/Button.tsx'
import { EmptyState, ErrorState } from '../components/ui/primitives.tsx'
import { useAsync } from '../lib/useAsync.ts'
import { candidateDisplayTimezone } from '../lib/candidateTimezone.ts'
import { enrichRecommendedBooking, recommendMatchedInterviewers, type RecommendedMatch } from '../matching/index.ts'
import { useMatching } from '../state/matching.tsx'
import { useSession } from '../state/session.tsx'

export function MatchesPage() {
  const { preferences } = useMatching()
  const { account } = useSession()
  const [retryNonce, setRetryNonce] = useState(0)
  const [matches, setMatches] = useState<RecommendedMatch[] | null>(null)
  const displayTimezone = candidateDisplayTimezone(account?.profile.timezone)
  const ready = Boolean(preferences)
  const state = useAsync(
    () => (preferences ? recommendMatchedInterviewers(preferences, displayTimezone) : Promise.resolve([])),
    [JSON.stringify(preferences), displayTimezone, retryNonce],
  )

  useEffect(() => {
    if (state.status === 'loading' && !state.data) {
      setMatches(null)
      return
    }
    if (state.status !== 'success') return

    const skillMatches = state.data
    if (!preferences || skillMatches.length === 0) {
      setMatches(skillMatches)
      return
    }

    // Wait for live slots — do not flash skill-only cards that cannot be booked.
    setMatches(null)
    let cancelled = false
    void enrichRecommendedBooking(skillMatches, preferences, displayTimezone).then((next) => {
      if (!cancelled) setMatches(next)
    })
    return () => {
      cancelled = true
    }
  }, [state, preferences, displayTimezone])

  const visible = matches

  return (
    <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gradient-brand">Recommended for you</p>
          <h1 className="text-xl font-semibold tracking-tight text-navy-950 sm:text-2xl">Best matches for your skills</h1>
          <p className="mt-0.5 text-sm text-slate-600">Ranked by skill overlap</p>
        </div>
        <Link to="/candidate/find">
          <Button variant="outline" size="sm">
            Edit goal
          </Button>
        </Link>
      </div>

      {!ready ? (
        <div className="mt-5">
          <EmptyState
            title="Tell us what you are preparing for"
            body="Add the skills you want to practice so we can rank interviewers by skill overlap."
            action={
              <Link to="/candidate/find">
                <Button>Find My Interviewer</Button>
              </Link>
            }
          />
        </div>
      ) : null}

      {ready && !visible && state.status !== 'error' ? (
        <div className="mt-4 space-y-3">
          <SkillMatchCardSkeleton />
          <SkillMatchCardSkeleton />
        </div>
      ) : null}

      {ready && state.status === 'error' && !visible ? (
        <div className="mt-5">
          <ErrorState
            title="Couldn't load skill matches"
            body={state.error || "Couldn't load skill matches. Please try again."}
            onRetry={() => setRetryNonce((value) => value + 1)}
          />
        </div>
      ) : null}

      {ready && visible && visible.length === 0 ? (
        <div className="mt-5">
          <EmptyState
            title="No bookable skill matches yet"
            body="We couldn't find interviewers who share your skills and have open booking times right now."
            action={
              <Link to="/candidate/find">
                <Button>Edit skills</Button>
              </Link>
            }
          />
        </div>
      ) : null}

      {ready && visible && visible.length > 0 ? (
        <div className="mt-4 space-y-3">
          {visible.map(({ interviewer, match, booking }) => (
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
