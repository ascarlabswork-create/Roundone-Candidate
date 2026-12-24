import { SALARY_RANGES } from '../../data/salaryRanges.ts'
import { FieldLabel, SelectInput } from './primitives.tsx'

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
  const selectId = `${name}-select`

  return (
    <div>
      <FieldLabel htmlFor={selectId}>Expected salary package</FieldLabel>
      <p className="mt-1 text-xs text-slate-500">Annual CTC in INR. Pick the range for the job you are targeting.</p>
      <div className="mt-3 sm:max-w-xs">
        <SelectInput
          id={selectId}
          name={name}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">Select a range</option>
          {SALARY_RANGES.map((range) => (
            <option key={range.id} value={range.id}>
              {range.label}
            </option>
          ))}
        </SelectInput>
      </div>
    </div>
  )
}
