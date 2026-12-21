import { skillDisplayName } from '../matching/skillCanonical.ts'

export type InferredJobSkill = {
  skill: string
  /** Text from the job title or description that implies this skill. */
  evidence: string
}

const MAX_INFERRED = 10
const MAX_FROM_ROLE = 5

/** Generic traits and work habits: true of every job, so they never count as interview skills. */
const GENERIC_TRAIT =
  /^(?:(?:effective |strong |good |excellent |written |verbal |cross[- ]functional |team )?(?:communication|collaboration|teamwork|team ?work|team player|coordination|documentation|problem[- ]solving|critical thinking|analytical (?:skills|thinking)|attention to detail|time management|multitasking|multi-tasking|organi[sz]ation(?:al skills)?|adaptability|flexibility|interpersonal skills|self[- ]motivated|work ethic|ownership|accountability|creativity|learning|quick learner|positive attitude|coordination skills)(?: skills)?)$/i

export function isGenericTrait(skill: string) {
  return GENERIC_TRAIT.test(skill.trim().replace(/\s+/g, ' '))
}

/** Core interview skills for a role, keyed by words in the job title (or the opening of the JD). */
const ROLE_PROFILES: Array<{ pattern: RegExp; skills: string[] }> = [
  { pattern: /\bfront[- ]?end\b|\bui developer\b|\breact (?:developer|engineer)\b/i, skills: ['JavaScript', 'React', 'HTML', 'CSS', 'TypeScript'] },
  { pattern: /\bback[- ]?end\b/i, skills: ['REST APIs', 'SQL', 'System Design', 'Microservices', 'Data Structures'] },
  { pattern: /\bfull[- ]?stack\b/i, skills: ['JavaScript', 'React', 'Node.js', 'REST APIs', 'SQL'] },
  { pattern: /\bandroid\b/i, skills: ['Android', 'Kotlin', 'Java', 'Mobile App Development'] },
  { pattern: /\bios\b|\biphone\b/i, skills: ['iOS', 'Swift', 'Mobile App Development'] },
  { pattern: /\bmobile (?:app )?(?:developer|engineer)\b|\bflutter\b|\breact native\b/i, skills: ['Mobile App Development', 'Flutter', 'React Native'] },
  { pattern: /\bdata scien|\bmachine learning\b|\bml engineer\b|\bai engineer\b|\bai\/ml\b/i, skills: ['Python', 'Machine Learning', 'Statistics', 'SQL', 'Deep Learning'] },
  { pattern: /\bdata engineer/i, skills: ['SQL', 'Python', 'ETL', 'Data Pipelines', 'Apache Spark'] },
  { pattern: /\bdata analyst\b|\bbusiness intelligence\b|\bbi (?:analyst|developer)\b|\breporting analyst\b|\bmis\b/i, skills: ['SQL', 'Excel', 'Data Analysis', 'Data Visualization', 'Power BI'] },
  { pattern: /\bdevops\b|\bsite reliability\b|\bsre\b|\bplatform engineer\b/i, skills: ['CI/CD', 'Docker', 'Kubernetes', 'Linux', 'AWS'] },
  { pattern: /\bcloud (?:engineer|architect|administrator)\b/i, skills: ['AWS', 'Azure', 'Cloud Architecture', 'Networking', 'Linux'] },
  { pattern: /\b(?:qa|quality assurance|test(?:ing)?|sdet)\b.*\b(?:engineer|analyst|lead|tester)\b|\btester\b|\bsdet\b/i, skills: ['Software Testing', 'Test Automation', 'Selenium', 'API Testing', 'Test Case Design'] },
  { pattern: /\bsecurity\b|\bcyber\b|\bsoc analyst\b|\bpenetration\b/i, skills: ['Cybersecurity', 'Network Security', 'Incident Response', 'Vulnerability Assessment', 'SIEM'] },
  { pattern: /\bnetwork (?:engineer|administrator|admin)\b/i, skills: ['Networking', 'TCP/IP', 'Routing and Switching', 'Firewalls'] },
  { pattern: /\bsystem(?:s)? administrator\b|\bsysadmin\b|\bit support\b|\bdesktop support\b|\bhelp ?desk\b/i, skills: ['Troubleshooting', 'Windows Server', 'Linux', 'Active Directory', 'Networking'] },
  { pattern: /\bsalesforce\b/i, skills: ['Salesforce', 'Apex', 'CRM'] },
  { pattern: /\bsap\b/i, skills: ['SAP'] },
  { pattern: /\b(?:software|application|java|python|\.net|golang|web)\s+(?:developer|engineer|programmer)\b|\bsde\b|\bprogrammer\b|\bsoftware engineer/i, skills: ['Data Structures', 'Algorithms', 'Object-Oriented Programming', 'System Design', 'Git'] },
  { pattern: /\bproduct (?:manager|owner|lead)\b/i, skills: ['Product Management', 'Product Strategy', 'Roadmapping', 'User Research', 'Product Analytics'] },
  { pattern: /\b(?:project|program|delivery) manager\b|\bscrum master\b|\bpmo\b/i, skills: ['Project Management', 'Agile', 'Scrum', 'Stakeholder Management', 'Risk Management'] },
  { pattern: /\bbusiness analyst\b/i, skills: ['Business Analysis', 'Requirements Gathering', 'SQL', 'Process Mapping', 'Stakeholder Management'] },
  { pattern: /\bui\/?ux\b|\bux designer\b|\bproduct designer\b|\bui designer\b|\binteraction designer\b/i, skills: ['UI Design', 'UX Design', 'Figma', 'Wireframing', 'Prototyping'] },
  { pattern: /\bgraphic designer\b|\bvisual designer\b/i, skills: ['Graphic Design', 'Adobe Photoshop', 'Adobe Illustrator', 'Typography'] },
  { pattern: /\bdigital marketing\b|\bmarketing (?:executive|manager|specialist|associate|analyst)\b|\bgrowth marketer\b/i, skills: ['Digital Marketing', 'SEO', 'Social Media Marketing', 'Content Marketing', 'Google Analytics'] },
  { pattern: /\bseo\b/i, skills: ['SEO', 'Keyword Research', 'Google Analytics', 'Content Marketing'] },
  { pattern: /\bcontent writer\b|\bcopywriter\b|\btechnical writer\b|\beditor\b/i, skills: ['Content Writing', 'Copywriting', 'Editing', 'SEO'] },
  { pattern: /\bsales\b|\bbusiness development\b|\baccount executive\b|\bbde\b|\bbdm\b|\binside sales\b/i, skills: ['Sales', 'Lead Generation', 'Negotiation', 'CRM', 'Client Relationship Management'] },
  { pattern: /\bcustomer (?:support|service|success|care)\b|\bsupport executive\b|\bcall cent(?:er|re)\b|\bbpo\b/i, skills: ['Customer Service', 'CRM', 'Ticketing Systems', 'Complaint Handling'] },
  { pattern: /\brecruit|\btalent acquisition\b/i, skills: ['Recruitment', 'Talent Acquisition', 'Sourcing', 'Interviewing', 'Onboarding'] },
  { pattern: /\bhuman resources\b|\bhr (?:executive|manager|generalist|business partner|associate)\b/i, skills: ['HR Operations', 'Employee Relations', 'Recruitment', 'HR Policies', 'Payroll'] },
  { pattern: /\bfinancial analyst\b|\bfp&a\b|\bfinance analyst\b/i, skills: ['Financial Analysis', 'Financial Modeling', 'Excel', 'Budgeting', 'Forecasting'] },
  { pattern: /\baccountant\b|\baccounts (?:executive|assistant|manager)\b|\baccounting\b|\bchartered accountant\b|\bfinance (?:executive|associate)\b/i, skills: ['Accounting', 'Financial Reporting', 'Excel', 'Taxation', 'Reconciliation'] },
  { pattern: /\bsupply chain\b|\blogistics\b|\bprocurement\b|\bpurchase (?:executive|manager)\b|\bwarehouse\b/i, skills: ['Supply Chain Management', 'Logistics', 'Procurement', 'Inventory Management', 'Vendor Management'] },
  { pattern: /\boperations\b|\bops (?:executive|manager|associate)\b/i, skills: ['Operations Management', 'Process Improvement', 'Vendor Management', 'Excel', 'Reporting'] },
  { pattern: /\bcoordinator\b|\badministrat(?:or|ive)\b|\boffice (?:manager|assistant|executive)\b|\bexecutive assistant\b|\bfront office\b/i, skills: ['Scheduling', 'MS Office', 'Excel', 'Calendar Management', 'Data Entry'] },
  { pattern: /\bteacher\b|\btutor\b|\btrainer\b|\bfaculty\b|\blecturer\b|\beducator\b/i, skills: ['Teaching', 'Curriculum Planning', 'Lesson Planning', 'Classroom Management'] },
  { pattern: /\bconsultant\b/i, skills: ['Client Management', 'Business Analysis', 'Stakeholder Management', 'Presentation'] },
]

