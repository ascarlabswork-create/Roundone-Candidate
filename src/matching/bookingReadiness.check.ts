import { preferredDateRangeError } from '../lib/dates.ts'
import { bookingStatusMessage, classifyBookingReadiness } from './bookingReadiness.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const now = new Date('2026-10-01T00:00:00.000Z')

const pythonSlot = {
  startsAtUtc: '2026-10-05T04:30:00.000Z',
  endsAtUtc: '2026-10-05T05:30:00.000Z',
}

expect(
  classifyBookingReadiness({
    serviceCount: 0,
    slots: [pythonSlot],
    timezone: 'Asia/Kolkata',
  }) === 'ready',
  'availability without a published service is still bookable',
)

expect(
  classifyBookingReadiness({
    serviceCount: 1,
    slots: [],
    timezone: 'Asia/Kolkata',
  }) === 'no_availability',
  'a service without slots is not bookable',
)

expect(
  classifyBookingReadiness({
    serviceCount: 1,
    slots: [pythonSlot],
    timezone: 'Asia/Kolkata',
    preferredDate: '2026-10-01',
    preferredDateEnd: '2026-10-15',
    now,
  }) === 'ready',
  'a slot inside the preferred range can be booked',
)

expect(
  classifyBookingReadiness({
    serviceCount: 1,
    slots: [pythonSlot],
    timezone: 'Asia/Kolkata',
    preferredDate: '2026-09-10',
    preferredDateEnd: '2026-09-20',
    now,
  }) === 'ready',
  'a preferred range that is already over does not hide open slots',
)

expect(
  classifyBookingReadiness({
    serviceCount: 1,
    slots: [pythonSlot],
    timezone: 'Asia/Kolkata',
    preferredDate: '2026-11-01',
    preferredDateEnd: '2026-11-15',
    now,
  }) === 'outside_range',
  'a slot outside the preferred range is hidden from booking',
)

const chicagoEvening = {
  startsAtUtc: '2026-10-05T23:00:00.000Z',
  endsAtUtc: '2026-10-06T00:00:00.000Z',
}

expect(
  classifyBookingReadiness({
    serviceCount: 1,
    slots: [chicagoEvening],
    timezone: 'Asia/Kolkata',
    preferredDate: '2026-10-06',
    preferredDateEnd: '2026-10-06',
    now,
  }) === 'ready',
  'a Central Time evening is the next morning in India and stays bookable',
)

expect(
  classifyBookingReadiness({
    serviceCount: 1,
    slots: [chicagoEvening],
    timezone: 'America/Chicago',
    preferredDate: '2026-10-06',
    preferredDateEnd: '2026-10-06',
    now,
  }) === 'outside_range',
  'the same instant is still 5 October in Central Time',
)

expect(
  Boolean(bookingStatusMessage('no_service')?.detail?.toLowerCase().includes('booking')),
  'no-service copy still points candidates to booking',
)
expect(
  classifyBookingReadiness({
    serviceCount: 0,
    slots: [],
    timezone: 'Asia/Kolkata',
  }) === 'no_availability',
  'no slots without a service means availability is missing',
)
expect(
  Boolean(bookingStatusMessage('no_availability')?.detail?.toLowerCase().includes('availability')),
  'no-availability copy',
)
expect(bookingStatusMessage('no_service')?.headline === 'Matched by skills', 'skill match stays visible')
expect(bookingStatusMessage('ready') === null, 'ready matches show the book action')
expect(preferredDateRangeError('2026-10-01', '2026-10-15') === null, 'a valid preferred range is accepted')
expect(preferredDateRangeError('2026-10-15', '2026-10-01') !== null, 'an end date before the start is rejected')
expect(preferredDateRangeError('', '') === null, 'an empty range means any day')

console.log('booking readiness checks passed')
