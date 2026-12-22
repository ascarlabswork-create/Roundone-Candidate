import { supabase } from '../lib/supabase.ts'
import { isUuid } from '../lib/uuid.ts'
import { uniqueCandidateSkillWording } from '../matching/skills.ts'
import {
  BookingError,
  mapBookingError,
  parseCandidateBooking,
  validateCreateBookingInput,
  type CandidateBooking,
  type CreateBookingInput,
} from './bookingModel.ts'
import { toUtcIso } from './bookableSlots.ts'
import { updateCandidatePreferences } from './candidateProfile.ts'
import { getPublicInterviewer, getPublicInterviewerService } from './interviewerPublic.ts'

export type { CandidateBooking, CreateBookingInput } from './bookingModel.ts'
export {
  BookingError,
  formatHoldCountdown,
  isHoldExpired,
  mapBookingError,
  parseCandidateBooking,
  remainingHoldMs,
  sameHeldSlot,
  validateCreateBookingInput,
} from './bookingModel.ts'

export type CandidateBookingView = CandidateBooking & {
  interviewerName: string
  interviewerPhoto: string | null
  serviceName: string
}

const BOOKING_SELECT =
  'id, candidate_profile_id, interviewer_profile_id, service_id, status, starts_at, ends_at, display_timezone, duration_min, session_fee_paise, platform_fee_paise, total_paise, currency, hold_expires_at, mode, rescheduled_from_booking_id'

const BOOKING_LIST_LIMIT = 50

async function requireAuthenticatedUser() {
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) {
    throw new BookingError('unauthenticated', 'Please sign in to complete your booking.')
  }
  return data.user
}

async function persistBookingMatchSkills(bookingId: string, skills: string[]) {
  if (skills.length === 0) return
  try {
    await updateCandidatePreferences({ skills })
  } catch (error) {
    console.error('saving booking match skills to preferences failed', error)
  }
  const { error } = await supabase.rpc('set_booking_match_skills', {
    p_booking_id: bookingId,
    p_skills: skills,
  })
  if (error) {
    console.error('set_booking_match_skills failed', error)
  }
}

export async function refreshOpenBookingMatchSkills(skills: string[]) {
  const next = uniqueCandidateSkillWording(skills)
  if (next.length === 0) return
  const { error } = await supabase.rpc('refresh_open_booking_match_skills', {
    p_skills: next,
  })
  if (error) {
    console.error('refresh_open_booking_match_skills failed', error)
  }
}

export async function createBooking(input: CreateBookingInput): Promise<CandidateBooking> {
  await requireAuthenticatedUser()
  const validation = validateCreateBookingInput(input)
  if (validation) throw new BookingError('validation', validation)

  const startsAtUtc = toUtcIso(input.startsAtUtc)
  if (!startsAtUtc) throw new BookingError('validation', 'Select a date and time before confirming.')

  const serviceId = input.serviceId?.trim() || ''
  const interviewerProfileId = input.interviewerProfileId?.trim() || ''
  const matchSkills = uniqueCandidateSkillWording(input.matchSkills ?? [])

  if (matchSkills.length > 0) {
    try {
      await updateCandidatePreferences({ skills: matchSkills })
    } catch (error) {
      console.error('saving Find skills before booking failed', error)
    }
  }

  const { data, error } = serviceId
    ? await supabase.rpc('create_booking', {
        p_service_id: serviceId,
        p_starts_at: startsAtUtc,
        p_display_timezone: input.displayTimezone.trim(),
      })
    : await supabase.rpc('create_booking_from_availability', {
        p_interviewer_profile_id: interviewerProfileId,
        p_starts_at: startsAtUtc,
        p_display_timezone: input.displayTimezone.trim(),
        p_duration_min: input.durationMin ?? 45,
      })

  if (error) {
    console.error(serviceId ? 'create_booking failed' : 'create_booking_from_availability failed', error)
    throw mapBookingError(error)
  }

  const booking = parseCandidateBooking(data)
  if (!booking) {
    throw new BookingError('rpc', 'Unable to create your booking. Please try again.')
  }
  await persistBookingMatchSkills(booking.id, matchSkills)
  return booking
}

function mapListError(error: unknown) {
  const mapped = mapBookingError(error)
  if (mapped.code === 'unauthenticated') return mapped
  if (mapped.code === 'network') {
    return new BookingError('network', 'Unable to load your interviews. Check your connection.')
  }
  return new BookingError('rpc', 'Unable to load your interviews. Please try again.')
}

export async function countCandidateBookings(statuses: string[]): Promise<number> {
  await requireAuthenticatedUser()
  let query = supabase.from('bookings').select('id', { count: 'exact', head: true })
  if (statuses.length === 1) query = query.eq('status', statuses[0])
  else if (statuses.length > 1) query = query.in('status', statuses)

  const { count, error } = await query
  if (error) {
    console.error('countCandidateBookings failed', error)
    throw mapListError(error)
  }
  return count ?? 0
}

export async function listCandidateBookingsWhere(options: {
  statuses: string[]
  ascending?: boolean
  limit: number
}): Promise<CandidateBooking[]> {
  await requireAuthenticatedUser()
  let query = supabase
    .from('bookings')
    .select(BOOKING_SELECT)
    .order('starts_at', { ascending: options.ascending ?? false })
    .limit(options.limit)
  if (options.statuses.length === 1) query = query.eq('status', options.statuses[0])
  else if (options.statuses.length > 1) query = query.in('status', options.statuses)

  const { data, error } = await query
  if (error) {
    console.error('listCandidateBookingsWhere failed', error)
    throw mapListError(error)
  }
  if (!Array.isArray(data)) return []
  return data.flatMap((row) => {
    const booking = parseCandidateBooking(row)
    return booking ? [booking] : []
  })
}

export async function listCandidateBookings(): Promise<CandidateBooking[]> {
  return listCandidateBookingsWhere({
    statuses: [],
    ascending: false,
    limit: BOOKING_LIST_LIMIT,
  })
}

export async function getCandidateBooking(bookingId: string): Promise<CandidateBooking> {
  await requireAuthenticatedUser()
  if (!isUuid(bookingId)) {
    throw new BookingError('not_found', 'We could not find that booking.')
  }

  const { data, error } = await supabase
    .from('bookings')
    .select(BOOKING_SELECT)
    .eq('id', bookingId)
    .maybeSingle()

  if (error) {
    console.error('getCandidateBooking failed', error)
    throw mapBookingError(error)
  }

  const booking = parseCandidateBooking(data)
  if (!booking) {
    throw new BookingError('not_found', 'We could not find that booking.')
  }
  return booking
}

export async function getCandidateBookingView(bookingId: string): Promise<CandidateBookingView> {
  const booking = await getCandidateBooking(bookingId)
  let interviewerName = 'Interviewer'
  let interviewerPhoto: string | null = null
  let serviceName = booking.serviceId ? 'Interview' : 'Mock interview'
  try {
    const interviewer = await getPublicInterviewer(booking.interviewerProfileId)
    interviewerName = interviewer?.name ?? interviewerName
    interviewerPhoto = interviewer?.photo ?? null
    if (booking.serviceId) {
      const service = await getPublicInterviewerService(booking.serviceId)
      serviceName = service?.name ?? serviceName
    }
  } catch (error) {
    console.error('getCandidateBookingView extras failed', error)
  }
  return {
    ...booking,
    interviewerName,
    interviewerPhoto,
    serviceName,
  }
}
