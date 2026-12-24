/** Annual CTC bands in INR. Stored as the band’s upper bound in paise (`budget_max_paise`). */

export type SalaryRange = {
  id: string
  label: string
  maxPaise: number
}

function rupeesToPaise(rupees: number) {
  return rupees * 100
}

export const SALARY_RANGES: readonly SalaryRange[] = [
  { id: 'upto-3', label: 'Up to ₹3,00,000', maxPaise: rupeesToPaise(3_00_000) },
  { id: '3-6', label: '₹3,00,000 – ₹6,00,000', maxPaise: rupeesToPaise(6_00_000) },
  { id: '6-8', label: '₹6,00,000 – ₹8,00,000', maxPaise: rupeesToPaise(8_00_000) },
  { id: '8-12', label: '₹8,00,000 – ₹12,00,000', maxPaise: rupeesToPaise(12_00_000) },
  { id: '12-18', label: '₹12,00,000 – ₹18,00,000', maxPaise: rupeesToPaise(18_00_000) },
  { id: '18-25', label: '₹18,00,000 – ₹25,00,000', maxPaise: rupeesToPaise(25_00_000) },
  { id: '25-plus', label: '₹25,00,000 and above', maxPaise: rupeesToPaise(99_00_000) },
] as const

export function salaryRangeById(id: string | null | undefined) {
  return SALARY_RANGES.find((item) => item.id === id) ?? null
}

export function salaryRangeFromPaise(paise: number | null | undefined) {
  if (paise == null || paise <= 0) return null
  return SALARY_RANGES.find((item) => item.maxPaise === paise) ?? null
}
