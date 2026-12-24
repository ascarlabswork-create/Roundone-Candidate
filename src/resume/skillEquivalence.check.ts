import {
  buildResumeIndex,
  classifySkill,
  definedAbbreviations,
  groundedEvidence,
  mergeSemanticVerdicts,
  type SkillMatch,
} from './skillEquivalence.ts'
import { evaluateJdMatch } from './atsCheck.ts'
import { buildAtsFullReport } from './atsReport.ts'

const failures: string[] = []

function expect(condition: boolean, message: string) {
  if (!condition) failures.push(message)
}

function kindOf(resume: string, skill: string, resumeSkills: string[] = [], jd = '') {
  return classifySkill(skill, buildResumeIndex(resume, resumeSkills, jd))
}

function expectKind(resume: string, skill: string, kind: SkillMatch['kind'], message: string) {
  const result = kindOf(resume, skill)
  expect(result.kind === kind, `${message} (got ${result.kind}: ${result.reason})`)
  return result
}

// The reported case: specific ABAP work proves SAP ABAP.
const abapResume = `
Priya Nair
priya@example.com · +91 98765 43210

Skills
ABAP Objects, ABAP on HANA, SAP Gateway, CDS Views, SmartForms

Experience
SAP Technical Consultant — Infosys (2019 – 2024)
• Built OData services in SAP Gateway for Fiori apps used by 2,000 users
• Rewrote reports with ABAP on HANA, cutting runtime 60%
• Designed ABAP Objects class hierarchy for pricing

Education
B.E. Computer Science — 2018
`
const sapAbap = expectKind(abapResume, 'SAP ABAP', 'equivalent', 'ABAP Objects / ABAP on HANA prove SAP ABAP')
expect(/ABAP/.test(sapAbap.evidence ?? ''), 'Evidence quotes the resume ABAP wording')
expectKind(abapResume, 'SAP Gateway', 'exact', 'Literal SAP Gateway is exact')
expectKind(abapResume, 'ABAP', 'exact', 'Plain ABAP is literally present')
expectKind(abapResume, 'SAP HANA', 'equivalent', 'HANA work covers SAP HANA')
expectKind(abapResume, 'OData', 'exact', 'OData literal')
expectKind(abapResume, 'SAP ABAP Development', 'equivalent', 'Qualifier words do not block a match')
expectKind(abapResume, 'SAP Fiori', 'equivalent', '"Fiori apps" covers SAP Fiori')
expectKind(abapResume, 'SAP BTP', 'missing', 'Sharing only the SAP vendor word is not a match')
expectKind(abapResume, 'SAP FICO', 'missing', 'Different SAP module stays missing')
expectKind(abapResume, 'ABAP RAP', 'related', 'ABAP without RAP is only related')

const abapJd = `SAP ABAP Developer
Must have skills: SAP ABAP, SAP Gateway, OData, SAP Fiori
Good to have skills: SAP BTP`
const abapMatch = evaluateJdMatch(abapResume, abapJd, 'SAP ABAP Developer')
expect(!abapMatch.missingSkills.some((skill) => /^SAP ABAP$/i.test(skill)), `SAP ABAP is not reported missing (missing: ${abapMatch.missingSkills.join(', ')})`)
expect(abapMatch.matchedSkills.some((skill) => /SAP ABAP/i.test(skill)), 'SAP ABAP counts as matched')
expect(abapMatch.missingSkills.some((skill) => /BTP/i.test(skill)), 'Genuinely missing BTP is still reported')
expect(abapMatch.score >= 70, `Coverage reflects the real fit (${abapMatch.score})`)
expect(!abapMatch.improvements.some((line) => /SAP ABAP/.test(line)), 'No recommendation for a skill the resume already proves')
expect(abapMatch.improvements.some((line) => /BTP/.test(line)), 'Recommendation targets the genuine gap')

