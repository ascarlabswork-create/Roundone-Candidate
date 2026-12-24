import { Search, SlidersHorizontal } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useBodyScrollLock } from '../lib/bodyScrollLock.ts'
import { Link, useSearchParams } from 'react-router-dom'
import { COMPARE_MAX, ComparePanel } from '../components/interviewer/ComparePanel.tsx'
import { FilterPanel } from '../components/interviewer/FilterPanel.tsx'
import { InterviewerCard, InterviewerCardSkeleton } from '../components/interviewer/InterviewerCard.tsx'
import { Button } from '../components/ui/Button.tsx'
import { EmptyState, ErrorState, SelectInput, TextInput } from '../components/ui/primitives.tsx'
import { SORT_OPTIONS, type SortOption } from '../data/catalogs.ts'
import { candidateDisplayTimezone } from '../lib/candidateTimezone.ts'
import { useAsync } from '../lib/useAsync.ts'
import { filterInterviewersForCandidateBrowse } from '../matching/browseFilter.ts'
import { resolveMatchingCandidateSkills } from '../matching/candidateSkills.ts'
import { loadMatchingCatalog } from '../matching/catalog.ts'
import { hasMatchingSkills, looksLikeNaturalLanguage, scoreInterviewer } from '../matching/index.ts'
import { FindNoResults } from '../components/matching/FindNoResults.tsx'
import { alternativeDates, classifyFindOutcome, type AvailabilityCheck } from '../matching/findAlternatives.ts'
import {
  loadFindAlternatives,
  type FindAlternatives,
  type MatchedInterviewerSkills,
} from '../matching/findAlternativesLive.ts'
import { inspectAvailabilityFor } from '../matching/liveAvailability.ts'
import { skillsMatch } from '../matching/skillCanonical.ts'
import { isCanonicalSkillDuplicate } from '../matching/skills.ts'
import { getOwnInterviewerProfileId } from '../services/ownInterviewer.ts'
import { emptyPreferences, useMatching } from '../state/matching.tsx'
import { useSession } from '../state/session.tsx'
import { useToast } from '../state/toast.tsx'
import type { Interviewer, InterviewerFilters, MatchingPreferences } from '../types.ts'

const defaultFilters: InterviewerFilters = {
  query: '',
  interviewTypes: [],
  candidateLevels: [],
  targetRoles: [],
  companies: [],
  experience: '',
  skills: [],
  price: '',
  rating: '',
  availability: '',
  languages: [],
  verifiedOnly: false,
  onlineOnly: false,
  sort: 'best-match',
}

function filtersFromParams(params: URLSearchParams): InterviewerFilters {
  return {
    ...defaultFilters,
    query: params.get('q') ?? '',
    interviewTypes: [],
    candidateLevels: [],
    targetRoles: [],
    companies: params.getAll('companies'),
    experience: params.get('experience') ?? '',
    skills: params.getAll('skills'),
    price: params.get('price') ?? '',
    rating: params.get('rating') ?? '',
    availability: params.get('availability') ?? '',
    languages: params.getAll('languages'),
    verifiedOnly: params.get('verified') === '1',
    onlineOnly: params.get('online') === '1',
    sort: (params.get('sort') as SortOption) || 'best-match',
  }
}

function filtersToParams(filters: InterviewerFilters) {
  const params = new URLSearchParams()
  if (filters.query) params.set('q', filters.query)
  filters.companies.forEach((item) => params.append('companies', item))
  filters.skills.forEach((item) => params.append('skills', item))
  filters.languages.forEach((item) => params.append('languages', item))
  if (filters.experience) params.set('experience', filters.experience)
  if (filters.price) params.set('price', filters.price)
  if (filters.rating) params.set('rating', filters.rating)
  if (filters.availability) params.set('availability', filters.availability)
  if (filters.verifiedOnly) params.set('verified', '1')
  if (filters.onlineOnly) params.set('online', '1')
  if (filters.sort !== 'best-match') params.set('sort', filters.sort)
  return params
}

