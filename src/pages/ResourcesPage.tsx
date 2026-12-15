import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronDown, Clock3, Search } from 'lucide-react'
import { Button } from '../components/ui/Button.tsx'
import { Card, TextInput } from '../components/ui/primitives.tsx'
import {
  CANDIDATE_RESOURCES,
  filterResources,
  rankResourcesForCandidate,
  type CandidateResource,
  type ResourceKind,
} from '../data/resources.ts'
import { getCandidatePreferencesIfPresent, getCandidateSkills } from '../services/candidateProfile.ts'
import { useSession } from '../state/session.tsx'
import { cn } from '../lib/cn.ts'

const SEARCH_EXAMPLES = ['Python', 'SQL', 'System design', 'Behavioral'] as const

const KIND_FILTERS: Array<{ value: ResourceKind | 'All'; label: string }> = [
  { value: 'All', label: 'All' },
  { value: 'Guide', label: 'Guides' },
  { value: 'Template', label: 'Templates' },
  { value: 'Checklist', label: 'Checklists' },
  { value: 'Drill', label: 'Drills' },
  { value: 'Article', label: 'Articles' },
]

const KIND_CHIP: Record<ResourceKind, string> = {
  Guide: 'bg-sky-50 text-sky-800',
  Template: 'bg-violet-50 text-violet-800',
  Checklist: 'bg-emerald-50 text-emerald-800',
  Drill: 'bg-teal-50 text-teal-800',
  Article: 'bg-indigo-50 text-indigo-800',
}

const OPEN_LABEL: Record<ResourceKind, string> = {
  Guide: 'Open guide',
  Template: 'Open template',
  Checklist: 'Open checklist',
  Drill: 'Open drill',
  Article: 'Open article',
}

const BROWSE_PREVIEW = 3
const CODING_GUIDE_ID = 'coding-narration'

function matchedSkillLabel(resource: CandidateResource, query: string) {
  const q = query.trim().toLowerCase()
  if (!q) return null
  const tokens = q.split(/\s+/).filter(Boolean)
  const skill = resource.skills.find((item) => {
    const value = item.toLowerCase()
    return value.includes(q) || q.includes(value) || tokens.every((token) => value.includes(token))
  })
  if (skill) return skill
  const type = resource.interviewTypes.find((item) => {
    const value = item.toLowerCase()
    return value.includes(q) || q.includes(value) || tokens.every((token) => value.includes(token))
  })
  if (type) return type
  return null
}