// ABAP Objects / Object-Oriented ABAP / OO ABAP / OOABAP are one skill, in every direction.
expectKind('Skills: ABAP Objects, BAPI', 'Object-Oriented ABAP', 'equivalent', 'ABAP Objects proves Object-Oriented ABAP')
expectKind('Wrote Object-Oriented ABAP classes', 'ABAP Objects', 'equivalent', 'Object-Oriented ABAP proves ABAP Objects')
expectKind('Skills: OOABAP, BAPI, BADI', 'Object-Oriented ABAP', 'equivalent', 'OOABAP abbreviates Object-Oriented ABAP')
expectKind('Skills: OO ABAP, BAPI', 'Object-Oriented ABAP', 'equivalent', 'OO ABAP abbreviates Object-Oriented ABAP')
expectKind('Wrote Object Oriented ABAP reports', 'OO ABAP', 'equivalent', 'Spelled-out form proves OO ABAP')
expectKind('Practised Test-Driven Development daily', 'TDD', 'missing', 'Bare acronym is not guessed from initials')
expectKind('Practised TDD with Jest', 'Test-Driven Development', 'equivalent', 'TDD abbreviates Test-Driven Development')
expectKind('Event-driven architecture with Kafka', 'Event Driven Architecture', 'equivalent', 'Hyphenation does not matter')
expectKind('Skills: OO design', 'OO ABAP', 'missing', 'Shared initialism alone is not a match')

// Duplicate JD wordings become one requirement; more specific ones stay separate.
{
  const jd = `Required Skills: SAP ABAP, ABAP, ABAP Objects, Object-Oriented ABAP, OO ABAP, ABAP on HANA, SAP Fiori, Fiori`
  const result = evaluateJdMatch('Skills: OOABAP, ABAP on HANA, SAP Fiori\nBuilt Fiori apps for 2,000 users at Infosys (2019 – 2024)', jd)
  const oo = result.matches.filter((item) => /object|OO ABAP/i.test(item.skill) || item.aliases?.some((alias) => /object/i.test(alias)))
  expect(oo.length === 1, `ABAP Objects / Object-Oriented ABAP / OO ABAP merged (got ${result.jobSkills.join(', ')})`)
  expect(oo[0]?.kind === 'equivalent', 'Merged OO ABAP requirement is equivalent via OOABAP')
  expect(result.jobSkills.filter((skill) => /fiori/i.test(skill)).length === 1, 'SAP Fiori / Fiori merged')
  expect(result.matches.every((item) => item.kind !== 'missing'), `Nothing falsely missing (${result.missingSkills.join(', ')})`)
  expect(result.matches.every((item) => !/\b20\d{2}\b|Skills/.test(item.evidence ?? '')), 'Evidence never includes years or headings')
}

// Responsibilities and headings never become missing skills or recommendations.
{
  const jd = `SAP ABAP Developer
Key Responsibilities
Develop and enhance RICEF objects
Troubleshoot production issues
Must Have Skills
SAP ABAP, Object-Oriented ABAP, SAP Gateway`
  const result = evaluateJdMatch(abapResume, jd, 'SAP ABAP Developer')
  for (const junk of ['Key Responsibilities', 'Develop', 'Troubleshoot']) {
    expect(!result.jobSkills.includes(junk), `"${junk}" is not a required skill`)
    expect(!result.improvements.some((line) => line.includes(`“${junk}”`)), `No recommendation for "${junk}"`)
  }
  expect(result.score === 100, `ABAP resume fully covers this JD (${result.score}: ${result.matches.map((item) => `${item.skill}=${item.kind}`).join(', ')})`)
}

// The AI can dismiss leftover non-skills, but never a matched skill.
{
  const index = buildResumeIndex('Skills: SAP Gateway, OData', [])
  const rules = [classifySkill('Stakeholder Alignment Excellence', index), classifySkill('SAP Gateway', index)]
  const merged = mergeSemanticVerdicts(
    rules,
    [
      { skill: 'Stakeholder Alignment Excellence', kind: 'not_skill', evidence: '', reason: 'Filler' },
      { skill: 'SAP Gateway', kind: 'not_skill', evidence: '', reason: 'Wrong' },
    ],
    'Skills: SAP Gateway, OData',
  )
  expect(merged.length === 1 && merged[0].skill === 'SAP Gateway', 'not_skill removes only the unproven term')
}

