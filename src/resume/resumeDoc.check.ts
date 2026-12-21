import { decodeResumeDoc, encodeResumeDoc, resumeDocToPlainText } from './resumeDoc.ts'
import { lintResumeDoc, polishResumeDoc, tailorResumeDoc } from './resumeDocTools.ts'
import { parseResumeToDoc } from './resumeDocParse.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

// Template-style resume with placeholders, like many downloaded Word templates.
const messy = `Name: Rahul Verma
abcd@gmail.com | 999-999-9999 | Pune, Maharashtra

PROFESSIONAL SUMMARY
DevOps Engineer with 4 years of experience in AWS, Docker and Kubernetes. Responsible for CI/CD pipelines.

TECHNICAL SKILLS
Cloud: AWS (EC2, S3, IAM), Azure
CI/CD: Jenkins, GitHub Actions
Docker, Kubernetes, Terraform, Ansible, Linux, Python, Grafana

WORK EXPERIENCE
DevOps Engineer
Company name month/Year-till date
Roles and Responsibilities:
• Responsible for managing Jenkins pipelines for 20 microservices
• Worked on migrating workloads to Kubernetes (EKS) which reduced
  infra cost by 25%
• Created Terraform modules for VPC, EC2 and RDS

Associate Software Engineer | Infosys Ltd, Bengaluru | Jun 2018 – Mar 2020
• Monitored production systems using Grafana and Prometheus
• Automated server patching with Ansible

EDUCATION
B.Tech in Computer Science, [University Name], [City, State] 2018
CGPA: 8.2/10

CERTIFICATIONS
AWS Certified Solutions Architect – Associate (2022)

DECLARATION
I hereby declare that the above information is true.
`

const doc = parseResumeToDoc(messy)
expect(doc.name === 'Rahul Verma', `name parsed without "Name:" label (got "${doc.name}")`)
expect(doc.email === 'abcd@gmail.com', 'email parsed')
expect(doc.location.startsWith('Pune'), `location parsed (got "${doc.location}")`)
expect(doc.summary.startsWith('DevOps Engineer with 4 years'), 'summary parsed')
expect(doc.skills.some((group) => group.label === 'Cloud' && group.items.includes('Azure')), 'labeled skill groups kept')
expect(
  doc.skills.some((group) => group.items.includes('Terraform')),
  'loose skills kept',
)
expect(doc.experience.length === 2, `two roles parsed (got ${doc.experience.length})`)
const first = doc.experience[0]!
expect(first.title === 'DevOps Engineer', `role title parsed (got "${first.title}")`)
expect(first.company === '', `placeholder company removed (got "${first.company}")`)
expect(first.end === 'Present', `till date → Present (got "${first.end}")`)
expect(first.bullets.length === 3, `three bullets with wrapped line joined (got ${first.bullets.length})`)
expect(/reduced infra cost by 25%/.test(first.bullets[1]!), 'wrapped bullet joined')
expect(!first.bullets.some((bullet) => /Roles and Responsibilities/i.test(bullet)), 'responsibility label dropped')
const second = doc.experience[1]!
expect(second.title === 'Associate Software Engineer', `second title (got "${second.title}")`)
expect(second.company === 'Infosys Ltd', `second company (got "${second.company}")`)
expect(second.location === 'Bengaluru', `second location (got "${second.location}")`)
expect(second.start === 'Jun 2018' && second.end === 'Mar 2020', `second dates (got ${second.start}–${second.end})`)
expect(doc.education.length === 1, `one education entry (got ${doc.education.length})`)
const edu = doc.education[0]!
expect(/B\.Tech/.test(edu.degree), `degree parsed (got "${edu.degree}")`)
expect(!/University Name|City, State/.test(JSON.stringify(edu)), 'bracket placeholders removed')
expect(edu.end === '2018', `education year (got "${edu.end}")`)
expect(/8\.2/.test(edu.details), `CGPA kept as detail (got "${edu.details}")`)
expect(doc.certifications[0]?.date === '2022', 'certification year parsed')
expect(
  doc.certifications[0]?.name === 'AWS Certified Solutions Architect – Associate' && !doc.certifications[0]?.issuer,
  `certification level kept in name (got "${doc.certifications[0]?.name}" / "${doc.certifications[0]?.issuer}")`,
)
expect(
  doc.skills.some((group) => group.items.includes('AWS (EC2, S3, IAM)')),
  `parenthesized skill kept whole (got ${JSON.stringify(doc.skills.map((group) => group.items))})`,
)
expect(!doc.skills.some((group) => group.label === 'Other' && group.items.includes('Docker')), 'loose skills categorized')
expect(doc.coachingNotes.some((note) => /Declaration/i.test(note)), 'declaration dropped with a note')