function ResourceCard({
  resource,
  query,
  open,
  onToggle,
  reason,
}: {
  resource: CandidateResource
  query: string
  open: boolean
  onToggle: () => void
  reason?: string
}) {
  const matchLabel = matchedSkillLabel(resource, query)

  return (
    <div id={`resource-card-${resource.id}`} className="h-full">
      <Card className="flex h-full flex-col border-slate-200/90 p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', KIND_CHIP[resource.kind])}>
            {resource.kind}
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
            <Clock3 className="h-3.5 w-3.5" aria-hidden />
            {resource.minutes} min read
          </span>
          {reason ? (
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800">
              {reason}
            </span>
          ) : null}
        </div>

        <h3 className="mt-3 text-base font-semibold tracking-tight text-navy-950">{resource.title}</h3>
        <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">{resource.summary}</p>

        {matchLabel ? (
          <p className="mt-3 text-sm font-medium text-sky-800">Matches: {matchLabel}</p>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onToggle}
            className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-sky-700 hover:text-sky-900"
            aria-expanded={open}
          >
            {open ? 'Hide details' : OPEN_LABEL[resource.kind]}
            <ArrowRight className={cn('h-4 w-4 transition', open && 'rotate-90')} aria-hidden />
          </button>
          {resource.action ? (
            <Link to={resource.action.to} className="text-sm font-medium text-slate-600 hover:text-navy-950">
              {resource.action.label}
            </Link>
          ) : null}
        </div>

        {open ? (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <ChevronDown className="h-3.5 w-3.5" aria-hidden />
              How to use this
            </p>
            <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-700">
              {resource.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {resource.action ? (
              <Link
                to={resource.action.to}
                className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-[#2563eb] hover:underline"
              >
                {resource.action.label}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            ) : null}
          </div>
        ) : null}
      </Card>
    </div>
  )
}

export function ResourcesPage() {
  const { account } = useSession()
  const [skills, setSkills] = useState<string[]>([])
  const [interviewType, setInterviewType] = useState('')
  const [kind, setKind] = useState<ResourceKind | 'All'>('All')
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  useEffect(() => {
    if (!account) return
    let cancelled = false
    void Promise.all([getCandidateSkills(), getCandidatePreferencesIfPresent()])
      .then(([nextSkills, preferences]) => {
        if (cancelled) return
        setSkills(nextSkills)
        setInterviewType(preferences?.interview_type ?? '')
      })
      .catch(() => {
        /* keep empty signals */
      })
    return () => {
      cancelled = true
    }
  }, [account])

  const signal = useMemo(
    () => ({
      role: account?.candidate.target_role ?? '',
      level: account?.candidate.candidate_level ?? '',
      skills,
      interviewType,
    }),
    [account, interviewType, skills],
  )

  const ranked = useMemo(() => rankResourcesForCandidate(signal, CANDIDATE_RESOURCES.length), [signal])
  const scoreById = useMemo(() => new Map(ranked.map((item) => [item.resource.id, item.score])), [ranked])

  const filtered = useMemo(() => {
    const rows = filterResources({ kind, query })
    return [...rows].sort(
      (a, b) => (scoreById.get(b.id) ?? 0) - (scoreById.get(a.id) ?? 0) || a.title.localeCompare(b.title),
    )
  }, [kind, query, scoreById])

  const kindCounts = useMemo(() => {
    return Object.fromEntries(
      KIND_FILTERS.map((item) => [item.value, filterResources({ kind: item.value, query }).length]),
    ) as Record<ResourceKind | 'All', number>
  }, [query])

  // Only keep type chips that still have results — never show a bare 0/empty option.
  const visibleKindFilters = useMemo(() => {
    return KIND_FILTERS.filter((item) => item.value === 'All' || kindCounts[item.value] > 0)
  }, [kindCounts])

  const searching = query.trim().length > 0
  const previewMode = !searching && kind === 'All' && !showAll
  const visible = previewMode ? filtered.slice(0, BROWSE_PREVIEW) : filtered
  const totalCount = CANDIDATE_RESOURCES.length

  // If the active type has no matches (e.g. after a new search), fall back to All.
  useEffect(() => {
    if (kind === 'All') return
    if (kindCounts[kind] > 0) return
    setKind('All')
    setOpenId(null)
  }, [kind, kindCounts])

  function scrollToResults() {
    window.setTimeout(() => {
      document.getElementById('resources-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 50)
  }

  function runSearch(nextQuery: string) {
    const trimmed = nextQuery.trim()
    setDraft(trimmed)
    setQuery(trimmed)
    setKind('All')
    setShowAll(true)
    setOpenId(null)
    scrollToResults()
  }

  function clearSearch() {
    setDraft('')
    setQuery('')
    setOpenId(null)
    scrollToResults()
  }

  function resetAllFilters() {
    setDraft('')
    setQuery('')
    setKind('All')
    setShowAll(true)
    setOpenId(null)
    scrollToResults()
  }

  function setTypeFilter(next: ResourceKind | 'All') {
    setKind(next)
    setShowAll(true)
    setOpenId(null)
    scrollToResults()
  }

  function revealAllResources() {
    setDraft('')
    setQuery('')
    setKind('All')
    setShowAll(true)
    setOpenId(null)
    scrollToResults()
  }

  function openCodingGuide() {
    setDraft('')
    setQuery('')
    setKind('All')
    setShowAll(true)
    setOpenId(CODING_GUIDE_ID)
    window.setTimeout(() => {
      document.getElementById(`resource-card-${CODING_GUIDE_ID}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 50)
  }

  function onSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const value = String(formData.get('resource-search') ?? draft)
    runSearch(value)
  }

  return (
    <div className="min-h-full bg-[#f5f8fc]">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#2563eb]">Interview prep</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#0f1c3f] sm:text-4xl">Interview resources</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
            Find short guides, templates, and drills for the interview you’re preparing for.
          </p>
        </header>

        <section className="mt-8 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
          <form onSubmit={onSearchSubmit} action="#" method="get">
            <label htmlFor="resource-search" className="text-sm font-semibold text-[#0f1c3f]">
              Search interview resources
            </label>
            <p className="mt-1 text-sm text-slate-600">
              Search by skill, interview round, or topic. This only searches the resource library.
            </p>
            <div className="mt-4 flex items-stretch gap-2 rounded-xl border border-slate-200 bg-white p-1.5 focus-within:border-sky-300 focus-within:ring-2 focus-within:ring-sky-100">
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 z-0 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden
                />
                <TextInput
                  id="resource-search"
                  name="resource-search"
                  type="search"
                  value={draft}
                  enterKeyHint="search"
                  autoComplete="off"
                  placeholder="e.g. Python, behavioral, system design"
                  className="relative z-0 h-11 border-0 bg-transparent pl-10 pr-2 shadow-none focus-visible:ring-0"
                  onChange={(event) => setDraft(event.target.value)}
                />
              </div>
              <button
                type="submit"
                className="relative z-10 inline-flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#2563eb] px-5 text-sm font-semibold text-white transition hover:bg-[#1d4ed8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              >
                Search
              </button>
            </div>
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-sm text-slate-600">Try:</span>
            {SEARCH_EXAMPLES.map((example) => {
              const active = query.trim().toLowerCase() === example.toLowerCase()
              return (
                <button
                  key={example}
                  type="button"
                  onClick={() => runSearch(example)}
                  className={cn(
                    'cursor-pointer rounded-full border px-3 py-1.5 text-sm font-medium transition',
                    active
                      ? 'border-sky-600 bg-sky-50 text-sky-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50',
                  )}
                >
                  {example}
                </button>
              )
            })}
          </div>
        </section>

        <section id="resources-results" className="mt-8 scroll-mt-6">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-xl font-semibold tracking-tight text-[#0f1c3f]">
              {searching ? `Results for “${query.trim()}”` : 'Browse resources'}
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
              <span>
                {filtered.length} resource{filtered.length === 1 ? '' : 's'}
              </span>
              {searching ? (
                <button type="button" onClick={clearSearch} className="cursor-pointer font-semibold text-[#2563eb] hover:underline">
                  Clear search
                </button>
              ) : null}
            </div>
          </div>

          {visibleKindFilters.length > 1 ? (
            <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Resource type">
              {visibleKindFilters.map((item) => {
                const active = kind === item.value
                const count = kindCounts[item.value]
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setTypeFilter(item.value)}
                    className={cn(
                      'cursor-pointer rounded-full px-3.5 py-2 text-sm font-semibold transition',
                      active ? 'bg-[#2563eb] text-white shadow-sm' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50',
                    )}
                  >
                    {item.label}
                    <span className={cn('ml-1.5 text-xs font-medium', active ? 'text-white/80' : 'text-slate-500')}>{count}</span>
                  </button>
                )
              })}
            </div>
          ) : null}

          {filtered.length === 0 ? (
            <Card className="mt-5 border-slate-200 bg-white p-5 text-sm text-slate-600">
              <p className="font-medium text-navy-950">No exact matches for that search.</p>
              <p className="mt-2">Keep browsing with a suggested topic, or clear search to see the full library.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={resetAllFilters}>
                  Browse all resources
                </Button>
                <button
                  type="button"
                  className="cursor-pointer text-sm font-semibold text-[#2563eb] hover:underline"
                  onClick={() => runSearch('coding')}
                >
                  Try “coding”
                </button>
                {SEARCH_EXAMPLES.slice(0, 2).map((example) => (
                  <button
                    key={example}
                    type="button"
                    className="cursor-pointer rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    onClick={() => runSearch(example)}
                  >
                    {example}
                  </button>
                ))}
              </div>
            </Card>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {visible.map((resource) => {
                  const score = scoreById.get(resource.id) ?? 0
                  const reason =
                    !searching && score >= 5 ? 'Strong match' : !searching && score >= 3 ? 'For you' : undefined
                  return (
                    <ResourceCard
                      key={resource.id}
                      resource={resource}
                      query={query}
                      reason={reason}
                      open={openId === resource.id}
                      onToggle={() => setOpenId((current) => (current === resource.id ? null : resource.id))}
                    />
                  )
                })}
                {searching && filtered.length > 0 && filtered.length < 3 ? (
                  <Card className="border-sky-100 bg-sky-50/70 p-5 text-sm text-slate-700">
                    <h3 className="font-semibold text-navy-950">Want a different result?</h3>
                    <p className="mt-2 leading-6">
                      Try a broader topic like coding or pick another suggested search above.
                    </p>
                  </Card>
                ) : null}
              </div>

              {previewMode && filtered.length > BROWSE_PREVIEW ? (
                <div className="mt-5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAll(true)
                      scrollToResults()
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-[#2563eb] hover:underline"
                  >
                    See all {totalCount} resources
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              ) : null}

              {!previewMode && filtered.length < totalCount ? (
                <div className="mt-5 flex justify-end">
                  <button
                    type="button"
                    onClick={revealAllResources}
                    className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-[#2563eb] hover:underline"
                  >
                    See all {totalCount} resources
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              ) : null}
            </>
          )}
        </section>

        <section className="mt-10 rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-50 via-white to-slate-50 p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-[#0f1c3f]">Not sure where to start?</h2>
          <p className="mt-1 text-sm text-slate-600">Preparing for a coding round? Follow this example path.</p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={openCodingGuide}
              className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-white bg-white px-4 py-3 text-left text-sm font-semibold text-navy-950 shadow-sm hover:border-sky-200"
            >
              <span>1. Read the coding guide</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-sky-700" aria-hidden />
            </button>
            <Link
              to="/candidate/practice/coding?start=1"
              className="flex items-center justify-between gap-2 rounded-xl border border-white bg-white px-4 py-3 text-sm font-semibold text-navy-950 shadow-sm hover:border-sky-200"
            >
              <span>2. Try a drill in AI Practice</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-sky-700" aria-hidden />
            </Link>
            <Link
              to="/candidate/practice/mock?fresh=1&type=Coding"
              className="flex items-center justify-between gap-2 rounded-xl border border-white bg-white px-4 py-3 text-sm font-semibold text-navy-950 shadow-sm hover:border-sky-200"
            >
              <span>3. Run an AI mock interview</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-sky-700" aria-hidden />
            </Link>
          </div>
        </section>
      </div>
    </div>
  )
}
