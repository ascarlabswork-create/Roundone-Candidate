import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, CheckCircle2, ChevronDown, Clock3, FileText, ListChecks, Search, Target, Zap } from 'lucide-react'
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

const KINDS: Array<ResourceKind | 'All'> = ['All', 'Guide', 'Template', 'Checklist', 'Drill', 'Article']

const KIND_META: Record<
  ResourceKind,
  { label: string; hint: string; icon: typeof BookOpen; tone: string; chip: string }
> = {
  Guide: {
    label: 'Guide',
    hint: 'Step-by-step playbook',
    icon: BookOpen,
    tone: 'text-sky-800',
    chip: 'bg-sky-50 text-sky-800 ring-sky-100',
  },
  Template: {
    label: 'Template',
    hint: 'Fill-in structure',
    icon: FileText,
    tone: 'text-indigo-800',
    chip: 'bg-indigo-50 text-indigo-800 ring-indigo-100',
  },
  Checklist: {
    label: 'Checklist',
    hint: 'Quick to-dos',
    icon: ListChecks,
    tone: 'text-emerald-800',
    chip: 'bg-emerald-50 text-emerald-800 ring-emerald-100',
  },
  Drill: {
    label: 'Drill',
    hint: 'Timed practice',
    icon: Zap,
    tone: 'text-orange-800',
    chip: 'bg-orange-50 text-orange-800 ring-orange-100',
  },
  Article: {
    label: 'Article',
    hint: 'Short read',
    icon: Target,
    tone: 'text-slate-700',
    chip: 'bg-slate-100 text-slate-700 ring-slate-200',
  },
}

function matchReason(score: number) {
  if (score >= 5) return 'Best match for you'
  if (score >= 3) return 'Fits your skills'
  return 'Good for most candidates'
}

