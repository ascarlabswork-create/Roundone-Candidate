import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/Button.tsx'
import { Card, FieldLabel, TextArea } from '../components/ui/primitives.tsx'
import {
  PRODUCT_FEEDBACK_MAIL,
  productFeedbackMailto,
  submitProductFeedback,
} from '../services/productFeedback.ts'

export function ProductFeedbackPage() {
  const [message, setMessage] = useState('')
  const [rating, setRating] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await submitProductFeedback({ persona: 'candidate', message, rating })
      setSent(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not send feedback.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-violet-700">Account</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-navy-950">Feedback</h1>
      <p className="mt-1 text-sm text-slate-600">
        Tell us what is working and what we should improve. This is about jobround.ai, not a mock interview.
      </p>

      <Card className="mt-6 p-5 sm:p-6">
        {sent ? (
          <div>
            <p className="font-medium text-navy-950">Thanks — we received your note.</p>
            <p className="mt-2 text-sm text-slate-600">You can send another message anytime from this page.</p>
            <Button
              className="mt-4"
              variant="outline"
              onClick={() => {
                setSent(false)
                setMessage('')
                setRating(null)
              }}
            >
              Send more feedback
            </Button>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={(event) => void onSubmit(event)}>
            <div>
              <p className="mb-1.5 text-sm font-medium text-slate-800">Rating (optional)</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={rating === value}
                    className={`h-9 w-9 rounded-xl border text-sm font-medium ${
                      rating === value
                        ? 'border-navy-950 bg-navy-950 text-white'
                        : 'border-black/10 bg-white text-navy-950 hover:bg-slate-50'
                    }`}
                    onClick={() => setRating((current) => (current === value ? null : value))}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="product-feedback">Your feedback</FieldLabel>
              <TextArea
                id="product-feedback"
                required
                rows={6}
                maxLength={4000}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="What should we add, fix, or simplify?"
              />
            </div>
            {error ? <p className="text-sm text-red-700">{error}</p> : null}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={busy || !message.trim()}>
                {busy ? 'Sending…' : 'Send feedback'}
              </Button>
              <a
                className="text-sm font-medium text-violet-700 hover:underline"
                href={productFeedbackMailto(message, rating)}
              >
                Email {PRODUCT_FEEDBACK_MAIL}
              </a>
            </div>
          </form>
        )}
      </Card>

      <p className="mt-4 text-sm text-slate-500">
        Interview comments stay on My interviews.{' '}
        <Link to="/candidate/settings" className="font-medium text-violet-700 hover:underline">
          Back to settings
        </Link>
      </p>
    </div>
  )
}
