import type { PracticeDifficulty } from '../practice/aiModel.ts'
import { topicKey, topicsRelate, type PreparationInput, type PreparationTopic } from './aiModel.ts'

/** The selected skill a plan topic belongs to, so drills stay grouped under the candidate's own skill. */
export function skillForTopic(topic: Pick<PreparationTopic, 'topic' | 'subtopics'>, skills: string[]) {
  return (
    skills.find((skill) => topicsRelate(skill, topic.topic)) ??
    skills.find((skill) => topic.subtopics.some((sub) => topicsRelate(skill, sub.name))) ??
    topic.topic
  )
}

/** Practice Topic: a drill for the topic's skill, focused on the topic or one subtopic. */
export function drillHref(
  topic: Pick<PreparationTopic, 'topic' | 'subtopics'>,
  skills: string[],
  difficulty: PracticeDifficulty,
  subtopic?: string,
) {
  const skill = skillForTopic(topic, skills).slice(0, 60)
  const focus = subtopic ?? (topicKey(skill) === topicKey(topic.topic) ? '' : topic.topic)
  const params = new URLSearchParams({ skill })
  if (focus) params.set('topic', focus.slice(0, 120))
  params.set('difficulty', difficulty)
  return `/candidate/practice/drill?${params.toString()}`
}

/** AI Interview: a fresh mock with the plan's role, round, difficulty and topics prefilled. */
export function mockInterviewHref(input: PreparationInput, topics: string[], difficulty: PracticeDifficulty) {
  const unique = [...new Set(topics.map((item) => item.trim()).filter(Boolean))].slice(0, 6)
  const params = new URLSearchParams({ fresh: '1', difficulty })
  if (input.targetRole.trim()) params.set('role', input.targetRole.trim().slice(0, 80))
  if (input.interviewType.trim()) params.set('type', input.interviewType.trim().slice(0, 60))
  if (unique.length > 0) params.set('skills', unique.join(','))
  return `/candidate/practice/mock?${params.toString()}`
}

export function findInterviewersHref(skills: string[]) {
  const unique = [...new Set(skills.map((skill) => skill.trim()).filter(Boolean))].slice(0, 12)
  return unique.length > 0 ? `/candidate/find?${new URLSearchParams({ skills: unique.join(',') }).toString()}` : '/candidate/find'
}

export function resourcesHref(query: string) {
  return `/candidate/resources?${new URLSearchParams({ q: query.trim().slice(0, 80) }).toString()}`
}