// Universal: other stacks, abbreviations, inflections, and non-tech domains.
expectKind('Skills: PL/SQL, Oracle Forms', 'SQL', 'equivalent', 'PL/SQL proves SQL')
expectKind('Built REST services with Spring Boot and Hibernate', 'Spring', 'exact', 'Spring literally inside Spring Boot')
expectKind('Built REST services with Spring Boot', 'Spring Framework', 'equivalent', 'Spring Boot covers Spring Framework')
expectKind('Designed event-driven microservice architecture', 'Microservices', 'equivalent', 'Singular / plural')
expectKind('Led Data Modelling for the warehouse', 'Data Modeling', 'equivalent', 'British / American spelling')
expectKind('Backend in NodeJS and Express', 'Node.js', 'equivalent', 'Node.js / NodeJS')
expectKind('Built chatbots with NLP and transformers', 'Natural Language Processing', 'equivalent', 'Acronym on resume')
expectKind('Deployed on Amazon Web Services (AWS) using Lambda', 'AWS', 'exact', 'AWS literal')
expect(
  kindOf('Migrated workloads to Amazon Web Services', 'AWS', [], 'Experience with Amazon Web Services (AWS) required').kind === 'equivalent',
  'Abbreviation defined in the JD maps to the resume expansion',
)
expectKind('Hands-on with Microsoft Excel pivot tables and Power Query', 'Excel', 'exact', 'Excel literal')
expectKind('Advanced Excel (VLOOKUP, pivots)', 'Microsoft Excel', 'equivalent', 'Vendor prefix dropped')
expectKind('Managed IFRS reporting and US GAAP reconciliations', 'GAAP', 'exact', 'Finance acronym')
expectKind('Ran Google Ads and Meta Ads campaigns', 'Google Ads Management', 'equivalent', 'Marketing tool with qualifier')
expectKind('Registered Nurse with ICU and Critical Care experience', 'Critical Care Nursing', 'related', 'Healthcare: related, not proven')
expectKind('Deployed functions on AWS', 'AWS Lambda', 'related', 'Platform without the specific service')
expectKind('Built mobile apps in React', 'React Native', 'related', 'React alone is related to React Native')

// No false positives.
expectKind('Built SPAs in JavaScript and TypeScript', 'Java', 'missing', 'JavaScript is not Java')
expectKind('Systems programming in C++', 'C', 'missing', 'C++ is not C')
expectKind('Wrote C services', 'C++', 'missing', 'C is not C++')
expectKind('I excel at stakeholder communication', 'Excel', 'missing', 'Lowercase verb "excel" is not Microsoft Excel')
expectKind('Skills: python, sql, excel, git', 'Excel', 'exact', 'Lowercase tool names in a skills list still count')
expectKind('I react quickly to incidents', 'React', 'missing', 'Lowercase verb "react" is not React')
expectKind('Shipped iOS apps in Swift and SwiftUI', 'Swift', 'exact', 'Swift literal')
expectKind('Senior Quality Lead for payments', 'SQL', 'missing', 'Initials alone never invent an acronym')
expectKind('Built dashboards in Tableau', 'Power BI', 'missing', 'Tableau is not Power BI')
expectKind('Worked on data pipelines and cloud services', 'Data Science', 'missing', 'Generic words do not prove a skill')
expectKind('Kubernetes, Docker, Terraform', 'SAP UI5', 'missing', 'Unrelated stack')
expectKind('Python scripting', 'PyTorch', 'missing', 'Python is not PyTorch')
expectKind('Machine vision cameras on the line', 'Machine Learning', 'missing', '"Machine" alone is not ML')
expectKind('Deep Learning with CNNs', 'Machine Learning', 'missing', 'Deep Learning is not literally Machine Learning')

// Abbreviation definitions.
const defs = definedAbbreviations('We use Continuous Integration (CI) and Search Engine Optimization (SEO).')
expect(defs.some((item) => item.short === 'SEO' && item.long === 'Search Engine Optimization'), 'Defined abbreviation is read from text')

// AI verdicts may only upgrade, and only with grounded quotes.
{
  const index = buildResumeIndex('Built reports with Crystal Reports and SSRS.', [])
  const rules = [classifySkill('Business Intelligence Reporting', index), classifySkill('Snowflake', index), classifySkill('SSRS', index)]
  const merged = mergeSemanticVerdicts(
    rules,
    [
      { skill: 'Business Intelligence Reporting', kind: 'equivalent', evidence: 'Crystal Reports and SSRS', reason: 'BI reporting tools' },
      { skill: 'Snowflake', kind: 'equivalent', evidence: 'Snowflake data warehouse', reason: 'hallucinated' },
      { skill: 'SSRS', kind: 'related', evidence: 'SSRS', reason: 'downgrade attempt' },
    ],
    'Built reports with Crystal Reports and SSRS.',
  )
  expect(merged[0].kind === 'equivalent' && merged[0].source === 'ai', 'Grounded AI verdict upgrades a missing skill')
  expect(merged[1].kind === 'missing', 'Ungrounded AI evidence is rejected')
  expect(merged[2].kind === 'exact', 'AI cannot downgrade a rule verdict')
}

