import { skillsFromJobDescription } from './extractJobSkills.ts'
import { filterInterviewJobSkills, isJunkJobSkill } from './jobSkillFilter.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const accentureJd = `Record to Report Ops Senior Analyst
Accenture
Business Process Delivery

Qualifications
BCom / MCom / Master of Business Administration

You are likely to have some interaction with clients and/or Accenture management
or team

Required skills:
Excel, SQL, Power BI, Accounting, Reconciliation, Financial Reporting, Classical Reports, Python
`

const junkSeed = [
  'Business Process Delivery',
  'BCom',
  'MCom',
  'Master of Business Administration',
  'or Accenture management',
  'or team',
  'Classical Reports',
]

expect(isJunkJobSkill('BCom'), 'BCom is not an interview skill')
expect(isJunkJobSkill('or Accenture management'), 'sentence fragment is not a skill')
expect(isJunkJobSkill('or team'), 'or team is not a skill')
expect(isJunkJobSkill('Business Process Delivery'), 'delivery area is not a skill')

const extracted = skillsFromJobDescription(accentureJd, 'Record to Report Ops Senior Analyst', junkSeed)
for (const junk of junkSeed.filter((skill) => skill !== 'Classical Reports')) {
  expect(!extracted.some((skill) => skill.toLowerCase() === junk.toLowerCase()), `dropped junk skill ${junk}`)
}
expect(extracted.includes('Excel'), 'Excel kept from JD')
expect(extracted.includes('SQL'), 'SQL kept from JD')
expect(extracted.includes('Power BI'), 'Power BI kept from JD')
expect(extracted.includes('Python'), 'Python kept from JD')
expect(extracted.includes('Accounting'), 'Accounting kept from JD')
expect(extracted.includes('Reconciliation'), 'Reconciliation kept from JD')
expect(extracted.includes('Financial Reporting'), 'Financial Reporting kept from JD')
expect(extracted.includes('Classical Reports'), 'Classical Reports kept only because the JD names it')

const techJd = 'Must Have Skills: React, TypeScript, SAP UI5 Development. Communication is important.'
const techSkills = skillsFromJobDescription(techJd, 'Frontend Engineer', ['BCom', 'or team'])
expect(techSkills.includes('React') && techSkills.includes('TypeScript'), 'software JD keeps named skills')
expect(!techSkills.includes('BCom') && !techSkills.includes('or team'), 'software JD drops junk seed')
expect(!techSkills.some((skill) => /communication/i.test(skill)), 'soft skill dropped')

expect(
  filterInterviewJobSkills(['Python', 'BCom', 'SQL'], 'Need Python and SQL for reporting.').join(',') === 'Python,SQL',
  'filter keeps only JD interview skills',
)

const sapGrcJd = `Project Role : Custom Software Engineer Project Role Description : Develop custom software solutions to design, code, and enhance components across systems or applications. Use modern frameworks and agile practices to deliver scalable, high-performing solutions tailored to specific business needs. Must have skills : SAP Governance Risk and Compliance (SAP GRC) Good to have skills : NA Minimum 5 year(s) of experience is required Educational Qualification : 15 years arts full time education Summary: As a Custom Software Engineer, a typical day involves designing and developing tailored software solutions.`
const sapGrcSkills = skillsFromJobDescription(sapGrcJd, 'Custom Software Engineer', [])
expect(sapGrcSkills.includes('SAP GRC'), 'single-paragraph must-have list extracts SAP GRC')
expect(!sapGrcSkills.some((skill) => /^(na|bcom|mba|custom software engineer)$/i.test(skill)), 'SAP GRC JD does not keep NA, degrees, or the role title')
expect(
  skillsFromJobDescription('Must have skills: Excel, SQL Good to have skills: NA Minimum 2 years', 'Analyst', []).join(',') ===
    'Excel,SQL',
  'inline must-have list keeps named skills and drops NA',
)

console.log('extractJobSkills.check passed')