function ResourceCard({
  resource,
  reason,
  open,
  onToggle,
}: {
  resource: CandidateResource
  reason?: string
  open: boolean
  onToggle: () => void
}) {
  const meta = KIND_META[resource.kind]
  const Icon = meta.icon

  return (
    <Card className="overflow-hidden border-slate-200/90 p-0 shadow-sm">
      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1', meta.chip)}>
            <Icon className="h-3.5 w-3.5" aria-hidden />
            {meta.label}
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
            <Clock3 className="h-3.5 w-3.5" aria-hidden />
            {resource.minutes} min
          </span>
          {reason ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-100">
              <CheckCircle2 className="h-3 w-3" aria-hidden />
              {reason}
            </span>
          ) : null}
        </div>

        <h2 className="mt-3 text-base font-semibold tracking-tight text-navy-950 sm:text-lg">{resource.title}</h2>
        <p className="mt-1.5 text-sm leading-6 text-slate-600">{resource.summary}</p>
        <p className="mt-1 text-xs text-slate-500">{meta.hint}</p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {resource.action ? (
            <Link to={resource.action.to}>
              <Button size="sm">{resource.action.label}</Button>
            </Link>
          ) : null}
          <Button size="sm" variant={open ? 'secondary' : 'outline'} onClick={onToggle} aria-expanded={open}>
            <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} aria-hidden />
            {open ? 'Hide how-to' : 'Show how-to'}
          </Button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-slate-100 bg-slate-50/80 px-4 py-4 sm:px-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">How to use this</p>
          <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-700">
            {resource.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {(resource.skills.length > 0 || resource.interviewTypes.length > 0) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {[...resource.interviewTypes, ...resource.skills.slice(0, 6)].map((tag) => (
                <span key={tag} className="rounded-full bg-white px-2.5 py-1 text-xs text-slate-600 ring-1 ring-slate-200">
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </Card>
  )
}

export function ResourcesPage() {
  const { account } = useSession()
  const [skills, setSkills] = useState<string[]>([])
  const [interviewType, setInterviewType] = useState('')
  const [kind, setKind] = useState<ResourceKind | 'All'>('All')
  const [query, setQuery] = useState('')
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
  const forYou = useMemo(() => ranked.filter((item) => item.score >= 3).slice(0, 3), [ranked])
  const forYouIds = useMemo(() => new Set(forYou.map((item) => item.resource.id)), [forYou])

  const browse = useMemo(() => {
    const filtered = filterResources({ kind, query })
    const scoreById = new Map(ranked.map((item) => [item.resource.id, item.score]))
    return filtered
      .filter((resource) => !forYouIds.has(resource.id) || query.trim().length > 0 || kind !== 'All')
      .sort((a, b) => (scoreById.get(b.id) ?? 0) - (scoreById.get(a.id) ?? 0) || a.title.localeCompare(b.title))
  }, [forYouIds, kind, query, ranked])

  const focusBits = [signal.role, ...skills.slice(0, 3)].filter(Boolean)
  const kindCounts = useMemo(() => {
    const counts: Record<string, number> = { All: CANDIDATE_RESOURCES.length }
    for (const resource of CANDIDATE_RESOURCES) {
      counts[resource.kind] = (counts[resource.kind] ?? 0) + 1
    }
    return counts
  }, [])

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sky-800">Resources</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-navy-950 sm:text-3xl">
          Prep help you can use in a few minutes
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
          Short guides, templates, and drills for interview prep. Open one, follow the steps, then practice or book a
          mock.
        </p>
      </header>

      {focusBits.length > 0 ? (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 sm:px-5">
          <p className="text-sm text-slate-700">
            Showing ideas for <span className="font-medium text-navy-950">{focusBits.join(' · ')}</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm">
            <Link to="/candidate/profile" className="font-medium text-sky-800 hover:underline">
              Edit profile
            </Link>
            <Link to="/candidate/preparation" className="font-medium text-sky-800 hover:underline">
              Open AI Prep
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3.5 text-sm text-amber-950 sm:px-5">
          Add your role and skills so we can suggest the most useful resources first.{' '}
          <Link to="/candidate/welcome" className="font-semibold underline underline-offset-2">
            Complete setup
          </Link>
        </div>
      )}

      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <label htmlFor="resource-search" className="text-sm font-medium text-navy-950">
          Search
        </label>
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <TextInput
            id="resource-search"
            value={query}
            placeholder="Try coding, behavioral, system design, SQL…"
            className="pl-10"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <p className="mt-4 text-sm font-medium text-navy-950">Type</p>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Resource type">
          {KINDS.map((item) => {
            const active = kind === item
            const count = kindCounts[item] ?? 0
            const hint = item === 'All' ? 'Everything' : KIND_META[item].hint
            return (
              <button
                key={item}
                type="button"
                onClick={() => setKind(item)}
                className={cn(
                  'rounded-xl border px-3 py-2 text-left transition',
                  active
                    ? 'border-sky-600 bg-sky-600 text-white shadow-sm'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white',
                )}
              >
                <span className="block text-sm font-semibold">{item === 'All' ? 'All' : KIND_META[item].label}</span>
                <span className={cn('block text-[11px]', active ? 'text-sky-100' : 'text-slate-500')}>
                  {hint} · {count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {forYou.length > 0 && !query.trim() && kind === 'All' ? (
        <section className="mt-8">
          <h2 className="text-lg font-semibold text-navy-950">Start here</h2>
          <p className="mt-1 text-sm text-slate-600">Top picks based on your role and skills.</p>
          <div className="mt-4 space-y-3">
            {forYou.map(({ resource, score }) => (
              <ResourceCard
                key={resource.id}
                resource={resource}
                reason={matchReason(score)}
                open={openId === resource.id}
                onToggle={() => setOpenId((current) => (current === resource.id ? null : resource.id))}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-8">
        <h2 className="text-lg font-semibold text-navy-950">
          {query.trim() || kind !== 'All' ? 'Results' : forYou.length > 0 ? 'More resources' : 'All resources'}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {browse.length === 0
            ? 'Nothing matched. Try a different word or type.'
            : `${browse.length} resource${browse.length === 1 ? '' : 's'}`}
        </p>

        <div className="mt-4 space-y-3">
          {browse.length === 0 ? (
            <Card className="border-dashed border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
              No resources match that search. Clear the filters or try “coding”, “behavioral”, or “system design”.
              <div className="mt-3">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setQuery('')
                    setKind('All')
                  }}
                >
                  Clear filters
                </Button>
              </div>
            </Card>
          ) : (
            browse.map((resource) => (
              <ResourceCard
                key={resource.id}
                resource={resource}
                open={openId === resource.id}
                onToggle={() => setOpenId((current) => (current === resource.id ? null : resource.id))}
              />
            ))
          )}
        </div>
      </section>

      <section className="mt-10 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-5 sm:px-5">
        <h2 className="text-base font-semibold text-navy-950">Not sure where to begin?</h2>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-6 text-slate-700">
          <li>Pick a resource that matches the interview type you care about.</li>
          <li>Open “Show how-to” and follow the steps once.</li>
          <li>Use the button on the card to practice with AI or book a live mock.</li>
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to="/candidate/practice">
            <Button size="sm" variant="outline">
              AI Practice
            </Button>
          </Link>
          <Link to="/candidate/find">
            <Button size="sm">Find an interviewer</Button>
          </Link>
        </div>
      </section>
    </div>
  )
}