// Report: related skills are not called missing, and partial credit is visible.
{
  const report = buildAtsFullReport(abapResume, `${abapJd}\nAlso: ABAP RAP for new apps.`, 'SAP ABAP Developer')
  expect(!report.issues.some((issue) => issue.id === 'jd-missing-sap-abap'), 'No "Missing for this JD: SAP ABAP" issue')
  expect((report.fitScore ?? 0) >= 60, `Fit score is not dragged down by a false gap (${report.fitScore})`)
}

// Unrelated words never combine into a skill: they must form one phrase in the resume.
{
  const neverEquivalent: [string, string, string][] = [
    ['Skills: SQL, Server administration, Linux', 'SQL Server', 'Separate list items "SQL" and "Server"'],
    ['Skills: React, Node.js\nLanguages: English, Native Hindi speaker', 'React Native', '"Native" from a languages line'],
    ['Skills: Google Ads, Cloud Functions', 'Google Cloud', 'Google and Cloud from different products'],
    ['Worked in a machine shop; learning CAD at night', 'Machine Learning', 'Machine and learning in different clauses'],
    ['Data entry clerk. Science teacher for 3 years', 'Data Science', 'Data and science across sentences'],
    ['Improved Team Dynamics across squads', 'Microsoft Dynamics', '"Team Dynamics" is not the Microsoft product'],
    ['Spring 2020 internship at Acme', 'Spring Boot', '"Spring 2020" is a season'],
    ['Skills: Power BI, Apps Script', 'Power Apps', 'Power and Apps from different products'],
    ['Handled accounts receivable, payable reports', 'Accounts Payable', 'Accounts receivable is not accounts payable'],
    ['Critical thinking, care coordination, nursing documentation', 'Critical Care Nursing', 'Three unrelated list items'],
    ['Managed financial reporting and modeling for clients', 'Financial Modeling', 'Words joined only by "and"'],
    ['Contract role at a law firm', 'Contract Law', 'Contract job at a law firm'],
    ['Object storage, oriented towards ABAP teams', 'Object-Oriented ABAP', 'Words across a comma'],
    ['Skills: OO, ABAP', 'OO ABAP', 'Initialism split by a comma'],
    ['Test cases, driven development culture', 'Test-Driven Development', 'Words across a comma'],
    ['Sales and Marketing Cloud migration', 'Salesforce Marketing Cloud', 'Sales is not Salesforce'],
    ['Talent pool, acquisition targets', 'Talent Acquisition', 'Talent pool and M&A acquisitions'],
    ['Brand awareness campaigns; search rankings improved', 'Brand Search', 'Marketing words across clauses'],
    ['Patient care plans. Intensive scheduling workload', 'Intensive Care', 'Healthcare words across sentences'],
  ]
  for (const [resume, skill, why] of neverEquivalent) {
    const result = classifySkill(skill, buildResumeIndex(resume))
    expect(result.kind !== 'equivalent' && result.kind !== 'exact', `${skill} not matched: ${why} (got ${result.kind} via "${result.evidence}")`)
  }

  const neverPresent: [string, string, string][] = [
    ['Built SPAs in JavaScript and TypeScript', 'Java', 'Java is not JavaScript'],
    ['Skills: Java, Spring Boot', 'JavaScript', 'JavaScript is not Java'],
    ['Skills: NoSQL, MongoDB', 'SQL', 'NoSQL is not SQL'],
    ['Go-to person for Google Workspace', 'Go', '"Go-to" is not Go'],
    ['Led R&D for sensors', 'R', '"R&D" is not R'],
    ['Graduated with Grade C in physics', 'C', 'A grade is not the C language'],
    ['Designed for scalability', 'Scala', 'Scalability is not Scala'],
    ['Skills: C#, .NET', 'C', 'C# is not C'],
    ['Skills: C++, Qt', 'C', 'C++ is not C'],
    ['Critical thinking and teamwork', 'Critical Care Nursing', 'Generic first word is not a nursing skill'],
    ['Contract role at a law firm', 'Contract Law', 'Generic first word is not a legal skill'],
    ['Talent pool, acquisition targets', 'Talent Acquisition', 'Generic first word is not an HR skill'],
  ]
  for (const [resume, skill, why] of neverPresent) {
    const result = classifySkill(skill, buildResumeIndex(resume))
    expect(result.kind === 'missing', `${skill} stays missing: ${why} (got ${result.kind} via "${result.evidence}")`)
  }
}