function sortInterviewers(
  people: Interviewer[],
  sort: SortOption,
  matchById: Map<string, number>,
) {
  const copy = [...people]
  copy.sort((a, b) => {
    if (sort === 'highest-rated') return b.rating - a.rating
    if (sort === 'most-experienced') return b.experienceYears - a.experienceYears
    if (sort === 'lowest-price') return a.price - b.price
    if (sort === 'earliest') {
      // Live bookable times are selected on the booking page; keep stable secondary sort.
      return b.rating - a.rating || a.name.localeCompare(b.name)
    }
    const aMatch = matchById.get(a.id) ?? 0
    const bMatch = matchById.get(b.id) ?? 0
    if (sort === 'recommended') {
      return bMatch * 0.7 + b.rating * 6 - (aMatch * 0.7 + a.rating * 6)
    }
    return bMatch - aMatch || b.rating - a.rating
  })
  return copy
}

type BrowseCatalog = {
  people: Interviewer[]
  candidateSkills: string[]
  /** Skill matches before the open-slot filter, with each calendar result. */
  matched: MatchedInterviewerSkills[]
  checks: AvailabilityCheck[]
}

function hasExtraFilters(filters: InterviewerFilters) {
  return Boolean(
    filters.query ||
      filters.companies.length ||
      filters.languages.length ||
      filters.experience ||
      filters.price ||
      filters.rating ||
      filters.availability ||
      filters.verifiedOnly ||
      filters.onlineOnly,
  )
}

