import { skillsFromJobDescription } from './extractJobSkills.ts'
import {
  isNonSkillPhrase,
  isResponsibilityPhrase,
  isSectionHeading,
  responsibilityVerbs,
  stripSkillQualifiers,
} from '../../supabase/functions/analyze-job/skillNoise.ts'

const failures: string[] = []
function expect(condition: boolean, message: string) {
  if (!condition) failures.push(message)
}

const has = (skills: string[], name: string) => skills.some((skill) => skill.toLowerCase() === name.toLowerCase())

// Headings and generic structure.
for (const heading of ['Key Responsibilities', 'Good to Have Skills', 'Job Description', 'Roles & Responsibilities', 'What you will do', 'Qualifications:']) {
  expect(isSectionHeading(heading), `"${heading}" is a heading`)
}
for (const skill of ['Functional Programming', 'Project Management', 'Core Java', 'Technical Writing', 'Patient Assessment']) {
  expect(!isSectionHeading(skill), `"${skill}" is not a heading`)
}

// Responsibilities vs skills that start with a verb-looking word.
for (const task of ['Develop', 'Troubleshoot', 'Troubleshoot issues', 'Perform code reviews', 'Develop and maintain']) {
  expect(isResponsibilityPhrase(task), `"${task}" is a responsibility`)
}
for (const skill of ['Design Patterns', 'Test Automation', 'Testing', 'Debugging', 'Build Tools', 'Monitoring']) {
  expect(!isResponsibilityPhrase(skill), `"${skill}" stays a skill`)
}

// The JD's own sentence openers are verbs; proper nouns used mid-sentence are not.
const verbs = responsibilityVerbs('• Spearhead migration of legacy apps\n• Python scripting for automation\nExperience in Python is a must.')
expect(verbs.has('spearhead'), 'JD-specific verb learned from a bullet opener')
expect(!verbs.has('python'), 'Python used mid-sentence is a product, not a verb')
expect(isNonSkillPhrase('Spearhead', verbs), 'Learned verb is rejected as a skill')

expect(stripSkillQualifiers('Proficiency in SAP ABAP Development for HANA') === 'SAP ABAP Development for HANA', 'Proficiency prefix stripped')
expect(stripSkillQualifiers('Strong understanding of SAP Gateway') === 'SAP Gateway', 'Understanding prefix stripped')
expect(stripSkillQualifiers('3+ years of experience in Kubernetes') === 'Kubernetes', 'Years prefix stripped')

// End-to-end extraction across layouts and domains.
const layouts: Record<string, { jd: string; want: string[]; never: string[] }> = {
  sapNoColons: {
    jd: `SAP ABAP Consultant
Key Responsibilities
Develop, enhance and support RICEF objects
Troubleshoot and resolve production issues
Must Have Skills
SAP ABAP, ABAP Objects, Object-Oriented ABAP, SAP Gateway
Good to Have Skills
SAP Fiori`,
    want: ['SAP ABAP', 'ABAP Objects', 'Object-Oriented ABAP', 'SAP Gateway', 'SAP Fiori'],
    never: ['Key Responsibilities', 'Develop', 'Troubleshoot', 'Good to Have Skills'],
  },
  sapFlattened: {
    jd: 'Project Role : Application Developer Project Role Description : Design, build and configure applications. Must have skills : SAP ABAP Development for HANA Good to have skills : NA Minimum 3 year(s) of experience is required Roles & Responsibilities: - Develop and maintain ABAP Objects. - Troubleshoot and debug issues. Professional & Technical Skills: - Must To Have Skills: Proficiency in SAP ABAP Development for HANA, Object-Oriented ABAP. - Strong understanding of SAP Gateway.',
    want: ['SAP ABAP Development for HANA', 'Object-Oriented ABAP', 'SAP Gateway'],
    never: ['Develop', 'Troubleshoot', 'Proficiency', 'Roles & Responsibilities'],
  },
  bulletsWithLabels: {
    jd: `Requirements
• Key Responsibilities: Develop RICEF objects, Troubleshoot issues, Perform code reviews
• Skills: ABAP Objects, OO ABAP, BAPI, BADI, User Exits`,
    want: ['ABAP Objects', 'OO ABAP', 'BAPI', 'BADI', 'User Exits'],
    never: ['Key Responsibilities', 'Develop', 'Troubleshoot', 'Perform code reviews'],
  },
  composite: {
    jd: 'Required Skills: SAP Gateway / OData, CI/CD, PL/SQL, A/B Testing',
    want: ['SAP Gateway', 'OData', 'CI/CD', 'PL/SQL', 'A/B Testing'],
    never: ['B Testing', 'SAP Gateway / OData'],
  },
  nursing: {
    jd: `Registered Nurse - ICU
Key Responsibilities
Monitor patient vitals, Administer medications, Coordinate with physicians
Required Skills
BLS, ACLS, Critical Care Nursing, Epic EHR, Patient Assessment`,
    want: ['BLS', 'ACLS', 'Critical Care Nursing', 'Epic EHR', 'Patient Assessment'],
    never: ['Key Responsibilities', 'Monitor patient vitals', 'Administer medications'],
  },
  marketing: {
    jd: `Digital Marketing Manager
Responsibilities: Plan campaigns, Manage budgets, Analyze performance
Must have skills: Google Ads, SEO, Meta Ads Manager, Google Analytics 4, HubSpot
Preferred skills: Copywriting, A/B Testing`,
    want: ['Google Ads', 'SEO', 'HubSpot', 'Copywriting', 'A/B Testing'],
    never: ['Plan campaigns', 'Manage budgets', 'Responsibilities', 'B Testing'],
  },
  devops: {
    jd: `What you'll do
- Build and operate CI/CD pipelines
- Automate infrastructure provisioning
Required skills: Kubernetes, Terraform, AWS, Python, Design Patterns`,
    want: ['Kubernetes', 'Terraform', 'AWS', 'Python', 'Design Patterns'],
    never: ['Build', 'Automate', "What you'll do"],
  },
}

for (const [name, layout] of Object.entries(layouts)) {
  const skills = skillsFromJobDescription(layout.jd, '', [])
  for (const want of layout.want) expect(has(skills, want), `${name}: keeps "${want}" (got ${skills.join(', ')})`)
  for (const never of layout.never) expect(!has(skills, never), `${name}: drops "${never}" (got ${skills.join(', ')})`)
}

if (failures.length > 0) throw new Error(`skillNoise checks failed:\n- ${failures.join('\n- ')}`)
console.log('skillNoise checks passed')
