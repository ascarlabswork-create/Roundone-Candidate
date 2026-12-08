import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  confirmationCallTarget,
  interviewCallHref,
  scheduledInterviewLabel,
  shouldOpenCallOnConfirmation,
} from '../../interview/callModel.ts'
import { supabase } from '../../lib/supabase.ts'
import { useNotifications } from '../../state/notifications.tsx'
import { useSession } from '../../state/session.tsx'
import { useToast } from '../../state/toast.tsx'

type BookingRow = {
  id?: string
  status?: string
  starts_at?: string
}

function eventKey(bookingId: string, status: string, startsAt: string | null) {
  return `${bookingId}:${status}:${startsAt ?? ''}`
}

export function BookingCallListener() {
  const { account } = useSession()
  const { pushToast } = useToast()
  const { refreshUnread } = useNotifications()
  const navigate = useNavigate()
  const location = useLocation()
  const pathRef = useRef(location.pathname)
  const seenRef = useRef(new Set<string>())
  pathRef.current = location.pathname

  useEffect(() => {
    const candidateProfileId = account?.candidate.id
    if (!candidateProfileId) return

    const channel = supabase
      .channel(`bookings-candidate-alerts-${candidateProfileId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'bookings',
          filter: `candidate_profile_id=eq.${candidateProfileId}`,
        },
        (payload) => {
          const next = payload.new as BookingRow
          const previous = payload.old as BookingRow
          const bookingId = typeof next.id === 'string' ? next.id : ''
          const nextStatus = typeof next.status === 'string' ? next.status : ''
          const previousStatus = typeof previous.status === 'string' ? previous.status : ''
          const startsAt = typeof next.starts_at === 'string' ? next.starts_at : null
          if (!bookingId || !nextStatus || nextStatus === previousStatus) return

          const key = eventKey(bookingId, nextStatus, startsAt)
          if (seenRef.current.has(key)) return
          seenRef.current.add(key)
          void refreshUnread()

          if (shouldOpenCallOnConfirmation(previousStatus, nextStatus)) {
            const href = confirmationCallTarget({
              role: 'candidate',
              previousStatus,
              nextStatus,
              bookingId,
              currentPath: pathRef.current,
              startsAt,
              now: new Date(),
            })
            if (href) {
              pushToast({
                title: 'Interview accepted',
                message: 'Your interviewer accepted. Connecting you to the room…',
                tone: 'success',
                href,
                actionLabel: 'Join now',
                durationMs: 10000,
              })
              navigate(href)
              return
            }
            pushToast({
              title: 'Interview confirmed',
              message: `Scheduled for ${scheduledInterviewLabel(startsAt)}.`,
              tone: 'success',
              href: interviewCallHref(bookingId),
              actionLabel: 'View interview',
              durationMs: 10000,
            })
            return
          }

          if (nextStatus === 'rejected') {
            pushToast({
              title: 'Booking rejected',
              message: 'The interviewer declined this request. You can book another time.',
              tone: 'danger',
              href: '/candidate/interviews',
              actionLabel: 'My interviews',
              durationMs: 12000,
            })
            return
          }

          if (nextStatus === 'cancelled') {
            pushToast({
              title: 'Interview cancelled',
              message: 'This booking was cancelled. Open My Interviews for details.',
              tone: 'warning',
              href: '/candidate/interviews',
              actionLabel: 'My interviews',
              durationMs: 12000,
            })
            return
          }

          if (nextStatus === 'rescheduled' || nextStatus === 'expired') {
            pushToast({
              title: nextStatus === 'rescheduled' ? 'Interview rescheduled' : 'Booking expired',
              message:
                nextStatus === 'rescheduled'
                  ? 'Your interviewer moved this interview. Check My Interviews for the new time.'
                  : 'This booking request expired before it was confirmed.',
              tone: 'warning',
              href: '/candidate/interviews',
              actionLabel: 'My interviews',
              durationMs: 12000,
            })
          }
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'bookings',
          filter: `candidate_profile_id=eq.${candidateProfileId}`,
        },
        (payload) => {
          const next = payload.new as BookingRow
          const bookingId = typeof next.id === 'string' ? next.id : ''
          const status = typeof next.status === 'string' ? next.status : ''
          if (!bookingId || status !== 'requested') return
          const key = eventKey(bookingId, 'requested', typeof next.starts_at === 'string' ? next.starts_at : null)
          if (seenRef.current.has(key)) return
          seenRef.current.add(key)
          void refreshUnread()
          // Own booking create already lands on confirmation; still surface a site-wide cue.
          if (!pathRef.current.includes('/candidate/booking/confirmation')) {
            pushToast({
              title: 'Booking submitted',
              message: 'Your request was sent. We’ll notify you when the interviewer responds.',
              tone: 'info',
              href: '/candidate/interviews',
              actionLabel: 'My interviews',
              durationMs: 8000,
            })
          }
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [account?.candidate.id, navigate, pushToast, refreshUnread])

  return null
}
