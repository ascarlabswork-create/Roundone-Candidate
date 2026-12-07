import { classifyPracticeTurnIntent } from './turnIntent.ts'

/** Lightweight assertions kept in-repo; run with: npx tsx src/practice/turnIntent.test.ts */
const skips = [
  "skip I don't know",
  'as I do not know this answer',
  'can you ask other question',
  'thank you',
  "I don't know anything",
  'idk',
  'next question',
]

for (const sample of skips) {
  if (classifyPracticeTurnIntent(sample) !== 'skip') {
    throw new Error(`expected skip for: ${sample}`)
  }
}

if (
  classifyPracticeTurnIntent(
    'I would skip the cache layer and write through to Postgres with a migration lock',
  ) !== 'answer'
) {
  throw new Error('expected real technical answer to stay scored')
}