const polished = polishResumeDoc(doc)
expect(polished.experience[0]!.bullets[0]!.startsWith('Managed Jenkins'), `weak opener rewritten (got "${polished.experience[0]!.bullets[0]}")`)
expect(polished.experience[0]!.bullets[1]!.startsWith('Migrated'), `worked on → action verb (got "${polished.experience[0]!.bullets[1]}")`)

const issues = lintResumeDoc(doc)
expect(issues.some((issue) => issue.id === 'contact-email-placeholder'), 'placeholder email flagged')
expect(issues.some((issue) => issue.id === 'contact-phone-placeholder'), 'placeholder phone flagged')
expect(issues.some((issue) => issue.id.startsWith('exp-company')), 'missing company flagged')

const cleanDoc = {
  ...doc,
  email: 'rahul.verma@gmail.com',
  phone: '+91 98220 11223',
  experience: doc.experience.map((entry) => ({ ...entry, company: entry.company || 'Persistent Systems' })),
}
expect(!lintResumeDoc(cleanDoc).some((issue) => issue.id === 'placeholder-text'), 'no false placeholder warning on clean resume')

const tailored = tailorResumeDoc(polished, {
  jobDescription: 'Hiring a DevOps Engineer with Kubernetes, Terraform, Helm and Argo CD experience on AWS.',
  matchedSkills: ['Kubernetes', 'Terraform', 'AWS'],
  missingSkills: ['Helm', 'Argo CD'],
})
const plain = resumeDocToPlainText(tailored)
expect(!/Helm|Argo CD/.test(plain), 'missing JD skills never added to the resume body')
expect(tailored.coachingNotes.some((note) => /Helm/.test(note)), 'missing JD skills listed in coaching notes')
expect(!/Skills on resume|Target keywords|Gap vs/i.test(plain), 'no meta text inside resume')

const round = decodeResumeDoc(encodeResumeDoc(tailored))
expect(round?.experience.length === 2 && round.name === 'Rahul Verma', 'encode/decode round trip')

// PDF extraction that lost all line breaks.
const flat =
  'Viraj Sharma DevOps Engineer Mumbai +91 98765 43210 viraj@email.com linkedin.com/in/viraj Professional Summary DevOps Engineer with 5+ years of experience building CI/CD pipelines on AWS. Skills AWS Docker Kubernetes Jenkins Terraform CloudFormation Linux Python Experience Built Jenkins pipelines reducing deploy time by 40%. Migrated workloads to Kubernetes (EKS). Automated infra with Terraform and CloudFormation. Education B.Tech Computer Science 2018'
const flatDoc = parseResumeToDoc(flat)
expect(flatDoc.name === 'Viraj Sharma', `flat name (got "${flatDoc.name}")`)
expect(flatDoc.headline === 'DevOps Engineer', `flat headline (got "${flatDoc.headline}")`)
expect(flatDoc.phone.includes('98765'), 'flat phone')
expect(flatDoc.links.some((link) => /linkedin/.test(link)), 'flat linkedin')
expect(flatDoc.skills.some((group) => group.items.some((item) => /Kubernetes/i.test(item))), 'flat skills')
expect((flatDoc.experience[0]?.bullets.length ?? 0) >= 2, 'flat experience bullets')
expect(flatDoc.education.length === 1, 'flat education')

console.log('resumeDoc.check.ts passed')
