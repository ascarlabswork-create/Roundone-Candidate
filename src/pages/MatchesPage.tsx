import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FindNoResults } from '../components/matching/FindNoResults.tsx'
import { SkillMatchCard, SkillMatchCardSkeleton } from '../components/interviewer/SkillMatchCard.tsx'
import { Button } from '../components/ui/Button.tsx'
import { EmptyState, ErrorState } from '../components/ui/primitives.tsx'
import { useAsync } from '../lib/useAsync.ts'
import { candidateDisplayTimezone } from '../lib/candidateTimezone.ts'
import { recommendMatchedInterviewers } from '../matching/index.ts'
import { alternativeDates } from '../matching/findAlternatives.ts'
import {
  loadFindAlternatives,
  matchedSkillsOf,
  resolveFindResults,
  type FindAlternatives,
  type FindResults,
} from '../matching/findAlternativesLive.ts'
import { isCanonicalSkillDuplicate } from '../matching/skills.ts'
import { useMatching } from '../state/matching.tsx'
import { useSession } from '../state/session.tsx'

export function MatchesPage() {
  const { preferences, setPreferences } = useMatching()
  const { account } = useSession()
  const [retryNonce, setRetryNonce] = useState(0)
  const [results, setResults] = useState<FindResults | null>(null)
  const [alternatives, setAlternatives] = useState<FindAlternatives | 'loading' | null>(null)
  const displayTimezone = candidateDisplayTimezone(account?.profile.timezone)
  const ready = Boolean(preferences)
  const state = useAsync(
    () => (preferences ? recommendMatchedInterviewers(preferences, displayTimezone) : Promise.resolve([])),
    [JSON.stringify(preferences), displayTimezone, retryNonce],
  )
  const searchedSkills = useMemo(
    () => state.data?.[0]?.candidateSkills ?? preferences?.skills ?? [],
    [state.data, preferences],
  )

  useEffect(() => {
    if (state.status === 'loading') {
      setResults(null)
      setAlternatives(null)
      return
    }
    if (state.status !== 'success' || !preferences) return

    // Wait for live slots — do not flash skill-only cards that cannot be booked.
    setResults(null)
    setAlternatives(null)
    let cancelled = false
    void resolveFindResults(state.data ?? [], preferences, displayTimezone).then((next) => {
      if (cancelled) return
      setResults(next)
      if (next.outcome.kind === 'bookable') return
      setAlternatives('loading')
      void loadFindAlternatives({
        selected: searchedSkills,
        matched: matchedSkillsOf(state.data ?? []),
        prefs: preferences,
        displayTimezone,
      }).then((found) => {
        if (!cancelled) setAlternatives(found)
      })
    })
    return () => {
      cancelled = true
    }
  }, [state, preferences, displayTimezone, searchedSkills])

  const dates = useMemo(
    () => (results ? alternativeDates(results.checks, displayTimezone) : []),
    [results, displayTimezone],
  )

  function updateSearch(patch: Partial<NonNullable<typeof preferences>>) {
    if (!preferences) return
    setPreferences({ ...preferences, ...patch })
  }

  function addSkill(skill: string) {
    if (!preferences) return
    const current = preferences.skills.length > 0 ? preferences.skills : searchedSkills
    if (isCanonicalSkillDuplicate(current, skill)) return
    updateSearch({ skills: [...current, skill] })
  }

  const bookable = results?.bookable ?? null
  const uncheckedCount = results?.outcome.kind === 'bookable' ? results.outcome.uncheckedCount : 0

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

      {ready && !results && state.status !== 'error' ? (
        <div className="mt-4 space-y-3">
          <SkillMatchCardSkeleton />
          <SkillMatchCardSkeleton />
        </div>
      ) : null}

      {ready && state.status === 'error' ? (
        <div className="mt-5" data-outcome="search_error">
          <ErrorState
            title="Couldn't search interviewers"
            body={`${state.error || 'The skill search failed.'} Your skills were not the problem — please try again.`}
            onRetry={() => setRetryNonce((value) => value + 1)}
          />
        </div>
      ) : null}

      {ready && results && results.outcome.kind !== 'bookable' ? (
        <FindNoResults
          outcome={results.outcome}
          skills={searchedSkills}
          hasDateRange={Boolean(preferences?.preferredDate)}
          dates={dates}
          alternatives={alternatives}
          onUseDate={(date) => updateSearch({ preferredDate: date, preferredDateEnd: date })}
          onClearDates={() => updateSearch({ preferredDate: '', preferredDateEnd: '' })}
          onAddSkill={addSkill}
          onRetry={() => setRetryNonce((value) => value + 1)}
        />
      ) : null}

      {ready && bookable && bookable.length > 0 ? (
        <div className="mt-4 space-y-3">
          {uncheckedCount > 0 ? (
            <p className="text-sm text-amber-800">
              We couldn't load {uncheckedCount === 1 ? '1 calendar' : `${uncheckedCount} calendars`}, so there may be
              more open interviewers.{' '}
              <button type="button" className="font-medium underline" onClick={() => setRetryNonce((value) => value + 1)}>
                Try again
              </button>
            </p>
          ) : null}
          {bookable.map(({ interviewer, match, booking }) => (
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
