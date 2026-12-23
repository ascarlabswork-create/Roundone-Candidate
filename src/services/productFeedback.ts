import { supabase } from '../lib/supabase.ts'

export const PRODUCT_FEEDBACK_MAIL = 'support@jobround.ai'

export type ProductFeedbackPersona = 'candidate' | 'interviewer'

export const PRODUCT_FEEDBACK_RATINGS = [
  { value: 1, label: 'Very poor' },
  { value: 2, label: 'Poor' },
  { value: 3, label: 'Okay' },
  { value: 4, label: 'Good' },
  { value: 5, label: 'Excellent' },
] as const

export function composeProductFeedbackMessage(input: { message: string; rating: number }) {
  return `Rating: ${input.rating}/5\n\n${input.message.trim()}`
}

export function productFeedbackMailto(input: { message: string; rating: number }) {
  const subject = encodeURIComponent('jobround.ai product feedback')
  const body = encodeURIComponent(composeProductFeedbackMessage(input))
  return `mailto:${PRODUCT_FEEDBACK_MAIL}?subject=${subject}&body=${body}`
}

export async function submitProductFeedback(input: {
  persona: ProductFeedbackPersona
  message: string
  rating: number
}) {
  if (![1, 2, 3, 4, 5].includes(input.rating)) throw new Error('Choose a rating from 1 to 5.')
  const note = input.message.trim()
  if (!note) throw new Error('Write what happened or what we should change.')
  if (note.length > 4000) throw new Error('Keep feedback under 4000 characters.')
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()
  if (userError || !user) throw new Error('Sign in to send feedback.')

  const { error } = await supabase.from('product_feedback').insert({
    user_id: user.id,
    persona: input.persona,
    rating: input.rating,
    message: composeProductFeedbackMessage({ message: note, rating: input.rating }),
  })
  if (error) throw new Error('Could not send feedback. Try again, or email support.')
}