// Real mentions still match after the stricter phrase checks.
{
  const stillMatches: [string, string, SkillMatch['kind'], string][] = [
    ['Skills: Go, Rust, Python', 'Go', 'exact', 'Go in a skills list'],
    ['Built payment services in Go and gRPC', 'Go', 'exact', 'Go after "in"'],
    ['Statistical analysis in R and Python', 'R', 'exact', 'R after "in"'],
    ['Skills: C, C++, Embedded Linux', 'C', 'exact', 'C in a skills list'],
    ['Firmware written in C programming language', 'C', 'exact', 'C followed by "programming"'],
    ['Administered Microsoft SQL Server 2019 clusters', 'SQL Server', 'exact', 'Version year after a product name'],
    ['Built mobile apps with React Native and Expo', 'React Native', 'exact', 'React Native as one phrase'],
    ['Critical care nursing in a 20-bed ICU', 'Critical Care Nursing', 'exact', 'Healthcare phrase'],
    ['Accounts payable processing for 300 vendors', 'Accounts Payable', 'exact', 'Finance phrase'],
    ['Contract law and commercial litigation', 'Contract Law', 'exact', 'Legal phrase'],
    ['Talent acquisition partner for tech hiring', 'Talent Acquisition', 'exact', 'HR phrase'],
    ['Built machine-learning models for churn', 'Machine Learning', 'equivalent', 'Hyphenated phrase'],
    ['Wrote Object Oriented ABAP reports', 'Object-Oriented ABAP', 'equivalent', 'Unhyphenated phrase'],
    ['Practised test driven development with Jest', 'Test-Driven Development', 'equivalent', 'Unhyphenated lowercase phrase'],
    ['Skills: ABAP Objects, BAPI', 'Object-Oriented ABAP', 'equivalent', 'ABAP Objects still proves OO ABAP'],
    ['Built apps on the Spring framework', 'Spring Boot', 'related', 'Spring framework is related to Spring Boot'],
    ['Skills: Risk, compliance, audit', 'Risk Management', 'related', 'Risk listed on its own is related'],
  ]
  for (const [resume, skill, kind, why] of stillMatches) {
    const result = classifySkill(skill, buildResumeIndex(resume))
    expect(result.kind === kind, `${skill} is ${kind}: ${why} (got ${result.kind} via "${result.evidence}")`)
  }
}

// AI evidence must be a whole-word quote: "Java" is not grounded by "JavaScript".
{
  expect(!groundedEvidence('Built SPAs in JavaScript', 'Java'), 'Java is not grounded inside JavaScript')
  expect(groundedEvidence('Built SPAs in JavaScript', 'JavaScript'), 'Whole-word evidence is grounded')
  expect(!groundedEvidence('Skills: NoSQL', 'SQL'), 'SQL is not grounded inside NoSQL')
  expect(groundedEvidence('Skills: C#, .NET', 'C#'), 'Symbol-ending evidence is grounded')
  const [javaVerdict] = mergeSemanticVerdicts(
    [{ skill: 'Java', kind: 'missing', evidence: null, reason: '', source: 'rules' }],
    [{ skill: 'Java', kind: 'equivalent', evidence: 'Java', reason: 'confused with JavaScript' }],
    'Built SPAs in JavaScript',
  )
  expect(javaVerdict.kind === 'missing', 'AI cannot claim Java from JavaScript')
}

if (failures.length > 0) throw new Error(`skillEquivalence checks failed:\n- ${failures.join('\n- ')}`)
console.log('skillEquivalence checks passed')
