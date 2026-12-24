import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { AlternativeDate, FindOutcome } from '../../matching/findAlternatives.ts'
import { practiceLinks } from '../../matching/findAlternatives.ts'
import type { FindAlternatives } from '../../matching/findAlternativesLive.ts'
import { interviewerIdentityLines } from '../interviewer/identityLines.ts'
import { Button } from '../ui/Button.tsx'
import { Avatar } from '../ui/identity.tsx'

function formatDay(date: string) {
  const parsed = new Date(`${date}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return date
  return parsed.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

function skillList(skills: string[]) {
  if (skills.length <= 2) return skills.join(' and ')
  return `${skills.slice(0, 2).join(', ')} and ${plural(skills.length - 2, 'other skill', 'other skills')}`
}

function Headline({ outcome, skills, hasDateRange }: { outcome: FindOutcome; skills: string[]; hasDateRange: boolean }) {
  const named = skills.length > 0 ? skillList(skills) : 'your skills'
  if (outcome.kind === 'no_skill_match') {
    return (
      <div data-outcome="no_skill_match">
        <h2 className="text-lg font-semibold text-navy-950">No interviewers match {named} yet</h2>
        <p className="mt-1 text-sm text-slate-600">
          None of our interviewers list these skills. Try a related skill below, or practise with AI right away.
        </p>
      </div>
    )
  }
  if (outcome.kind === 'calendar_error') {
    return (
      <div data-outcome="calendar_error">
        <h2 className="text-lg font-semibold text-red-800">We couldn't check interviewer calendars</h2>
        <p className="mt-1 text-sm text-slate-600">
          {plural(outcome.matchedCount, 'interviewer matches', 'interviewers match')} {named}, but their open times
          could not be loaded. This is a loading problem, not a lack of availability — please try again.
        </p>
      </div>
    )
  }
  if (outcome.kind === 'no_open_slots') {
    const when = hasDateRange ? 'in your preferred dates' : 'in the next four weeks'
    return (
      <div data-outcome="no_open_slots">
        <h2 className="text-lg font-semibold text-navy-950">
          {plural(outcome.matchedCount, 'interviewer matches', 'interviewers match')} {named}, but none has an open slot {when}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          They are not shown as bookable until they open a time. Try other dates, a related skill, or practise with AI.
        </p>
      </div>
    )
  }
  return null
}

export function FindNoResults({
  outcome,
  skills,
  hasDateRange,
  dates,
  alternatives,
  onUseDate,
  onClearDates,
  onAddSkill,
  onRetry,
  note,
  extraAction,
}: {
  note?: string
  extraAction?: ReactNode
  outcome: FindOutcome
  skills: string[]
  hasDateRange: boolean
  dates: AlternativeDate[]
  alternatives: FindAlternatives | 'loading' | null
  onUseDate: (date: string) => void
  onClearDates: () => void
  onAddSkill: (skill: string) => void
  onRetry: () => void
}) {
  const links = practiceLinks(skills)
  const uncheckedCount = outcome.kind === 'no_open_slots' ? outcome.uncheckedCount : 0
  const loaded = alternatives && alternatives !== 'loading' ? alternatives : null

  return (
    <div className="mt-5 space-y-4" data-testid="find-no-results">
      <section className="rounded-2xl border border-black/[0.06] bg-white p-4 sm:p-5">
        <Headline outcome={outcome} skills={skills} hasDateRange={hasDateRange} />
        {note ? <p className="mt-2 text-sm text-slate-600">{note}</p> : null}
        {uncheckedCount > 0 ? (
          <p className="mt-2 text-sm text-amber-800">
            We also couldn't load {plural(uncheckedCount, 'calendar', 'calendars')}, so there may be more open times.
          </p>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          {outcome.kind === 'calendar_error' || uncheckedCount > 0 ? (
            <Button size="sm" onClick={onRetry}>
              Try again
            </Button>
          ) : null}
          <Link to="/candidate/find">
            <Button size="sm" variant="outline">
              Edit skills
            </Button>
          </Link>
          {hasDateRange ? (
            <Button size="sm" variant="outline" onClick={onClearDates}>
              Search any date
            </Button>
          ) : null}
          {extraAction}
        </div>
      </section>

      {dates.length > 0 ? (
        <section className="rounded-2xl border border-black/[0.06] bg-white p-4 sm:p-5" data-testid="alternative-dates">
          <h3 className="text-sm font-semibold text-navy-950">Matching interviewers are open on other dates</h3>
          <p className="mt-0.5 text-xs text-slate-500">Pick a date to search it instead of your current range.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {dates.map((item) => (
              <button
                key={item.date}
                type="button"
                onClick={() => onUseDate(item.date)}
                className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm text-emerald-900 hover:bg-emerald-100"
              >
                {formatDay(item.date)} · {plural(item.interviewerCount, 'interviewer', 'interviewers')}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="rounded-2xl border border-black/[0.06] bg-white p-4 sm:p-5" data-testid="related-options">
        <h3 className="text-sm font-semibold text-navy-950">Related skills with bookable interviewers</h3>
        {alternatives === 'loading' ? (
          <p className="mt-2 text-sm text-slate-500">Looking for related skills and open interviewers…</p>
        ) : loaded?.failed ? (
          <p className="mt-2 text-sm text-red-700">We couldn't load related suggestions right now.</p>
        ) : loaded && loaded.suggestions.length > 0 ? (
          <>
            <p className="mt-0.5 text-xs text-slate-500">
              Your skills stay as they are — add one only if it fits what you are preparing for.
            </p>
            <ul className="mt-3 space-y-2">
              {loaded.suggestions.map((item) => (
                <li key={item.skill} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-navy-950">
                      {item.skill}{' '}
                      <span className="font-normal text-emerald-800">
                        · {plural(item.bookableCount, 'bookable interviewer', 'bookable interviewers')}
                      </span>
                    </p>
                    {item.reason ? <p className="text-xs text-slate-500">{item.reason}</p> : null}
                  </div>
                  <Button size="sm" variant="outline" onClick={() => onAddSkill(item.skill)}>
                    Add to search
                  </Button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-500">No related skills have open interviewers right now.</p>
        )}

        {loaded && loaded.interviewers.length > 0 ? (
          <div className="mt-4" data-testid="related-interviewers">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Interviewers with related expertise</h4>
            <div className="mt-2 space-y-2">
              {loaded.interviewers.map(({ interviewer, relatedSkills }) => (
                <article key={interviewer.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 p-3">
                  <Avatar src={interviewer.photo} name={interviewer.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-navy-950">{interviewer.name}</p>
                    {interviewerIdentityLines(interviewer).slice(0, 1).map((line) => (
                      <p key={line} className="truncate text-xs text-slate-600">
                        {line}
                      </p>
                    ))}
                    <p className="mt-0.5 text-xs text-slate-600">
                      Related expertise: {relatedSkills.join(', ')}
                      {skills.length > 0 ? ` · does not list ${skillList(skills)}` : ''}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Link to={`/candidate/interviewers/${interviewer.id}/book`}>
                      <Button size="sm">Book</Button>
                    </Link>
                    <Link to={`/candidate/interviewers/${interviewer.id}?from=matches`}>
                      <Button size="sm" variant="outline">
                        View Profile
                      </Button>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-violet-100 bg-violet-50/60 p-4 sm:p-5" data-testid="practice-options">
        <h3 className="text-sm font-semibold text-navy-950">Keep preparing while you wait</h3>
        <p className="mt-0.5 text-xs text-slate-600">
          Practise {skills.length > 0 ? skillList(skills) : 'your skills'} with AI now — no booking needed.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link to={links.aiPractice}>
            <Button size="sm">AI Practice</Button>
          </Link>
          <Link to={links.aiInterview}>
            <Button size="sm" variant="outline">
              AI Interview
            </Button>
          </Link>
        </div>
      </section>
    </div>
  )
}