export function SearchPage() {
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => filtersFromParams(params), [params])
  const { preferences, setPreferences } = useMatching()
  const { account } = useSession()
  const { pushToast } = useToast()
  const displayTimezone = candidateDisplayTimezone(account?.profile.timezone)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [compared, setCompared] = useState<Interviewer[]>([])

  useBodyScrollLock(drawerOpen)

  const sessionSkillsKey = JSON.stringify(preferences?.skills ?? [])
  const preferredRangeKey = `${preferences?.preferredDate ?? ''}|${preferences?.preferredDateEnd ?? ''}`
  const [retryNonce, setRetryNonce] = useState(0)
  const state = useAsync(async (): Promise<BrowseCatalog> => {
    const sessionSkills = filters.skills.length > 0 ? filters.skills : (preferences?.skills ?? [])
    const candidateSkills = await resolveMatchingCandidateSkills(sessionSkills)
    if (candidateSkills.length === 0) {
      return { people: [], candidateSkills, matched: [], checks: [] }
    }
    const [catalog, ownInterviewerId] = await Promise.all([
      loadMatchingCatalog(),
      getOwnInterviewerProfileId().catch(() => null),
    ])
    const withoutSelf = ownInterviewerId
      ? catalog.filter((person) => person.id !== ownInterviewerId)
      : catalog
    const skillMatched = filterInterviewersForCandidateBrowse(withoutSelf, candidateSkills, filters)
    const prefsForSlots: MatchingPreferences = {
      ...(preferences ?? emptyPreferences),
      skills: candidateSkills,
    }
    const checks = await inspectAvailabilityFor(skillMatched, prefsForSlots, displayTimezone)
    return {
      people: skillMatched.filter((_, index) => checks[index]?.readiness === 'ready'),
      candidateSkills,
      matched: skillMatched.map((person) => ({
        interviewerId: person.id,
        skills: person.skills,
        matchedSkills: person.skills.filter((skill) => candidateSkills.some((wanted) => skillsMatch(wanted, skill))),
      })),
      checks,
    }
  }, [params.toString(), sessionSkillsKey, preferredRangeKey, displayTimezone, retryNonce])

  const outcome = state.status === 'success' ? classifyFindOutcome(state.data.checks) : null
  const showAlternatives =
    state.status === 'success' && state.data.candidateSkills.length > 0 && state.data.people.length === 0
  const dates = useMemo(
    () => (state.status === 'success' ? alternativeDates(state.data.checks, displayTimezone) : []),
    [state, displayTimezone],
  )
  const [alternatives, setAlternatives] = useState<FindAlternatives | 'loading' | null>(null)
  useEffect(() => {
    if (!showAlternatives || state.status !== 'success') {
      setAlternatives(null)
      return
    }
    let cancelled = false
    setAlternatives('loading')
    void loadFindAlternatives({
      selected: state.data.candidateSkills,
      matched: state.data.matched,
      prefs: { ...(preferences ?? emptyPreferences), skills: state.data.candidateSkills },
      displayTimezone,
    }).then((found) => {
      if (!cancelled) setAlternatives(found)
    })
    return () => {
      cancelled = true
    }
  }, [showAlternatives, state, preferences, displayTimezone])

  const scorePrefs = useMemo<MatchingPreferences | null>(() => {
    if (state.status !== 'success' || state.data.candidateSkills.length === 0) return null
    return {
      ...(preferences ?? emptyPreferences),
      skills: state.data.candidateSkills,
    }
  }, [preferences, state])

  const matchById = useMemo(() => {
    const map = new Map<string, number>()
    if (!scorePrefs || !hasMatchingSkills(scorePrefs)) return map
    const people = state.status === 'success' ? state.data.people : []
    const extra = compared.filter((person) => !people.some((item) => item.id === person.id))
    for (const person of [...people, ...extra]) {
      map.set(person.id, scoreInterviewer(person, scorePrefs).score)
    }
    return map
  }, [scorePrefs, state, compared])

  const visible = state.status === 'success' ? sortInterviewers(state.data.people, filters.sort, matchById) : []
  const compareIds = compared.map((person) => person.id)
  const needsSkills = state.status === 'success' && state.data.candidateSkills.length === 0

  function updateFilters(next: InterviewerFilters) {
    setParams(filtersToParams(next), { replace: true, preventScrollReset: true })
  }

  function toggleCompare(person: Interviewer) {
    setCompared((current) => {
      if (current.some((item) => item.id === person.id)) {
        return current.filter((item) => item.id !== person.id)
      }
      if (current.length >= COMPARE_MAX) {
        pushToast('You can compare up to 3 interviewers')
        return current
      }
      return [...current, person]
    })
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <TextInput
            className="pl-9"
            placeholder="Search interviewers, skills, companies..."
            value={filters.query}
            onChange={(event) => updateFilters({ ...filters, query: event.target.value })}
          />
        </div>
        {looksLikeNaturalLanguage(filters.query) ? (
          <Link to={`/candidate/find?q=${encodeURIComponent(filters.query)}`} className="text-sm font-medium text-coral-700">
            Find matches from this description
          </Link>
        ) : null}
        <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={filters.onlineOnly}
            onChange={(event) => updateFilters({ ...filters, onlineOnly: event.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-navy-950"
          />
          Online
        </label>
        <div className="flex gap-2">
          <SelectInput
            value={filters.sort}
            onChange={(event) => updateFilters({ ...filters, sort: event.target.value as SortOption })}
            aria-label="Sort"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </SelectInput>
          <Button variant="outline" className="lg:hidden" onClick={() => setDrawerOpen(true)}>
            <SlidersHorizontal className="h-4 w-4" />
            Filters
          </Button>
        </div>
      </div>

      {state.status === 'success' && state.data.candidateSkills.length > 0 ? (
        <p className="mt-4 text-sm text-slate-600">
          Showing interviewers who share your skills and have an open bookable time
          {state.data.candidateSkills.slice(0, 6).length > 0
            ? `: ${state.data.candidateSkills.slice(0, 6).join(', ')}${state.data.candidateSkills.length > 6 ? '…' : ''}`
            : ''}
          . Zero-overlap profiles stay hidden.
        </p>
      ) : null}

      <div className="mt-6 grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="hidden lg:block">
          <div className="sticky top-24 rounded-2xl border border-black/[0.06] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <FilterPanel
              filters={filters}
              onChange={updateFilters}
              onClear={() =>
                setParams(
                  filtersToParams({
                    ...defaultFilters,
                    skills: state.status === 'success' ? state.data.candidateSkills : filters.skills,
                  }),
                  { replace: true, preventScrollReset: true },
                )
              }
            />
          </div>
        </div>

        <div
          className={
            compared.length === 0
              ? 'space-y-4 pb-8'
              : compared.length === 1
                ? 'space-y-4 pb-28'
                : 'space-y-4 pb-[min(70vh,40rem)]'
          }
        >
          {state.status === 'loading' ? (
            <>
              <InterviewerCardSkeleton />
              <InterviewerCardSkeleton />
              <InterviewerCardSkeleton />
            </>
          ) : null}
          {state.status === 'error' ? (
            <div data-outcome="search_error">
              <ErrorState
                title="Couldn't load interviewers"
                body={`${state.error || 'The interviewer search failed.'} Your skills were not the problem — please try again.`}
                onRetry={() => setRetryNonce((value) => value + 1)}
              />
            </div>
          ) : null}
          {needsSkills ? (
            <EmptyState
              title="Add skills to browse interviewers"
              body="Browse only shows interviewers who overlap with your skills — not the full directory."
              action={
                <Link to="/candidate/find">
                  <Button>Add skills on Find</Button>
                </Link>
              }
            />
          ) : null}
          {state.status === 'success' && !needsSkills && visible.length === 0 && outcome && outcome.kind !== 'bookable' ? (
            <FindNoResults
              outcome={outcome}
              skills={state.data.candidateSkills}
              hasDateRange={Boolean(preferences?.preferredDate)}
              dates={dates}
              alternatives={alternatives}
              note={hasExtraFilters(filters) ? 'Your extra filters may be hiding interviewers — clear them to see everyone who matches.' : undefined}
              extraAction={
                hasExtraFilters(filters) ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setParams(filtersToParams({ ...defaultFilters, skills: state.data.candidateSkills }), {
                        replace: true,
                        preventScrollReset: true,
                      })
                    }
                  >
                    Clear extra filters
                  </Button>
                ) : null
              }
              onUseDate={(date) =>
                setPreferences({ ...(preferences ?? emptyPreferences), preferredDate: date, preferredDateEnd: date })
              }
              onClearDates={() =>
                setPreferences({ ...(preferences ?? emptyPreferences), preferredDate: '', preferredDateEnd: '' })
              }
              onAddSkill={(skill) => {
                if (isCanonicalSkillDuplicate(state.data.candidateSkills, skill)) return
                updateFilters({ ...filters, skills: [...state.data.candidateSkills, skill] })
              }}
              onRetry={() => setRetryNonce((value) => value + 1)}
            />
          ) : null}
          {visible.map((person) => (
            <InterviewerCard
              key={person.id}
              interviewer={person}
              matchScore={matchById.get(person.id)}
              selected={compareIds.includes(person.id)}
              compareFull={compared.length >= COMPARE_MAX}
              onToggleCompare={() => toggleCompare(person)}
            />
          ))}
        </div>
      </div>

      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-navy-950/40"
            aria-label="Close filters"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-[min(100%,24rem)] overflow-auto bg-white p-5 shadow-xl">
            <FilterPanel
              filters={filters}
              onChange={updateFilters}
              onClear={() =>
                setParams(
                  filtersToParams({
                    ...defaultFilters,
                    skills: state.status === 'success' ? state.data.candidateSkills : filters.skills,
                  }),
                  { replace: true, preventScrollReset: true },
                )
              }
            />
            <Button className="mt-6" fullWidth onClick={() => setDrawerOpen(false)}>
              Show results
            </Button>
          </div>
        </div>
      ) : null}

      <ComparePanel
        interviewers={compared}
        matchById={matchById}
        onRemove={(id) => setCompared((current) => current.filter((person) => person.id !== id))}
        onClear={() => setCompared([])}
      />
    </div>
  )
}