/** Responsibilities that imply an interviewable skill even when no tool is named. */
const DUTY_CUES: Array<{ skill: string; pattern: RegExp }> = [
  { skill: 'Scheduling', pattern: /\bschedul(?:e|es|ed|ing)\b|\bcalendars?\b/i },
  { skill: 'Vendor Management', pattern: /\bvendors?\b|\bsuppliers?\b/i },
  { skill: 'Inventory Management', pattern: /\binventory\b|\bstock (?:levels?|management)\b/i },
  { skill: 'Reporting', pattern: /\b(?:prepare|prepares|preparing|create|creating|generate|generating|maintain|maintaining)\b[^.]{0,40}\breports?\b|\breporting\b/i },
  { skill: 'Excel', pattern: /\bexcel\b|\bspreadsheets?\b/i },
  { skill: 'Budgeting', pattern: /\bbudget(?:s|ing)?\b/i },
  { skill: 'Forecasting', pattern: /\bforecast(?:s|ing)?\b/i },
  { skill: 'Recruitment', pattern: /\brecruit(?:ing|ment)?\b|\bhiring\b|\bsourc(?:e|ing) candidates\b/i },
  { skill: 'Onboarding', pattern: /\bonboard(?:ing)?\b/i },
  { skill: 'Negotiation', pattern: /\bnegotiat(?:e|es|ed|ing|ion|ions)\b/i },
  { skill: 'Client Relationship Management', pattern: /\bclient relationships?\b|\bcustomer relationships?\b|\bkey accounts?\b|\baccount management\b/i },
  { skill: 'Process Improvement', pattern: /\bprocess improvements?\b|\bstreamlin(?:e|es|ed|ing)\b|\bimprove (?:processes|workflows|efficiency)\b|\boptimi[sz]e (?:processes|workflows|operations)\b/i },
  { skill: 'Compliance', pattern: /\bcomplian(?:ce|t)\b|\bregulatory\b/i },
  { skill: 'Auditing', pattern: /\baudit(?:s|ing|or|ors)?\b/i },
  { skill: 'Logistics', pattern: /\blogistics?\b|\bshipments?\b|\bdispatch(?:es|ing)?\b|\bdeliveries\b/i },
  { skill: 'Procurement', pattern: /\bprocure(?:ment)?\b|\bpurchas(?:e orders?|ing)\b/i },
  { skill: 'Project Management', pattern: /\bproject plans?\b|\bdeadlines?\b|\bmilestones?\b|\bmanage (?:multiple )?projects?\b|\bproject management\b/i },
  { skill: 'Team Leadership', pattern: /\blead (?:a|the) team\b|\bteam (?:lead|management)\b|\bsupervis(?:e|es|ing|ion)\b|\bmentor(?:s|ing)?\b|\bmanage (?:a )?team\b/i },
  { skill: 'Sales', pattern: /\bsales targets?\b|\bquotas?\b|\brevenue targets?\b|\bclos(?:e|ing) deals\b|\bsell(?:ing)?\b/i },
  { skill: 'Lead Generation', pattern: /\blead generation\b|\bgenerat(?:e|ing) leads\b|\bprospect(?:s|ing)?\b|\bcold call(?:s|ing)?\b/i },
  { skill: 'Social Media Marketing', pattern: /\bsocial media\b|\binstagram\b|\blinkedin (?:page|campaigns)\b/i },
  { skill: 'SEO', pattern: /\bseo\b|\bsearch engine optimi[sz]ation\b/i },
  { skill: 'Campaign Management', pattern: /\bcampaigns?\b/i },
  { skill: 'Content Writing', pattern: /\bwrit(?:e|ing) (?:content|blogs?|articles|copy)\b|\bcontent creation\b/i },
  { skill: 'Data Entry', pattern: /\bdata entry\b/i },
  { skill: 'Data Analysis', pattern: /\banaly[sz](?:e|es|ing) (?:data|trends|metrics|performance)\b|\bdata analys[ie]s\b|\binsights\b/i },
  { skill: 'Data Visualization', pattern: /\bdashboards?\b|\bdata visuali[sz]ation\b/i },
  { skill: 'CRM', pattern: /\bcrm\b/i },
  { skill: 'Ticketing Systems', pattern: /\btickets?\b|\bticketing\b/i },
  { skill: 'Troubleshooting', pattern: /\btroubleshoot(?:s|ing)?\b|\bdiagnos(?:e|ing) (?:issues|problems)\b/i },
  { skill: 'Requirements Gathering', pattern: /\bgather(?:ing)? requirements\b|\brequirements? gathering\b|\bbusiness requirements\b/i },
  { skill: 'Software Testing', pattern: /\btest cases?\b|\btest plans?\b|\bregression testing\b|\bmanual testing\b/i },
  { skill: 'Payroll', pattern: /\bpayroll\b/i },
  { skill: 'Taxation', pattern: /\btax(?:es|ation)?\b|\bgst\b|\btds\b/i },
  { skill: 'Invoicing', pattern: /\binvoic(?:e|es|ing)\b|\bbilling\b|\baccounts (?:payable|receivable)\b/i },
  { skill: 'Training', pattern: /\btrain(?:ing)? (?:staff|employees|users|new hires|team members)\b|\bconduct(?:ing)? trainings?\b/i },
  { skill: 'Event Management', pattern: /\bevents?\b.*\b(?:organi[sz]e|plan|manage|coordinate)\b|\b(?:organi[sz]e|plan|manage|coordinate)\b.*\bevents?\b/i },
  { skill: 'Risk Management', pattern: /\brisks?\b/i },
  { skill: 'Contract Management', pattern: /\bcontracts?\b|\bagreements\b/i },
  { skill: 'Customer Service', pattern: /\bcustomer (?:support|service|queries|complaints|issues)\b|\bresolve (?:customer|client) (?:queries|issues|complaints)\b/i },
  { skill: 'Stakeholder Management', pattern: /\bstakeholders?\b/i },
  { skill: 'Presentation', pattern: /\bpresent(?:ations?|ing) (?:to|findings|results)\b|\bpresentations?\b/i },
  { skill: 'Financial Reporting', pattern: /\bfinancial (?:reports?|reporting|statements)\b/i },
  { skill: 'Reconciliation', pattern: /\breconcil(?:e|es|ed|ing|iation|iations)\b/i },
  { skill: 'Bookkeeping', pattern: /\bbookkeep(?:ing|er)?\b|\bledgers?\b/i },
  { skill: 'Quality Control', pattern: /\bquality (?:control|checks?|standards)\b/i },
]

