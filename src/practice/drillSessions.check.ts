import type { PracticeDrill } from '../data/practiceDrills.ts'
import {
  clearLegacyDrillSessions,
  createDrillSessionStore,
  drillSessionKey,
  isUnfinished,
  type DrillIdentity,
  type SavedPractice,
  type SessionStore,
} from './drillSessions.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

function memoryStore(): SessionStore {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}

function drill(title: string): PracticeDrill {
  return {
    title,
    topic: title,
    difficulty: 'intermediate',
    durationMin: 15,
    questions: [{ id: `${title}-q1`, title: `${title} question`, prompt: `Explain ${title}`, kind: 'conceptual' }],
  } as unknown as PracticeDrill
}

function session(identity: DrillIdentity, patch: Partial<SavedPractice> = {}): SavedPractice {
  return {
    version: 3,
    identity,
    drill: drill(identity.topic || identity.skill),
    started: false,
    done: false,
    index: 0,
    revealed: false,
    notes: '',
    checked: [],
    answers: {},
    languages: {},
    structured: {},
    recap: [],
    reviews: {},
    feedback: {},
    endsAt: null,
    updatedAt: 0,
    ...patch,
  }
}

const objects: DrillIdentity = { skill: 'ABAP', topic: 'ABAP Objects', difficulty: 'intermediate' }
const hana: DrillIdentity = { skill: 'ABAP', topic: 'ABAP on HANA', difficulty: 'intermediate' }
const objectsAdvanced: DrillIdentity = { ...objects, difficulty: 'advanced' }
const hanaSkill: DrillIdentity = { skill: 'ABAP on HANA', topic: '', difficulty: 'intermediate' }
const objectsSkill: DrillIdentity = { skill: 'ABAP Objects', topic: '', difficulty: 'intermediate' }
const future = Date.now() + 10 * 60_000

// The reported bug: an in-progress "ABAP on HANA" drill must not surface for "ABAP Objects".
{
  const store = createDrillSessionStore('cand-1', memoryStore())
  store.write(session(hana, { started: true, index: 2, endsAt: future, answers: { a: 'hana answer' } }))
  expect(store.read(objects) === null, 'ABAP Objects has no session while only ABAP on HANA is in progress')
  expect(store.read(hana)?.index === 2, 'ABAP on HANA restores its own question index')
  expect(store.read(hana)?.answers.a === 'hana answer', 'ABAP on HANA restores its own answers')

  store.write(session(hanaSkill, { started: true, endsAt: future }))
  expect(store.read(objectsSkill) === null, 'Separate skills never share a session')

  store.write(session(objects, { started: true, endsAt: future + 1 }))
  expect(store.read(hana)?.index === 2 && store.read(hana)?.endsAt === future, 'Starting another topic does not reset HANA')
  expect(store.read(objects)?.endsAt === future + 1, 'ABAP Objects keeps its own timer')
  expect(store.read(objects)?.drill.topic === 'ABAP Objects', 'ABAP Objects keeps its own questions')
}

// Difficulty is part of the identity; skill and topic ignore case and spacing.
{
  const store = createDrillSessionStore('cand-1', memoryStore())
  store.write(session(objects, { started: true, endsAt: future }))
  expect(store.read(objectsAdvanced) === null, 'Same topic at another difficulty is a separate drill')
  expect(store.read({ skill: ' abap ', topic: 'abap   objects', difficulty: 'intermediate' }) != null, 'Identity ignores case and spacing')
  store.write(session(objectsAdvanced, { started: true, done: true }))
  expect(store.read(objects)?.done === false, 'Finishing the advanced drill does not complete the intermediate one')
  expect(store.forSkill('ABAP').length === 2, 'Both drills are listed for the skill')
  store.remove(objectsAdvanced)
  expect(store.read(objects) != null && store.read(objectsAdvanced) == null, 'Removing one drill keeps the other')
}

// Candidates never see each other's drills on a shared browser.
{
  const storage = memoryStore()
  const a = createDrillSessionStore('cand-a', storage)
  const b = createDrillSessionStore('cand-b', storage)
  a.write(session(objects, { started: true, endsAt: future }))
  expect(b.read(objects) === null && b.list().length === 0, 'Another candidate does not inherit the session')
}

// Resume only for started, unfinished drills whose timer is still running.
expect(isUnfinished(session(objects, { started: true, endsAt: future })), 'Running drill is resumable')
expect(!isUnfinished(session(objects)), 'Generated but not started is Start, not Resume')
expect(!isUnfinished(session(objects, { started: true, done: true })), 'Completed drill is not resumable')
expect(!isUnfinished(session(objects, { started: true, endsAt: Date.now() - 1000 })), 'Timed-out drill is not resumable')

// Corrupted, mismatched, or old-format entries are ignored.
{
  const storage = memoryStore()
  const store = createDrillSessionStore('cand-1', storage)
  storage.setItem(drillSessionKey('cand-1', objects), '{not json')
  expect(store.read(objects) === null && store.list().length === 0, 'Corrupted entry is ignored')
  storage.setItem(drillSessionKey('cand-1', objects), JSON.stringify(session(hana)))
  expect(store.read(objects) === null, 'Entry whose identity does not match its key is ignored')
  storage.setItem(drillSessionKey('cand-1', hana), JSON.stringify({ ...session(hana), version: 2 }))
  expect(store.read(hana) === null, 'Old-format entry is ignored')
}

// Pruning keeps unfinished drills and drops the oldest finished ones.
{
  const store = createDrillSessionStore('cand-1', memoryStore())
  const keep: DrillIdentity = { skill: 'ABAP', topic: 'keep me', difficulty: 'beginner' }
  store.write(session(keep, { started: true, endsAt: future }))
  for (let i = 0; i < 45; i++) {
    store.write(session({ skill: 'ABAP', topic: `done ${i}`, difficulty: 'beginner' }, { started: true, done: true }))
  }
  expect(store.list().length === 40, 'At most 40 drills are kept per candidate')
  expect(store.read(keep) != null, 'Unfinished drill survives pruning')
}

// Legacy tab-scoped per-skill entries are cleared; other keys are left alone.
{
  const tab = memoryStore()
  tab.setItem('roundone.practice.drill.abap', '{}')
  tab.setItem('roundone.booking', '{}')
  clearLegacyDrillSessions(tab)
  expect(tab.getItem('roundone.practice.drill.abap') === null && tab.getItem('roundone.booking') === '{}', 'Only legacy drill keys are cleared')
}

console.log('drillSessions checks passed')
