import { candidateDisplayTimezone } from '../lib/candidateTimezone.ts'
import { getBookableSlots, getBookableWindow } from '../services/availability.ts'
import type { MatchingPreferences } from '../types.ts'
import type { Interviewer } from '../types.ts'
import { classifyBookingReadiness, type BookingReadiness } from './bookingReadiness.ts'
import type { AvailabilityCheck } from './findAlternatives.ts'
import { pickServiceForAvailability } from './liveAvailabilityPick.ts'

const AVAILABILITY_CHECK_CONCURRENCY = 6

export async function describeBookingReadiness(
  person: Interviewer,
  prefs: MatchingPreferences,
  displayTimezone?: string | null,
): Promise<BookingReadiness> {
  const first = getBookableWindow(0)
  const second = getBookableWindow(1)
  try {
    // Services are optional — availability-only interviewers must still match and book.
    const service = pickServiceForAvailability(person, prefs.interviewType)
    const slots = await getBookableSlots({
      interviewerProfileId: person.id,
      serviceId: service?.id ?? null,
      from: first.from,
      to: second.to,
    })
    return classifyBookingReadiness({
      serviceCount: person.services.length,
      slots,
      timezone: candidateDisplayTimezone(displayTimezone),
      preferredDate: prefs.preferredDate,
      preferredDateEnd: prefs.preferredDateEnd,
    })
  } catch (error) {
    console.error('matching availability check failed', person.id, error)
    return 'no_availability'
  }
}

/** Like describeBookingReadiness, but keeps the slots and reports calendar errors instead of hiding them. */
export async function inspectBookingAvailability(
  person: Interviewer,
  prefs: MatchingPreferences,
  displayTimezone?: string | null,
): Promise<AvailabilityCheck> {
  const first = getBookableWindow(0)
  const second = getBookableWindow(1)
  try {
    const service = pickServiceForAvailability(person, prefs.interviewType)
    const slots = await getBookableSlots({
      interviewerProfileId: person.id,
      serviceId: service?.id ?? null,
      from: first.from,
      to: second.to,
      throwOnError: true,
    })
    const readiness = classifyBookingReadiness({
      serviceCount: person.services.length,
      slots,
      timezone: candidateDisplayTimezone(displayTimezone),
      preferredDate: prefs.preferredDate,
      preferredDateEnd: prefs.preferredDateEnd,
    })
    return { interviewerId: person.id, readiness, slots, failed: false }
  } catch (error) {
    console.error('matching availability check failed', person.id, error)
    return { interviewerId: person.id, readiness: 'no_availability', slots: [], failed: true }
  }
}

export async function inspectAvailabilityFor(
  people: Interviewer[],
  prefs: MatchingPreferences,
  displayTimezone?: string | null,
): Promise<AvailabilityCheck[]> {
  return mapPool(people, AVAILABILITY_CHECK_CONCURRENCY, (person) => inspectBookingAvailability(person, prefs, displayTimezone))
}

async function hasLiveBookableSlot(
  person: Interviewer,
  prefs: MatchingPreferences,
  displayTimezone?: string | null,
) {
  const readiness = await describeBookingReadiness(person, prefs, displayTimezone)
  return readiness === 'ready'
}

async function mapPool<T, R>(items: T[], limit: number, mapper: (item: T) => Promise<R>) {
  const results = new Array<R>(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const index = next
      next += 1
      results[index] = await mapper(items[index])
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker())
  await Promise.all(workers)
  return results
}

export async function flagInterviewersWithBookableSlots(
  catalog: Interviewer[],
  prefs: MatchingPreferences,
  displayTimezone?: string | null,
): Promise<Map<string, boolean>> {
  const flags = new Map<string, boolean>()
  if (catalog.length === 0) return flags
  const results = await mapPool(catalog, AVAILABILITY_CHECK_CONCURRENCY, (person) =>
    hasLiveBookableSlot(person, prefs, displayTimezone),
  )
  catalog.forEach((person, index) => {
    flags.set(person.id, results[index])
  })
  return flags
}

/** Keep only interviewers with a live bookable slot in the default matching window. */
export async function keepInterviewersWithBookableSlots<T extends Interviewer>(
  catalog: T[],
  prefs: MatchingPreferences,
  displayTimezone?: string | null,
) {
  const flags = await flagInterviewersWithBookableSlots(catalog, prefs, displayTimezone)
  return catalog.filter((person) => flags.get(person.id))
}
