import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  COMPANIES,
  TIME_WINDOWS,
} from '../data/catalogs.ts'
import { NormalizationSuggestions } from '../components/matching/NormalizationSuggestions.tsx'
import { Button } from '../components/ui/Button.tsx'
import { SalaryRangePicker } from '../components/ui/SalaryRangePicker.tsx'
import { SkillMultiInput } from '../components/ui/SkillMultiInput.tsx'
import { FieldLabel, PageHeader, SelectInput, TextInput } from '../components/ui/primitives.tsx'
import { preferredDateRangeError } from '../lib/dates.ts'
import { isCanonicalSkillDuplicate, uniqueCandidateSkillWording } from '../matching/skills.ts'
import { toNormalizationInput, type NormalizationPatch } from '../matching/normalizeModel.ts'
import { salaryRangeById, salaryRangeFromPaise } from '../data/salaryRanges.ts'
import {
  getCandidatePreferencesIfPresent,
  getCandidateSkills,
  updateCandidatePreferences,
  updateCandidateSkills,
} from '../services/candidateProfile.ts'
import { usePreferenceNormalization } from '../matching/usePreferenceNormalization.ts'
import { emptyPreferences, useMatching } from '../state/matching.tsx'
import type { TimeWindow } from '../data/catalogs.ts'
import type { MatchingPreferences } from '../types.ts'

function mergeUniqueSkills(existing: string[], incoming: string[]) {
  const next = [...existing]
  for (const skill of incoming) {
    const value = skill.trim()
    if (value.length < 2) continue
    if (isCanonicalSkillDuplicate(next, value)) continue
    next.push(value)
  }
  return uniqueCandidateSkillWording(next)
}

