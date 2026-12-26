import { topicKey, type PreparationPriority, type PreparationTopic } from './aiModel.ts'

export type ScheduleTaskKind = 'learn' | 'practice' | 'interview'

export type ScheduleTask = {
  id: string
  topic: string
  subtopic: string
  objective: string
  minutes: number
  kind: ScheduleTaskKind
  priority: PreparationPriority
}

export type ScheduleDay = { index: number; date: string; minutes: number; tasks: ScheduleTask[] }

export type StudySettings = { minutesPerDay: number; interviewDate: string }

export type Schedule = {
  days: ScheduleDay[]
  remainingMinutes: number
  /** Tasks that do not fit before the interview date, lowest priority first to drop. */
  overflow: ScheduleTask[]
  availableDays: number | null
  deadlinePassed: boolean
}

export const STUDY_MINUTES_OPTIONS = [30, 45, 60, 90, 120, 180] as const
export const DEFAULT_STUDY_SETTINGS: StudySettings = { minutesPerDay: 60, interviewDate: '' }
export const MOCK_TASK_ID = 'mock-interview'

export function taskId(topic: string, subtopic: string) {
  return `${topicKey(topic)}::${topicKey(subtopic)}`
}

/** One task per subtopic in plan order, closed by an AI Interview on the highest-priority topics. */
export function planTasks(topics: PreparationTopic[]): ScheduleTask[] {
  const tasks: ScheduleTask[] = topics.flatMap((topic) =>
    topic.subtopics.map((sub) => ({
      id: taskId(topic.topic, sub.name),
      topic: topic.topic,
      subtopic: sub.name,
      objective: sub.objective,
      minutes: sub.minutes,
      kind: sub.kind,
      priority: topic.priority,
    })),
  )
  if (tasks.length === 0) return tasks
  const high = topics.filter((topic) => topic.priority === 'high')
  const mockTopics = (high.length > 0 ? high : topics).slice(0, 4).map((topic) => topic.topic)
  tasks.push({
    id: MOCK_TASK_ID,
    topic: mockTopics.join(', '),
    subtopic: 'AI Interview on your priority topics',
    objective: `Answer timed interview questions on ${mockTopics.join(', ')} and review the feedback.`,
    minutes: Math.min(45, Math.max(20, mockTopics.length * 10)),
    kind: 'interview',
    priority: 'high',
  })
  return tasks
}

function parseYmd(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isNaN(date.getTime()) ? null : date
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function toYmd(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Study days strictly before the interview day. */
export function daysUntil(interviewDate: string, today: Date) {
  const target = parseYmd(interviewDate)
  if (!target) return null
  return Math.round((startOfDay(target).getTime() - startOfDay(today).getTime()) / 86_400_000)
}

function pack(tasks: ScheduleTask[], minutesPerDay: number, today: Date): ScheduleDay[] {
  const days: ScheduleDay[] = []
  for (const task of tasks) {
    let current = days[days.length - 1]
    if (!current || (current.tasks.length > 0 && current.minutes + task.minutes > minutesPerDay)) {
      const date = startOfDay(today)
      date.setDate(date.getDate() + days.length)
      current = { index: days.length, date: toYmd(date), minutes: 0, tasks: [] }
      days.push(current)
    }
    current.tasks.push(task)
    current.minutes += task.minutes
  }
  return days
}

export function buildSchedule(
  tasks: ScheduleTask[],
  done: ReadonlySet<string>,
  settings: StudySettings,
  today = new Date(),
): Schedule {
  const minutesPerDay = Math.max(15, settings.minutesPerDay || DEFAULT_STUDY_SETTINGS.minutesPerDay)
  const remaining = tasks.filter((task) => !done.has(task.id))
  const remainingMinutes = remaining.reduce((sum, task) => sum + task.minutes, 0)
  const until = settings.interviewDate ? daysUntil(settings.interviewDate, today) : null
  const deadlinePassed = until != null && until <= 0
  const availableDays = until != null && until > 0 ? until : null

  if (availableDays == null) {
    return { days: pack(remaining, minutesPerDay, today), remainingMinutes, overflow: [], availableDays, deadlinePassed }
  }

  const mock = remaining.find((task) => task.kind === 'interview')
  const study = remaining.filter((task) => task !== mock)
  const budget = availableDays * minutesPerDay - (mock?.minutes ?? 0)
  const selected: ScheduleTask[] = []
  const overflow: ScheduleTask[] = []
  let used = 0
  for (const task of study) {
    if (used + task.minutes <= budget) {
      selected.push(task)
      used += task.minutes
    } else overflow.push(task)
  }
  if (mock) selected.push(mock)

  let days = pack(selected, minutesPerDay, today)
  while (days.length > availableDays) {
    const dropIndex = selected.findLastIndex((task) => task.kind !== 'interview')
    if (dropIndex < 0) break
    overflow.unshift(...selected.splice(dropIndex, 1))
    days = pack(selected, minutesPerDay, today)
  }
  return { days, remainingMinutes, overflow, availableDays, deadlinePassed }
}

export function formatMinutes(minutes: number) {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}
