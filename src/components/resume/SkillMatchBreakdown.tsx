import type { JdMatchResult } from '../../resume/atsCheck.ts'
import type { SkillMatch, SkillMatchKind } from '../../resume/skillEquivalence.ts'

const GROUPS: { kind: SkillMatchKind; label: string; empty: string; chip: string; heading: string }[] = [
  {
    kind: 'exact',
    label: 'Exact match',
    empty: 'No JD terms appear word-for-word yet.',
    chip: 'bg-emerald-50 text-emerald-900 ring-emerald-100',
    heading: 'text-emerald-800',
  },
  {
    kind: 'equivalent',
    label: 'Equivalent skill',
    empty: '',
    chip: 'bg-teal-50 text-teal-900 ring-teal-100',
    heading: 'text-teal-800',
  },
  {
    kind: 'related',
    label: 'Partially related',
    empty: '',
    chip: 'bg-amber-50 text-amber-900 ring-amber-100',
    heading: 'text-amber-800',
  },
  {
    kind: 'missing',
    label: 'Missing from resume',
    empty: 'No gaps detected',
    chip: 'bg-rose-50 text-rose-900 ring-rose-100',
    heading: 'text-rose-800',
  },
]

function chipTitle(item: SkillMatch) {
  const aliases = item.aliases?.length ? ` · JD also says: ${item.aliases.join(', ')}` : ''
  return `${item.reason}${item.source === 'ai' ? ' (AI-verified)' : ''}${aliases}`
}

/** Exact / equivalent / related / missing JD skills, with the resume wording behind each verdict. */
export function SkillMatchBreakdown({ result, compact = false }: { result: JdMatchResult; compact?: boolean }) {
  const groups = GROUPS.map((group) => ({ ...group, items: result.matches.filter((item) => item.kind === group.kind) })).filter(
    (group) => group.items.length > 0 || group.empty,
  )
  return (
    <div className={compact ? 'space-y-3' : 'grid gap-4 sm:grid-cols-2'} data-testid="skill-match-breakdown">
      {groups.map((group) => (
        <div key={group.kind} data-kind={group.kind}>
          <p className={`text-xs font-semibold uppercase tracking-wide ${group.heading}`}>
            {group.label}
            {group.items.length > 0 ? ` (${group.items.length})` : ''}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {group.items.length === 0 ? (
              <p className="text-sm text-slate-500">{group.empty}</p>
            ) : (
              group.items.map((item) => (
                <span
                  key={item.skill}
                  title={chipTitle(item)}
                  className={`ats-chip-pop rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${group.chip}`}
                >
                  {item.skill}
                  {(item.kind === 'equivalent' || item.kind === 'related') && item.evidence && item.evidence !== item.skill ? (
                    <span className="font-normal opacity-75"> · via {item.evidence}</span>
                  ) : null}
                </span>
              ))
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