export function FindPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { preferences, setPreferences } = useMatching()
  const { status: suggestionStatus, suggestions, suggest, clear } = usePreferenceNormalization()
  const intentTimer = useRef<number>(0)
  const autoSuggested = useRef(false)

  const urlSkills = useMemo(
    () =>
      (params.get('skills') ?? '')
        .split(',')
        .map((skill) => skill.trim())
        .filter((skill) => skill.length >= 2)
        .slice(0, 12),
    [params],
  )

  const initial = useMemo<MatchingPreferences>(
    () => ({
      ...emptyPreferences,
      ...preferences,
      targetRole: '',
      interviewType: '',
      candidateLevel: '',
      targetCompany: params.get('company') || preferences?.targetCompany || '',
      budget: 0,
      language: '',
      naturalLanguageQuery: params.get('q') || preferences?.naturalLanguageQuery || '',
      skills: urlSkills.length > 0 ? mergeUniqueSkills([], urlSkills) : (preferences?.skills ?? []),
    }),
    [params, preferences, urlSkills],
  )

  const [form, setForm] = useState<MatchingPreferences>(initial)
  const [skillDraft, setSkillDraft] = useState('')
  const [salaryRangeId, setSalaryRangeId] = useState('')
  const [dateError, setDateError] = useState<string | null>(null)
  const [salaryError, setSalaryError] = useState<string | null>(null)
  const [optionalOpen, setOptionalOpen] = useState(() =>
    Boolean(initial.targetCompany || initial.naturalLanguageQuery?.trim()),
  )
  const [profileSkills, setProfileSkills] = useState<'loading' | 'loaded' | 'prefilled' | 'failed'>(() =>
    initial.skills.length > 0 ? 'loaded' : 'loading',
  )
  const skillsTouched = useRef(initial.skills.length > 0)

  function addSkills(values: string[]) {
    if (values.length === 0) return
    skillsTouched.current = true
    setForm((prev) => ({ ...prev, skills: mergeUniqueSkills(prev.skills, values) }))
    setSkillDraft('')
  }

  function removeSkill(skill: string) {
    skillsTouched.current = true
    setForm((prev) => ({ ...prev, skills: prev.skills.filter((item) => item !== skill) }))
  }

  function editSkill(skill: string) {
    removeSkill(skill)
    setSkillDraft(skill)
    window.requestAnimationFrame(() => document.getElementById('skills')?.focus())
  }

  // Start from the candidate's saved profile skills; a previous search in this session wins.
  useEffect(() => {
    if (skillsTouched.current) return
    let cancelled = false
    void getCandidateSkills()
      .then((saved) => {
        if (cancelled || skillsTouched.current) return
        const skills = mergeUniqueSkills([], saved)
        if (skills.length === 0) {
          setProfileSkills('loaded')
          return
        }
        setForm((prev) => (prev.skills.length > 0 ? prev : { ...prev, skills }))
        setProfileSkills('prefilled')
      })
      .catch(() => {
        if (!cancelled) setProfileSkills('failed')
      })
    return () => {
      cancelled = true
    }
  }, [])

  function normalizationInput(next: MatchingPreferences = form) {
    return toNormalizationInput({
      targetRole: next.targetRole,
      candidateLevel: next.candidateLevel,
      skills: next.skills,
      interviewType: next.interviewType,
      targetCompany: next.targetCompany,
      intent: next.naturalLanguageQuery ?? '',
      skillDraft,
    })
  }

  function requestSuggestions(next: MatchingPreferences = form) {
    void suggest(normalizationInput(next))
  }

  function applySuggestions(patch: NormalizationPatch) {
    if (patch.skills) skillsTouched.current = true
    setForm((prev) => ({
      ...prev,
      targetCompany: patch.targetCompany ?? prev.targetCompany,
      skills: patch.skills ?? prev.skills,
    }))
    if (patch.targetCompany) {
      setOptionalOpen(true)
    }
    setSkillDraft('')
    clear()
  }

  useEffect(() => {
    const intent = initial.naturalLanguageQuery?.trim() ?? ''
    if (autoSuggested.current || intent.length < 12) return
    autoSuggested.current = true
    requestSuggestions(initial)
  }, [initial])

  useEffect(() => {
    let cancelled = false
    void getCandidatePreferencesIfPresent()
      .then((prefs) => {
        if (cancelled || salaryRangeId) return
        const saved = salaryRangeFromPaise(prefs?.budget_max_paise)
        if (saved) setSalaryRangeId(saved.id)
      })
      .catch(() => {
        // Find still works if saved CTC cannot be loaded.
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    return () => window.clearTimeout(intentTimer.current)
  }, [])

  function submit(event: FormEvent) {
    event.preventDefault()
    const rangeError = preferredDateRangeError(form.preferredDate, form.preferredDateEnd)
    if (rangeError) {
      setDateError(rangeError)
      return
    }
    setDateError(null)
    const salary = salaryRangeById(salaryRangeId)
    if (!salary) {
      setSalaryError('Select a salary package range.')
      return
    }
    setSalaryError(null)
    const skills = uniqueCandidateSkillWording(form.skills)
    const next = {
      ...form,
      skills,
      targetRole: '',
      interviewType: '',
      candidateLevel: '',
      budget: 0,
      language: '',
    }
    // Navigate immediately — do not wait on preference/skill writes.
    setPreferences(next)
    navigate('/candidate/matches')
    void Promise.all([
      updateCandidatePreferences({
        skills,
        preferredDate: form.preferredDate || null,
        preferredDateEnd: form.preferredDateEnd || null,
        preferredTimeWindow: form.preferredTime || null,
        budgetMaxPaise: salary.maxPaise,
      }),
      // Merge Find skills into the profile — never replace the full skill list with this search only.
      skills.length > 0
        ? getCandidateSkills()
            .then((existing) => updateCandidateSkills(mergeUniqueSkills(existing, skills)))
            .catch(() => updateCandidateSkills(skills))
        : Promise.resolve([]),
    ]).catch(() => {
      // Matching still uses the in-session skills if the preference row cannot be saved.
    })
  }

  const canSubmit =
    form.skills.length > 0 ||
    Boolean(form.targetCompany) ||
    Boolean(form.naturalLanguageQuery && form.naturalLanguageQuery.trim().length >= 12)

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PageHeader
        eyebrow="Match"
        title="Tell us about your interview"
        subtitle="Interviewers are ranked by how closely their skills match the ones you add below."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              to="/candidate/ats-check"
              className="inline-flex h-11 min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-sky-200 bg-sky-50 px-4 text-sm font-medium text-sky-950 transition-colors hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"
            >
              ATS resume check
            </Link>
            <Link
              to="/candidate/job-match"
              className="inline-flex h-11 min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-black/10 bg-white px-4 text-sm font-medium text-navy-950 transition-colors hover:bg-black/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-600 focus-visible:ring-offset-2"
            >
              Match interviewers to a job posting
            </Link>
          </div>
        }
      />

      <form onSubmit={submit} className="mt-8 space-y-5 rounded-2xl border border-navy-950/8 bg-white/90 p-5 shadow-[0_18px_40px_-28px_rgba(12,18,32,0.45)] sm:p-8">
        <div>
          <FieldLabel htmlFor="skills">Skills / Technologies</FieldLabel>
          <SkillMultiInput
            id="skills"
            value={skillDraft}
            onChange={setSkillDraft}
            selected={form.skills}
            onAdd={addSkills}
            placeholder="Java, AWS, Microservices"
            hint=""
          />
          {profileSkills === 'loading' ? (
            <p className="mt-2 text-xs text-slate-500">Loading skills from your profile…</p>
          ) : profileSkills === 'prefilled' ? (
            <p className="mt-2 text-xs text-slate-500" data-testid="find-skills-prefilled">
              Prefilled from your profile. Click a skill to edit it, × to remove it, or add more before searching.
            </p>
          ) : profileSkills === 'failed' ? (
            <p className="mt-2 text-xs text-amber-800">Couldn't load your saved skills — add the ones you want to practise.</p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2" data-testid="find-selected-skills">
            {form.skills.map((skill) => (
              <span
                key={skill}
                className="inline-flex items-center overflow-hidden rounded-full border border-violet-600 bg-gradient-to-r from-coral-50 to-violet-100 text-sm text-violet-800"
              >
                <button
                  type="button"
                  className="py-1.5 pl-3 pr-1 hover:underline"
                  title="Edit this skill"
                  aria-label={`Edit ${skill}`}
                  onClick={() => editSkill(skill)}
                >
                  {skill}
                </button>
                <button
                  type="button"
                  className="py-1.5 pl-1 pr-3 font-semibold hover:text-violet-950"
                  aria-label={`Remove ${skill}`}
                  onClick={() => removeSkill(skill)}
                >
                  ×
                </button>
              </span>
            ))}
            {form.skills.length > 1 ? (
              <button
                type="button"
                className="text-xs font-medium text-slate-500 underline hover:text-slate-700"
                onClick={() => {
                  skillsTouched.current = true
                  setForm((prev) => ({ ...prev, skills: [] }))
                }}
              >
                Clear all
              </button>
            ) : null}
          </div>
        </div>

        <div>
          <SalaryRangePicker
            name="find-salary-package"
            value={salaryRangeId}
            onChange={(id) => {
              setSalaryError(null)
              setSalaryRangeId(id)
            }}
          />
          {salaryError ? <p className="mt-2 text-sm text-red-700">{salaryError}</p> : null}
        </div>

        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium text-navy-950">
              Preferred mock interview date and time{' '}
              <span className="font-normal text-slate-500">(optional)</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Choose when you want to sit a live mock interview. You can leave both blank and browse any open slot.
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="date-from">Date range</FieldLabel>
              <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
                <TextInput
                  id="date-from"
                  type="date"
                  value={form.preferredDate}
                  onChange={(event) => {
                    const nextStart = event.target.value
                    setForm((prev) => ({
                      ...prev,
                      preferredDate: nextStart,
                      preferredDateEnd:
                        prev.preferredDateEnd && nextStart && prev.preferredDateEnd < nextStart
                          ? nextStart
                          : prev.preferredDateEnd,
                    }))
                  }}
                />
                <span className="hidden text-center text-sm text-slate-500 sm:block">to</span>
                <div>
                  <label htmlFor="date-to" className="sr-only">
                    Preferred mock interview date end
                  </label>
                  <TextInput
                    id="date-to"
                    type="date"
                    min={form.preferredDate || undefined}
                    value={form.preferredDateEnd || form.preferredDate}
                    onChange={(event) => {
                      const nextEnd = event.target.value
                      setForm((prev) => ({
                        ...prev,
                        preferredDateEnd: nextEnd,
                        preferredDate:
                          prev.preferredDate && nextEnd && nextEnd < prev.preferredDate
                            ? nextEnd
                            : prev.preferredDate || nextEnd,
                      }))
                    }}
                  />
                </div>
              </div>
              {dateError ? <p className="mt-1 text-sm text-red-700">{dateError}</p> : null}
            </div>
            <div className="sm:col-span-2 sm:max-w-xs">
              <FieldLabel htmlFor="time">Time of day</FieldLabel>
              <SelectInput
                id="time"
                value={form.preferredTime}
                onChange={(event) =>
                  setForm({ ...form, preferredTime: event.target.value as TimeWindow | '' })
                }
              >
                <option value="">Any time (optional)</option>
                {TIME_WINDOWS.map((window) => (
                  <option key={window.id} value={window.id}>
                    {window.label}
                  </option>
                ))}
              </SelectInput>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
            onClick={() => setOptionalOpen((open) => !open)}
            aria-expanded={optionalOpen}
          >
            <div>
              <p className="text-sm font-semibold text-navy-950">Optional details</p>
              <p className="text-xs text-slate-500">Describe what you want and target company</p>
            </div>
            <span className="text-sm font-medium text-coral-700">{optionalOpen ? 'Hide' : 'Show'}</span>
          </button>

          {optionalOpen ? (
            <div className="space-y-5 border-t border-slate-100 px-4 py-4">
              <div>
                <FieldLabel htmlFor="intent">Describe what you want</FieldLabel>
                <TextInput
                  id="intent"
                  placeholder="I want a backend interview for Python and FastAPI, preferably someone who has worked with startups."
                  value={form.naturalLanguageQuery ?? ''}
                  onChange={(event) => setForm({ ...form, naturalLanguageQuery: event.target.value })}
                  onBlur={() => {
                    window.clearTimeout(intentTimer.current)
                    const intent = form.naturalLanguageQuery?.trim() ?? ''
                    if (intent.length < 12) return
                    intentTimer.current = window.setTimeout(() => requestSuggestions(), 700)
                  }}
                />
                <p className="mt-1 text-xs text-slate-500">
                  We’ll turn this into structured matching signals. Ranking still uses verified interviewer data.
                </p>
              </div>

              {(suggestionStatus !== 'idle' || suggestions) && (
                <NormalizationSuggestions
                  status={suggestionStatus}
                  suggestions={suggestions}
                  currentSkills={form.skills}
                  onApply={applySuggestions}
                />
              )}

              <div>
                <FieldLabel htmlFor="company">Target Company</FieldLabel>
                <TextInput
                  id="company"
                  list="find-company-options"
                  placeholder="Select or type a company"
                  value={form.targetCompany}
                  onChange={(event) => setForm({ ...form, targetCompany: event.target.value })}
                />
                <datalist id="find-company-options">
                  {COMPANIES.map((company) => (
                    <option key={company} value={company} />
                  ))}
                </datalist>
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
          <Button type="submit" disabled={!canSubmit}>
            Find My Matches
          </Button>
        </div>
      </form>
    </div>
  )
}
