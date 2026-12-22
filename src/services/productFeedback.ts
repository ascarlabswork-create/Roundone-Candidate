import { supabase } from '../lib/supabase.ts'

export const PRODUCT_FEEDBACK_MAIL = 'support@jobround.ai'

export type ProductFeedbackPersona = 'candidate' | 'interviewer'

export const PRODUCT_FEEDBACK_TOPICS = [
  { id: 'issue', label: 'Something is broken' },
  { id: 'idea', label: 'Feature idea' },
  { id: 'other', label: 'Something else' },
] as const

export type ProductFeedbackTopic = (typeof PRODUCT_FEEDBACK_TOPICS)[number]['id']

function topicLabel(topic: ProductFeedbackTopic) {
  return PRODUCT_FEEDBACK_TOPICS.find((item) => item.id === topic)?.label ?? topic
}

export function composeProductFeedbackMessage(input: {
  topic: ProductFeedbackTopic
  message: string
  rating: number
}) {
  return `Topic: ${topicLabel(input.topic)}\nRating: ${input.rating}/5\n\n${input.message.trim()}`
}

export function productFeedbackMailto(input: { topic: ProductFeedbackTopic; message: string; rating: number }) {
  const subject = encodeURIComponent('jobround.ai product feedback')
  const body = encodeURIComponent(composeProductFeedbackMessage(input))
  return `mailto:${PRODUCT_FEEDBACK_MAIL}?subject=${subject}&body=${body}`
}

export async function submitProductFeedback(input: {
  persona: ProductFeedbackPersona
  topic: ProductFeedbackTopic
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
    message: composeProductFeedbackMessage({ topic: input.topic, message: note, rating: input.rating }),
  })
  if (error) throw new Error('Could not send feedback. Try again, or email support.')
}
