import { Link } from 'react-router-dom'
import { bookingStatusMessage, type BookingReadiness } from '../../matching/bookingReadiness.ts'
import type { MatchingCatalogPerson } from '../../matching/catalog.ts'
import type { SkillMatchDetail } from '../../types.ts'
import { Button } from '../ui/Button.tsx'
import { Avatar } from '../ui/identity.tsx'
import { interviewerIdentityLines } from './identityLines.ts'
import { PublicCodeBadge } from './PublicCodeBadge.tsx'
import { formatSkillPercentLabel, skillOverlapSummary } from './skillMatchFormat.ts'

function SkillChip({
  skill,
  tone,
  marker,
}: {
  skill: string
  tone: 'matched' | 'missing' | 'additional'
  marker: string
}) {
  const tones = {
    matched: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    missing: 'border-rose-200 bg-rose-50 text-rose-800',
    additional: 'border-slate-200 bg-slate-50 text-slate-700',
  }
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${tones[tone]}`}
    >
      <span aria-hidden="true">{marker}</span>
      <span className="truncate">{skill}</span>
    </span>
  )
}

function SkillGroup({
  label,
  skills,
  tone,
  marker,
}: {
  label: string
  skills: string[]
  tone: 'matched' | 'missing' | 'additional'
  marker: string
}) {
  if (skills.length === 0) return null
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      {skills.map((skill) => (
        <SkillChip key={`${tone}-${skill}`} skill={skill} tone={tone} marker={marker} />
      ))}
    </div>
  )
}

export function SkillMatchPanel({ skillMatch }: { skillMatch: SkillMatchDetail }) {
  const summary = skillOverlapSummary(skillMatch)

  return (
    <div className="mt-3 space-y-2 rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2.5">
      {summary ? <p className="text-xs font-semibold text-navy-950 sm:text-sm">{summary}</p> : null}

      <SkillGroup label="Matched" skills={skillMatch.matchedSkills} tone="matched" marker="🟢" />
      <SkillGroup label="Missing" skills={skillMatch.candidateMissingSkills} tone="missing" marker="🔴" />
      <SkillGroup
        label="Additional"
        skills={skillMatch.interviewerExtraSkills.slice(0, 6)}
        tone="additional"
        marker="⚪"
      />
    </div>
  )
}

export function SkillMatchCard({
  interviewer,
  skillMatch,
  booking,
}: {
  interviewer: MatchingCatalogPerson
  skillMatch: SkillMatchDetail
  booking: BookingReadiness
}) {
  const percentLabel = formatSkillPercentLabel(skillMatch.percent)
  const identityLines = interviewerIdentityLines(interviewer)
  const profileTo = `/candidate/interviewers/${interviewer.id}?from=matches`
  const bookingCopy = bookingStatusMessage(booking)
  const canBook = booking === 'ready'

  return (
    <article className="flex flex-col rounded-2xl border border-black/[0.06] bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-4">
      <div className="flex gap-3">
        <Avatar src={interviewer.photo} name={interviewer.name} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-base font-semibold text-navy-950 sm:text-lg">{interviewer.name}</h3>
              {identityLines.map((line, index) => (
                <p key={`${index}-${line}`} className="mt-0.5 line-clamp-1 text-sm text-slate-600">
                  {line}
                </p>
              ))}
              <div className="mt-1.5">
                <PublicCodeBadge code={interviewer.publicCode} />
              </div>
            </div>
            {percentLabel ? (
              <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 sm:text-sm">
                {percentLabel}% Skill Match
              </span>
            ) : null}
          </div>

          {/* Book stays above the fold — only when a slot is actually open */}
          <div className="mt-3 flex flex-wrap gap-2">
            {canBook ? (
              <Link to={`/candidate/interviewers/${interviewer.id}/book`}>
                <Button size="sm">Book</Button>
              </Link>
            ) : null}
            <Link to={profileTo}>
              <Button variant="outline" size="sm">
                View Profile
              </Button>
            </Link>
          </div>
        </div>
      </div>

      <SkillMatchPanel skillMatch={skillMatch} />

      {booking === 'checking' ? (
        <p className="mt-2 text-xs text-slate-500">Checking open times…</p>
      ) : booking === 'ready' ? (
        <p className="mt-2 text-xs text-slate-500">A bookable time is open.</p>
      ) : bookingCopy ? (
        <p className="mt-2 text-xs text-slate-500">{bookingCopy.detail}</p>
      ) : null}
    </article>
  )
}

export function SkillMatchCardSkeleton() {
  return (
    <div className="animate-pulse rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex gap-3">
        <div className="h-12 w-12 shrink-0 rounded-full bg-slate-200" />
        <div className="flex-1 space-y-2">
          <div className="h-5 w-40 rounded bg-slate-200" />
          <div className="h-4 w-56 max-w-full rounded bg-slate-200" />
          <div className="flex gap-2 pt-1">
            <div className="h-9 w-20 rounded bg-slate-200" />
            <div className="h-9 w-28 rounded bg-slate-200" />
          </div>
        </div>
      </div>
      <div className="mt-3 h-16 rounded-lg bg-slate-100" />
    </div>
  )
}
