import { inferSkillsFromJob } from './inferJobSkills.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const names = (items: { skill: string }[]) => items.map((item) => item.skill)

const opsJd = `We are looking for an Operations Coordinator to join our Bengaluru office.
You will schedule deliveries with vendors, track inventory levels, and prepare weekly reports for the leadership team.
Coordinate with internal teams to streamline order processing and resolve customer complaints quickly.`
const ops = inferSkillsFromJob(opsJd, 'Operations Coordinator')
const opsNames = names(ops)
expect(ops.length >= 6, `ops JD infers several skills (got ${JSON.stringify(opsNames)})`)
for (const skill of ['Scheduling', 'Vendor Management', 'Inventory Management', 'Reporting', 'Process Improvement', 'Customer Service']) {
  expect(opsNames.includes(skill), `ops JD infers ${skill} (got ${JSON.stringify(opsNames)})`)
}
expect(!opsNames.some((skill) => /operations coordinator/i.test(skill)), 'title is not returned as a skill')
expect(
  ops.every((item) => item.evidence.length > 0 && (opsJd.includes(item.evidence.replace(/…$/, '')) || item.evidence === 'Operations Coordinator')),
  'every inferred skill quotes the title or a JD line',
)

const untitled = inferSkillsFromJob(
  'We are hiring a Frontend Developer to build responsive pages and work closely with designers.',
  '',
)
expect(names(untitled).includes('React') && names(untitled).includes('JavaScript'), 'role named in the JD opening is used when the title is blank')

const finance = inferSkillsFromJob('Prepare month-end reconciliation, process vendor invoices and file GST returns.', 'Accounts Executive')
for (const skill of ['Accounting', 'Reconciliation', 'Invoicing', 'Taxation']) {
  expect(names(finance).includes(skill), `finance JD infers ${skill} (got ${JSON.stringify(names(finance))})`)
}

expect(inferSkillsFromJob('Apply this week.', '').length === 0, 'nothing to infer from an empty posting')

console.log('inferJobSkills.check passed')
