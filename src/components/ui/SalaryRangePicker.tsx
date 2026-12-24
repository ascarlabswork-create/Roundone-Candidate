import { SALARY_RANGES } from '../../data/salaryRanges.ts'
import { cn } from '../../lib/cn.ts'

export function SalaryRangePicker({
  value,
  onChange,
  disabled = false,
  name = 'salary-package',
}: {
  value: string
  onChange: (id: string) => void
  disabled?: boolean
  name?: string
}) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-navy-950">Expected salary package</legend>
      <p className="mt-1 text-xs text-slate-500">Annual CTC in INR. Pick the range for the job you are targeting.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {SALARY_RANGES.map((range) => {
          const selected = value === range.id
          return (
            <label
              key={range.id}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition',
                selected
                  ? 'border-navy-950 bg-navy-950 text-white'
                  : 'border-slate-200 bg-white text-navy-950 hover:border-navy-950/30',
                disabled && 'cursor-not-allowed opacity-60',
              )}
            >
              <input
                type="radio"
                className="sr-only"
                name={name}
                value={range.id}
                checked={selected}
                disabled={disabled}
                onChange={() => onChange(range.id)}
              />
              <span
                className={cn(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                  selected ? 'border-white' : 'border-slate-400',
                )}
                aria-hidden
              >
                {selected ? <span className="h-2 w-2 rounded-full bg-white" /> : null}
              </span>
              <span className="font-medium">{range.label}</span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
