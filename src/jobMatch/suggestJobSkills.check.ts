import { skillsFromJobDescription } from './extractJobSkills.ts'
import { suggestSkillsFromJobLines } from './suggestJobSkills.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const silentJd = `Operations coordinator
This posting asks for communication with clients and managers. No named interview tools are listed.`

expect(skillsFromJobDescription(silentJd, 'Operations coordinator', []).length === 0, 'silent JD extracts no required skills')
const silentSuggestions = suggestSkillsFromJobLines(silentJd, 'Operations coordinator')
expect(silentSuggestions.includes('Communication'), 'line scan suggests communication named in the JD')
expect(!silentSuggestions.some((skill) => /^(java|python|sql|excel)$/i.test(skill)), 'line scan does not invent unnamed tools')
expect(!silentSuggestions.some((skill) => /operations coordinator/i.test(skill)), 'job title is not suggested as a skill')

const namedJd = 'Required skills: Excel, SQL, Power BI.'
expect(skillsFromJobDescription(namedJd, 'Analyst', []).includes('Excel'), 'named tools stay extracted skills')

const dutyJd = `Finance associate
Prepare month-end reconciliation and financial reporting for the close.`
expect(skillsFromJobDescription(dutyJd, 'Finance associate', []).length === 0, 'duty JD has no catalog skill names')
const dutySuggestions = suggestSkillsFromJobLines(dutyJd, 'Finance associate')
expect(dutySuggestions.includes('Reconciliation'), 'reconciliation line suggests Reconciliation')
expect(dutySuggestions.includes('Financial Reporting'), 'financial reporting line suggests Financial Reporting')
expect(!dutySuggestions.includes('MBA') && !dutySuggestions.includes('BCom'), 'degrees are not suggested')

const emptyJd = 'We are hiring a coordinator for the Bengaluru office. Apply this week.'
expect(suggestSkillsFromJobLines(emptyJd, 'Coordinator').length === 0, 'a JD with no skill lines suggests nothing')

console.log('suggestJobSkills.check passed')
