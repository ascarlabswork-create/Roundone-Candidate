import { supabase } from '../lib/supabase.ts'

export const PRODUCT_FEEDBACK_MAIL = 'support@jobround.ai'

export type ProductFeedbackPersona = 'candidate' | 'interviewer'

export function productFeedbackMailto(message: string, rating: number | null) {
  const subject = encodeURIComponent('jobround.ai product feedback')
  const lines = [
    rating ? `Rating: ${rating}/5` : null,
    message.trim(),
  ].filter(Boolean)
  const body = encodeURIComponent(lines.join('\n\n'))
  return `mailto:${PRODUCT_FEEDBACK_MAIL}?subject=${subject}&body=${body}`
}

export async function submitProductFeedback(input: {
  persona: ProductFeedbackPersona
  message: string
  rating: number | null
}) {
  const message = input.message.trim()
  if (!message) throw new Error('Write a short note before sending.')
  if (message.length > 4000) throw new Error('Keep feedback under 4000 characters.')
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()
  if (userError || !user) throw new Error('Sign in to send feedback.')

  const { error } = await supabase.from('product_feedback').insert({
    user_id: user.id,
    persona: input.persona,
    rating: input.rating,
    message,
  })
  if (error) throw new Error('Could not send feedback. Try again, or email support.')
}
