import { supabase } from '../lib/supabase.ts'
import { isUuid } from '../lib/uuid.ts'
import { findSlot, parseBookableSlotRows, type UtcBookableSlot } from './bookableSlots.ts'

export type { BookableSlotsQuery, DisplayBookableDay, UtcBookableSlot } from './bookableSlots.ts'
export {
  BOOKABLE_WINDOW_DAYS,
  civilDateForSlot,
  findSlot,
  getBookableWindow,
  groupSlotsByDisplayDate,
  sameUtcSlot,
} from './bookableSlots.ts'

const AVAILABILITY_ERROR = 'Unable to load availability.'

export type GetBookableSlotsInput = {
  interviewerProfileId: string
  /** When omitted, slots come from interviewer availability with a default duration. */
  serviceId?: string | null
  from: Date
  to: Date
  /** Throw on lookup failure instead of returning no slots, so callers can tell an error from an empty calendar. */
  throwOnError?: boolean
}

function failAvailability(error: { message: string } | null): void {
  if (error) throw new Error(AVAILABILITY_ERROR)
}

export async function getBookableSlots(input: GetBookableSlotsInput): Promise<UtcBookableSlot[]> {
  if (!isUuid(input.interviewerProfileId)) {
    return []
  }
  const serviceId = input.serviceId?.trim() || null
  if (serviceId && !isUuid(serviceId)) {
    return []
  }
  if (!(input.from instanceof Date) || Number.isNaN(input.from.getTime())) {
    throw new Error(AVAILABILITY_ERROR)
  }
  if (!(input.to instanceof Date) || Number.isNaN(input.to.getTime()) || input.to <= input.from) {
    return []
  }

  const { data, error } = await supabase.rpc('list_bookable_slots', {
    p_interviewer_profile_id: input.interviewerProfileId,
    p_service_id: serviceId,
    p_from: input.from.toISOString(),
    p_to: input.to.toISOString(),
  })

  if (error) {
    // Availability-only lookups (null service) must not break skill-match pages.
    if (!serviceId && !input.throwOnError) {
      console.error('list_bookable_slots without service failed', error)
      return []
    }
    failAvailability(error)
  }
  return parseBookableSlotRows(data)
}

export async function isSlotStillBookable(input: {
  interviewerProfileId: string
  serviceId?: string | null
  slot: UtcBookableSlot
}): Promise<boolean> {
  const start = new Date(input.slot.startsAtUtc)
  const end = new Date(input.slot.endsAtUtc)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return false

  const slots = await getBookableSlots({
    interviewerProfileId: input.interviewerProfileId,
    serviceId: input.serviceId,
    from: start,
    to: end,
  })

  return Boolean(findSlot(slots, input.slot))
}
