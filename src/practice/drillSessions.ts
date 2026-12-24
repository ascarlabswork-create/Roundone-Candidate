import type { DrillDifficulty, PracticeDrill } from '../data/practiceDrills.ts'
import type { CodingLanguage } from './codingLanguages.ts'
import type { CodeReview } from './drillSpec.ts'
import type { PracticeAiFeedback } from './aiModel.ts'

/** What makes two drills "the same drill": candidate-chosen skill, topic, and difficulty. */
export type DrillIdentity = {
  skill: string
  topic: string
  difficulty: DrillDifficulty
}

export type SessionAnswer = {
  questionId: string
  text: string
  covered: string[]
  missed: string[]
}

export type ReviewEntry = { code: string; review: CodeReview }

export type SavedPractice = {
  version: 3
  identity: DrillIdentity
  drill: PracticeDrill
  started: boolean
  done: boolean
  index: number
  revealed: boolean
  notes: string
  checked: string[]
  answers: Record<string, string>
  languages: Record<string, CodingLanguage>
  structured: Record<string, Record<string, string>>
  recap: SessionAnswer[]
  reviews: Record<string, ReviewEntry>
  feedback: Record<string, PracticeAiFeedback>
  endsAt: number | null
  updatedAt: number
}

export type SessionStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

const PREFIX = 'jobround.practice.drill.v3'
const MAX_SESSIONS_PER_USER = 40
const LEGACY_SESSION_PREFIXES = ['roundone.practice.drill.']

function normalizePart(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 120)
}

export function normalizeIdentity(identity: DrillIdentity): DrillIdentity {
  return {
    skill: normalizePart(identity.skill),
    topic: normalizePart(identity.topic),
    difficulty: identity.difficulty,
  }
}

export function sameDrill(a: DrillIdentity, b: DrillIdentity) {
  const left = normalizeIdentity(a)
  const right = normalizeIdentity(b)
  return left.skill === right.skill && left.topic === right.topic && left.difficulty === right.difficulty
}

function userPrefix(userId: string) {
  return `${PREFIX}.${encodeURIComponent(userId || 'anonymous')}.`
}

export function drillSessionKey(userId: string, identity: DrillIdentity) {
  const id = normalizeIdentity(identity)
  return `${userPrefix(userId)}${encodeURIComponent(JSON.stringify([id.skill, id.topic, id.difficulty]))}`
}

/** Started, not finished, and the timer has not run out — the only state that offers Resume. */
export function isUnfinished(session: SavedPractice, now = Date.now()) {
  return session.started && !session.done && (session.endsAt == null || session.endsAt > now)
}

function parseSession(raw: string | null): SavedPractice | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as SavedPractice
    if (value?.version !== 3 || !value.identity || !value.drill?.questions?.length) return null
    return value
  } catch {
    return null
  }
}

function defaultStore(): SessionStore | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function createDrillSessionStore(userId: string, store: SessionStore | null = defaultStore()) {
  function keysForUser() {
    if (!store) return []
    const prefix = userPrefix(userId)
    const keys: string[] = []
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i)
      if (key?.startsWith(prefix)) keys.push(key)
    }
    return keys
  }

  function read(identity: DrillIdentity): SavedPractice | null {
    if (!store) return null
    const session = parseSession(store.getItem(drillSessionKey(userId, identity)))
    // The key already encodes the identity; this guards against hand-edited or corrupted entries.
    return session && sameDrill(session.identity, identity) ? session : null
  }

  function list(): SavedPractice[] {
    if (!store) return []
    return keysForUser()
      .map((key) => parseSession(store.getItem(key)))
      .filter((session): session is SavedPractice => session != null)
      .sort((a, b) => b.updatedAt - a.updatedAt)
  }

  function prune() {
    if (!store) return
    const sessions = list()
    if (sessions.length <= MAX_SESSIONS_PER_USER) return
    // Drop the oldest finished drills first, never an unfinished one unless there is no other choice.
    const now = Date.now()
    const ordered = [...sessions].sort(
      (a, b) => Number(isUnfinished(a, now)) - Number(isUnfinished(b, now)) || a.updatedAt - b.updatedAt,
    )
    for (const session of ordered.slice(0, sessions.length - MAX_SESSIONS_PER_USER)) {
      store.removeItem(drillSessionKey(userId, session.identity))
    }
  }

  function write(session: SavedPractice) {
    if (!store) return
    const payload: SavedPractice = { ...session, updatedAt: Date.now() }
    try {
      store.setItem(drillSessionKey(userId, session.identity), JSON.stringify(payload))
    } catch {
      // Storage full: make room from finished drills and retry once.
      prune()
      try {
        store.setItem(drillSessionKey(userId, session.identity), JSON.stringify(payload))
      } catch {
        return
      }
    }
    prune()
  }

  function remove(identity: DrillIdentity) {
    store?.removeItem(drillSessionKey(userId, identity))
  }

  /** Sessions for one skill (any topic / difficulty), newest first. */
  function forSkill(skill: string) {
    const needle = normalizePart(skill)
    return list().filter((session) => normalizePart(session.identity.skill) === needle)
  }

  return { read, write, remove, list, forSkill }
}

export type DrillSessionStore = ReturnType<typeof createDrillSessionStore>

/** Earlier builds kept one tab-scoped drill per skill; those entries cannot be attributed to a candidate. */
export function clearLegacyDrillSessions(store: SessionStore | null = (() => {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null
  }
})()) {
  if (!store) return
  const stale: string[] = []
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i)
    if (key && LEGACY_SESSION_PREFIXES.some((prefix) => key.startsWith(prefix))) stale.push(key)
  }
  for (const key of stale) store.removeItem(key)
}