function sentences(text: string) {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .flatMap((line) => line.split(/(?<=[.!?;])\s+/))
    .map((line) => line.replace(/^[\s•\-*◦\d.)]+/, '').replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 3)
}

function clipEvidence(value: string) {
  return value.length > 140 ? `${value.slice(0, 137).trimEnd()}…` : value
}

/** Job title, or the role named in the opening of the description when the title is blank. */
function roleText(description: string, jobTitle: string) {
  if (jobTitle.trim()) return jobTitle.trim()
  const opening = description.slice(0, 400)
  const hiring = opening.match(
    /\b(?:hiring|looking for|seeking|position(?: of)?|role(?: of)?|job title\s*:?)\s+(?:an?\s+)?([A-Za-z/&+.\- ]{3,60})/i,
  )
  return hiring?.[1]?.trim() || sentences(description)[0] || ''
}

/**
 * Infer interview skills from a job's title and responsibilities when it names none.
 * Every skill carries the title or JD sentence that implies it.
 */
export function inferSkillsFromJob(description: string, jobTitle = ''): InferredJobSkill[] {
  const found: InferredJobSkill[] = []
  const seen = new Set<string>()

  function add(rawSkill: string, evidence: string) {
    const skill = skillDisplayName(rawSkill) || rawSkill
    if (!skill || isGenericTrait(skill)) return
    const key = skill.toLowerCase()
    if (seen.has(key)) return
    if (jobTitle && key === jobTitle.trim().toLowerCase()) return
    seen.add(key)
    found.push({ skill, evidence: clipEvidence(evidence) })
  }

  const role = roleText(description, jobTitle)
  if (role) {
    const profile = ROLE_PROFILES.find((item) => item.pattern.test(role))
    for (const skill of profile?.skills.slice(0, MAX_FROM_ROLE) ?? []) add(skill, role)
  }

  const lines = sentences(description)
  for (const cue of DUTY_CUES) {
    if (found.length >= MAX_INFERRED) break
    const line = lines.find((item) => cue.pattern.test(item))
    if (line) add(cue.skill, line)
  }

  return found.slice(0, MAX_INFERRED)
}
