import { dedupeSkills } from '../matching/skills.ts'
import {
  emptyResumeDoc,
  newDocId,
  type DocCertification,
  type DocEducation,
  type DocExperience,
  type DocProject,
  type DocSkillGroup,
  type ResumeDoc,
} from './resumeDoc.ts'
import { extractTechnicalSkillsFromText } from './technicalSkills.ts'

type SectionKind = 'summary' | 'skills' | 'experience' | 'projects' | 'education' | 'certifications' | 'extra' | 'drop'

const HEADING_GROUPS: Array<[SectionKind, string[]]> = [
  [
    'summary',
    [
      'summary',
      'professional summary',
      'career summary',
      'profile summary',
      'executive summary',
      'profile',
      'professional profile',
      'career profile',
      'about me',
      'about',
      'objective',
      'career objective',
      'professional objective',
      'overview',
      'professional overview',
      'summary of qualifications',
    ],
  ],
  [
    'skills',
    [
      'skills',
      'technical skills',
      'key skills',
      'core skills',
      'core competencies',
      'competencies',
      'technologies',
      'technology stack',
      'tech stack',
      'tools',
      'tools and technologies',
      'tools & technologies',
      'skill set',
      'skillset',
      'skills summary',
      'technical expertise',
      'areas of expertise',
      'expertise',
      'it skills',
      'technical proficiency',
      'technical summary',
      'professional skills',
    ],
  ],
  [
    'experience',
    [
      'experience',
      'work experience',
      'professional experience',
      'relevant experience',
      'employment history',
      'employment',
      'work history',
      'career history',
      'professional background',
      'internships',
      'internship',
      'internship experience',
      'experience details',
      'organizational experience',
    ],
  ],
  [
    'projects',
    [
      'projects',
      'project',
      'personal projects',
      'academic projects',
      'key projects',
      'major projects',
      'project experience',
      'project details',
      'notable projects',
      'projects undertaken',
    ],
  ],
  [
    'education',
    [
      'education',
      'academic background',
      'academics',
      'academic details',
      'educational qualification',
      'educational qualifications',
      'educational background',
      'academic qualification',
      'academic qualifications',
      'qualifications',
      'education details',
      'education and training',
    ],
  ],
  [
    'certifications',
    [
      'certifications',
      'certification',
      'certificates',
      'licenses and certifications',
      'licenses & certifications',
      'licenses',
      'courses',
      'courses and certifications',
      'trainings',
      'training',
      'training and certifications',
      'training & certifications',
    ],
  ],
  [
    'extra',
    [
      'achievements',
      'key achievements',
      'awards',
      'awards and achievements',
      'honors',
      'honors and awards',
      'accomplishments',
      'languages',
      'languages known',
      'interests',
      'hobbies',
      'hobbies and interests',
      'publications',
      'volunteer experience',
      'volunteering',
      'extracurricular activities',
      'extra curricular activities',
      'co curricular activities',
      'activities',
      'leadership',
      'strengths',
    ],
  ],
  ['drop', ['declaration', 'personal details', 'personal information', 'personal data', 'personal profile', 'references']],
]

const HEADING_MAP = new Map<string, SectionKind>()
for (const [kind, labels] of HEADING_GROUPS) {
  for (const label of labels) HEADING_MAP.set(label, kind)
}

const INLINE_HEADING_KINDS = new Set<SectionKind>(['skills', 'summary', 'certifications', 'extra'])

function headingKey(text: string) {
  return text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function lookupHeading(text: string): SectionKind | null {
  const key = headingKey(text)
  if (!key) return null
  return HEADING_MAP.get(key) ?? HEADING_MAP.get(key.replace(/ and /g, ' & ')) ?? null
}

type HeadingMatch = { kind: SectionKind; title: string; rest: string }

function matchHeading(line: string): HeadingMatch | null {
  const bare = line.replace(/^[#*=_\-–—•\s]+|[#*=_\-–—:|\s]+$/g, '').trim()
  if (!bare || bare.length > 48) {
    // fall through to inline detection
  } else {
    const kind = lookupHeading(bare)
    if (kind) return { kind, title: titleCase(bare), rest: '' }
  }
  const inline = /^([A-Za-z][A-Za-z &/]{2,40}?)\s*[:|–—]\s*(.+)$/.exec(line.trim())
  if (inline) {
    const kind = lookupHeading(inline[1]!)
    if (kind && INLINE_HEADING_KINDS.has(kind)) {
      return { kind, title: titleCase(inline[1]!.trim()), rest: inline[2]!.trim() }
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// Shared patterns
// ---------------------------------------------------------------------------

const BULLET_RE = /^\s*(?:[-*•▪▸►◦●○■□➢➤✓✔→‣⁃]|\d{1,2}[.)])\s+/
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const HAS_EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
const LINK_RE =
  /(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|github\.com|gitlab\.com|behance\.net|dribbble\.com|medium\.com|leetcode\.com|kaggle\.com|stackoverflow\.com|bitbucket\.org)\/[^\s|,;)]+|https?:\/\/[^\s|,;)]+/gi
const PHONE_CANDIDATE_RE = /\+?\d[\d\s().-]{7,}\d/g
const LABEL_PREFIX_RE =
  /\b(?:full name|candidate name|name|e-?mail(?: id| address)?|mail|phone(?: no\.?| number)?|mobile(?: no\.?| number)?|contact(?: no\.?| number| details)?|cell|tel|address|location|linkedin|github|portfolio|website)\s*[:\-–]\s*/gi

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const DATE_TOKEN = `(?:${MONTH}\\.?[\\s,'’-]*(?:\\d{4}|\\d{2})|\\d{1,2}\\s*[/-]\\s*(?:19|20)\\d{2}|(?:19|20)\\d{2}|month\\s*/?\\s*year|mm\\s*/\\s*yy(?:yy)?)`
const END_TOKEN = `(?:${DATE_TOKEN}|present|current(?:ly)?|now|ongoing|till\\s*(?:date|now)|to\\s*date|date)`
const RANGE_RE = new RegExp(`(${DATE_TOKEN})\\s*(?:-|–|—|to|till|until|~|–)\\s*(${END_TOKEN})`, 'i')
const SINCE_RE = new RegExp(`\\b(?:since|from)\\s+(${DATE_TOKEN})`, 'i')
const SINGLE_DATE_RE = new RegExp(`(?:^|[\\s(,|])(${DATE_TOKEN})(?=$|[\\s),|])`, 'i')

const ROLE_RE =
  /\b(?:engineer|developer|analyst|manager|consultant|architect|administrator|admin|intern|specialist|designer|scientist|tester|programmer|executive|officer|associate|director|coordinator|trainee|sde|sre|devops|team lead|tech lead|technical lead|lead engineer|head of|vp|president|founder|co-founder|freelancer|accountant|teacher|lecturer|professor|assistant)\b/i
const COMPANY_RE =
  /\b(?:pvt|private|ltd|limited|inc|llc|llp|corp|corporation|company|co\.|technologies|technology|solutions|systems|services|software|consulting|consultancy|infotech|infosys|tcs|wipro|accenture|cognizant|capgemini|labs|bank|group|global|international|enterprises|industries|university|hospital)\b/i
const COMPANY_SUFFIX_RE =
  /\b(?:pvt|private limited|ltd|limited|inc|llc|llp|corp|corporation|technologies|solutions|infotech|consulting|consultancy|labs|bank)\b/i
const DEGREE_RE =
  /\b(?:bachelor|master|doctor|ph\.?\s?d|b\.?\s?tech|m\.?\s?tech|b\.?\s?e\b|m\.?\s?e\b|b\.?\s?sc|m\.?\s?sc|b\.?\s?s\b|m\.?\s?s\b|b\.?\s?a\b|m\.?\s?a\b|bca|mca|mba|bba|b\.?\s?com|m\.?\s?com|pgdm|pgdca|diploma|associate degree|hsc|ssc|sslc|12th|10th|xii|x\b|higher secondary|senior secondary|secondary school|intermediate|high school|matriculation|a-levels|gcse)/i
const SCHOOL_RE =
  /\b(?:university|college|institute|institution|school|academy|vidyalaya|vidyapeeth|polytechnic|iit|nit|iiit|bits|campus|board|cbse|icse)\b/i
const ACTION_START_RE =
  /^(?:[a-z]+ed|built|led|ran|wrote|made|drove|grew|cut|set|won|took|gave|kept|held|managed|developing|working|responsible|worked|involved|handled|handling|participated|collaborated|supported|assisted|ensured|performed|created|designed|implemented|maintained|monitored|configured|deployed|automated)\b/i
const PLACEHOLDER_RE =
  /\b(?:your name|full name here|company name|organization name|employer name|job title|designation here|university name|college name|school name|institute name|degree name|city,?\s*state|month\s*\/?\s*year|mm\s*\/\s*yyyy|yyyy|xxxx+|lorem ipsum)\b/i
const SKIP_LINE_RE =
  /^(?:roles?\s*(?:and|&)\s*responsibilities|responsibilities|key responsibilities|job responsibilities|duties(?:\s*(?:and|&)\s*responsibilities)?|key achievements|achievements|job description|description|work profile|key deliverables|project description)\s*:?\s*$/i
const LABELED_BULLET_RE =
  /^(?:roles?\s*(?:and|&)\s*responsibilities|responsibilities|key responsibilities|description|role|achievements?)\s*[:\-–]\s*/i

const CITY_RE =
  /\b(?:mumbai|delhi|new delhi|noida|gurgaon|gurugram|bengaluru|bangalore|hyderabad|pune|chennai|kolkata|ahmedabad|jaipur|indore|kochi|coimbatore|chandigarh|lucknow|nagpur|vadodara|surat|bhopal|visakhapatnam|thiruvananthapuram|mysore|mysuru|india|remote|usa|uk|london|new york|san francisco|seattle|austin|toronto|singapore|dubai|sydney|berlin)\b/i

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function titleCase(text: string) {
  return text
    .toLowerCase()
    .replace(/\b([a-z])/g, (match) => match.toUpperCase())
    .replace(/\b(And|Of|In|At|For|The|To)\b/g, (match) => match.toLowerCase())
    .replace(/^./, (match) => match.toUpperCase())
}

function stripBullet(line: string) {
  return line.replace(BULLET_RE, '').trim()
}

function stripPlaceholders(text: string) {
  return text
    .replace(/\[[^\]]{1,60}\]/g, ' ')
    .replace(/<[^>]{1,40}>/g, ' ')
    .replace(/\s+([,|])/g, '$1')
    .replace(/^[\s,|:;–—-]+|[\s,|:;–—-]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function isPlaceholder(text: string) {
  const value = text.trim()
  if (!value) return true
  if (/^\[.*\]$/.test(value)) return true
  return PLACEHOLDER_RE.test(value) && value.split(/\s+/).length <= 5
}

function wordCount(text: string) {
  return text.split(/\s+/).filter(Boolean).length
}

function cleanPiece(text: string) {
  return text.replace(/^[\s,|:;–—\-()]+|[\s,|:;–—\-()]+$/g, '').trim()
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function expandYear(value: string) {
  if (value.length === 4) return value
  const num = Number(value)
  return String(num <= 40 ? 2000 + num : 1900 + num)
}

/** "01/2020" → "Jan 2020", "January '20" → "Jan 2020", "till date" → "Present". */
export function normalizeResumeDate(raw: string) {
  const value = raw.trim().replace(/[()]/g, '')
  if (!value) return ''
  if (/month\s*\/?\s*year|mm\s*\/\s*yy/i.test(value)) return ''
  if (/^(?:present|current(?:ly)?|now|ongoing|till\s*(?:date|now)|to\s*date|date)$/i.test(value)) return 'Present'
  const numeric = /^(\d{1,2})\s*[/-]\s*(\d{4})$/.exec(value)
  if (numeric) {
    const month = Number(numeric[1])
    if (month >= 1 && month <= 12) return `${MONTHS[month - 1]} ${expandYear(numeric[2]!)}`
  }
  const named = new RegExp(`^(${MONTH})\\.?[\\s,'’-]*(\\d{4}|\\d{2})$`, 'i').exec(value)
  if (named) {
    const index = MONTHS.findIndex((month) => named[1]!.toLowerCase().startsWith(month.toLowerCase()))
    if (index >= 0) return `${MONTHS[index]} ${expandYear(named[2]!)}`
  }
  return value
}

function extractDates(text: string): { start: string; end: string; rest: string } {
  const range = RANGE_RE.exec(text)
  if (range) {
    return {
      start: normalizeResumeDate(range[1]!),
      end: normalizeResumeDate(range[2]!),
      rest: (text.slice(0, range.index) + ' ' + text.slice(range.index + range[0].length)).trim(),
    }
  }
  const since = SINCE_RE.exec(text)
  if (since) {
    return {
      start: normalizeResumeDate(since[1]!),
      end: 'Present',
      rest: (text.slice(0, since.index) + ' ' + text.slice(since.index + since[0].length)).trim(),
    }
  }
  const single = SINGLE_DATE_RE.exec(text)
  if (single) {
    const start = single.index + single[0].indexOf(single[1]!)
    return {
      start: '',
      end: normalizeResumeDate(single[1]!),
      rest: (text.slice(0, start) + ' ' + text.slice(start + single[1]!.length)).trim(),
    }
  }
  return { start: '', end: '', rest: text }
}

function splitPieces(text: string) {
  return text
    .split(/\s+(?:\||—|–|-|@|at)\s+|\s*\|\s*|\s*,\s*|\s{2,}|\t/)
    .map((piece) => cleanPiece(stripPlaceholders(piece)))
    .filter((piece) => piece && !isPlaceholder(piece))
}

function looksLikeRole(text: string) {
  return ROLE_RE.test(text) && wordCount(text) <= 8
}

function looksLikeLocation(text: string) {
  const value = text.trim()
  if (!value || wordCount(value) > 5 || /\d{3,}/.test(value)) return false
  if (CITY_RE.test(value)) return true
  return /^[A-Z][A-Za-z .]+,\s*[A-Z]{2}$/.test(value)
}

// ---------------------------------------------------------------------------
// Line preparation
// ---------------------------------------------------------------------------

const ALL_HEADINGS = [...HEADING_MAP.keys()].sort((a, b) => b.length - a.length)

function unflatten(text: string) {
  let out = text
  for (const label of ALL_HEADINGS) {
    const variants = [label.toUpperCase(), titleCase(label), label.replace(/\b\w/g, (c) => c.toUpperCase())]
    for (const variant of new Set(variants)) {
      const escaped = variant.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')
      out = out.replace(new RegExp(`(?<=\\S)\\s+(${escaped})(?=\\s*:?\\s+[A-Z•▪\\d])`, 'g'), '\n$1\n')
    }
  }
  out = out.replace(/\s+([•▪►●■➢➤])\s+/g, '\n$1 ')
  out = out.replace(
    /(?<=[.!?])\s+(?=(?:Built|Led|Managed|Developed|Implemented|Designed|Migrated|Automated|Created|Improved|Reduced|Increased|Configured|Deployed|Maintained|Monitored|Worked|Handled|Responsible)\b)/g,
    '\n• ',
  )
  return out
}

function prepareLines(raw: string) {
  let text = raw
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0|\u2007|\u202f/g, ' ')
    .replace(/\u00ad/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/mailto:/gi, '')

  const lineCount = text.split('\n').filter((line) => line.trim()).length
  if (lineCount < 8 && text.length > 300) text = unflatten(text)

  const lines: string[] = []
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim()
    if (!line) {
      if (lines.length && lines[lines.length - 1] !== '') lines.push('')
      continue
    }
    // "• one • two" on a single extracted line
    const parts = line.split(/\s+(?=[•▪►●■➢➤]\s)/)
    for (const part of parts) lines.push(part.trim())
  }
  return lines
}

// ---------------------------------------------------------------------------
// Skills grouping
// ---------------------------------------------------------------------------

const SKILL_CATEGORIES: Array<[string, string[]]> = [
  [
    'Languages',
    ['python', 'java', 'javascript', 'typescript', 'golang', 'go', 'c++', 'c#', 'c', 'ruby', 'php', 'kotlin', 'swift', 'scala', 'rust', 'bash', 'shell', 'shell scripting', 'powershell', 'sql', 'pl/sql', 'r', 'perl', 'groovy', 'abap', 'html', 'css', 'yaml', 'dart', 'matlab'],
  ],
  [
    'Frameworks & Libraries',
    ['react', 'react.js', 'angular', 'vue', 'next.js', 'node', 'node.js', 'express', 'django', 'flask', 'fastapi', 'spring', 'spring boot', '.net', 'asp.net', 'sapui5', 'ui5', 'fiori', 'redux', 'tailwind', 'jquery', 'bootstrap', 'hibernate', 'pandas', 'numpy', 'tensorflow', 'pytorch', 'scikit-learn', 'flutter', 'laravel', 'rails'],
  ],
  [
    'Cloud',
    ['aws', 'azure', 'gcp', 'google cloud', 'ec2', 's3', 'lambda', 'eks', 'aks', 'gke', 'cloudformation', 'iam', 'vpc', 'rds', 'route 53', 'cloudfront', 'elb', 'sns', 'sqs', 'cloud', 'openstack', 'oci', 'sap btp'],
  ],
  [
    'DevOps & CI/CD',
    ['jenkins', 'gitlab', 'gitlab ci', 'github actions', 'ci/cd', 'argo', 'argo cd', 'argocd', 'ansible', 'terraform', 'puppet', 'chef', 'maven', 'gradle', 'sonarqube', 'nexus', 'jfrog', 'artifactory', 'git', 'github', 'bitbucket', 'azure devops', 'circleci', 'travis', 'packer', 'vagrant'],
  ],
  ['Containers & Orchestration', ['docker', 'kubernetes', 'k8s', 'openshift', 'podman', 'helm', 'ecs', 'fargate', 'istio', 'rancher']],
  [
    'Monitoring & Logging',
    ['prometheus', 'grafana', 'elk', 'elasticsearch', 'kibana', 'logstash', 'splunk', 'datadog', 'new relic', 'nagios', 'zabbix', 'cloudwatch', 'dynatrace', 'appdynamics', 'loki', 'jaeger'],
  ],
  [
    'Databases',
    ['mysql', 'postgres', 'postgresql', 'mongodb', 'oracle', 'redis', 'dynamodb', 'sql server', 'mssql', 'cassandra', 'hana', 'sap hana', 'sqlite', 'mariadb', 'firebase', 'supabase', 'snowflake', 'bigquery'],
  ],
  [
    'OS & Networking',
    ['linux', 'unix', 'windows', 'windows server', 'ubuntu', 'centos', 'rhel', 'red hat', 'networking', 'tcp/ip', 'dns', 'dhcp', 'nginx', 'apache', 'tomcat', 'load balancing', 'vpn', 'firewall'],
  ],
  ['Tools', ['jira', 'confluence', 'postman', 'vs code', 'intellij', 'eclipse', 'servicenow', 'figma', 'excel', 'power bi', 'tableau', 'selenium', 'junit', 'jest', 'cypress', 'swagger']],
]

function skillMatches(item: string, key: string) {
  const lower = item.toLowerCase()
  if (lower === key) return true
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|[^a-z0-9+#.])${escaped}(?:$|[^a-z0-9+#])`).test(lower)
}

export function groupSkills(items: string[]): DocSkillGroup[] {
  const buckets = new Map<string, string[]>()
  for (const item of items) {
    let label = 'Other'
    for (const [category, keys] of SKILL_CATEGORIES) {
      if (keys.some((key) => skillMatches(item, key))) {
        label = category
        break
      }
    }
    const bucket = buckets.get(label) ?? []
    bucket.push(item)
    buckets.set(label, bucket)
  }
  const ordered = [...SKILL_CATEGORIES.map(([label]) => label), 'Other']
  const groups = ordered
    .filter((label) => buckets.get(label)?.length)
    .map((label) => ({ id: newDocId('s'), label, items: buckets.get(label)! }))
  if (groups.length === 1 && groups[0]!.label === 'Other') groups[0]!.label = 'Skills'
  return groups
}

/** Split on list separators that are not inside parentheses: "AWS (EC2, S3), Azure" → 2 items. */
function splitOutsideParens(text: string) {
  const out: string[] = []
  let depth = 0
  let current = ''
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!
    if (char === '(' || char === '[') depth += 1
    if ((char === ')' || char === ']') && depth > 0) depth -= 1
    const dashSeparator = char === '-' && text[index - 1] === ' ' && text[index + 1] === ' '
    if (depth === 0 && (/[,;|•·●▪\t]/.test(char) || dashSeparator)) {
      out.push(current)
      current = ''
      continue
    }
    current += char
  }
  out.push(current)
  return out
}

function cleanSkillItem(item: string) {
  const trimmed = item.replace(/\.$/, '').trim().replace(/^[\s,|:;–—-]+|[\s,|:;–—-]+$/g, '')
  const open = (trimmed.match(/\(/g) ?? []).length
  const close = (trimmed.match(/\)/g) ?? []).length
  if (open > close) return `${trimmed})`
  if (close > open) return trimmed.replace(/\)+$/, '')
  return trimmed
}

function splitSkillItems(text: string) {
  return splitOutsideParens(text.replace(/^(?:skills on resume|target keywords[^:]*)\s*:\s*/i, ''))
    .map(cleanSkillItem)
    .filter((item) => item.length >= 1 && item.length <= 60 && wordCount(item) <= 8 && !isPlaceholder(item))
}

function labelsMatch(a: string, b: string) {
  const key = (label: string) => label.toLowerCase().replace(/[^a-z]/g, '').replace(/^devops/, '')
  return key(a) === key(b) || key(a).includes(key(b)) || key(b).includes(key(a))
}

function parseSkills(lines: string[]): DocSkillGroup[] {
  const groups: DocSkillGroup[] = []
  const loose: string[] = []
  for (const rawLine of lines) {
    const line = stripBullet(rawLine)
    if (!line) continue
    const labeled = /^([A-Za-z][A-Za-z0-9 &/+.-]{1,40}?)\s*[:\-–]\s+(.+)$/.exec(line) ?? /^([A-Za-z][A-Za-z0-9 &/+.-]{1,40}?)\s*:\s*(.+)$/.exec(line)
    if (labeled && wordCount(labeled[1]!) <= 5 && !/^(skills on resume|target keywords)/i.test(labeled[1]!)) {
      const items = splitSkillItems(labeled[2]!)
      if (items.length) {
        groups.push({ id: newDocId('s'), label: cleanPiece(labeled[1]!), items: dedupeSkills(items) })
        continue
      }
    }
    const items = splitSkillItems(line)
    if (items.length === 0 && wordCount(line) > 6) {
      loose.push(...extractTechnicalSkillsFromText(line, 30))
    } else {
      loose.push(...items)
    }
  }
  const looseItems = dedupeSkills(loose).filter(
    (item) => !groups.some((group) => group.items.some((existing) => existing.toLowerCase() === item.toLowerCase())),
  )
  if (looseItems.length) {
    if (groups.length === 0 && looseItems.length < 6) {
      groups.push({ id: newDocId('s'), label: 'Skills', items: looseItems })
    } else {
      for (const group of groupSkills(looseItems)) {
        const label = group.label === 'Skills' ? 'Other' : group.label
        const existing = groups.find((item) => labelsMatch(item.label, label))
        if (existing) existing.items = dedupeSkills([...existing.items, ...group.items])
        else groups.push({ ...group, label })
      }
    }
  }
  return groups
}

// ---------------------------------------------------------------------------
// Bullets with PDF line-wrap repair
// ---------------------------------------------------------------------------

function collectBullets(target: string[], blockHasMarkers: boolean, line: string) {
  const marked = BULLET_RE.test(line)
  let text = stripBullet(line).replace(LABELED_BULLET_RE, '')
  text = stripPlaceholders(text)
  if (!text) return
  const last = target.length - 1
  if (!marked && last >= 0 && (blockHasMarkers || /^[a-z(&,]/.test(text) || /[,&-]$/.test(target[last]!))) {
    target[last] = `${target[last]} ${text}`.replace(/\s+/g, ' ')
    return
  }
  target.push(text)
}

// ---------------------------------------------------------------------------
// Experience
// ---------------------------------------------------------------------------

function isEntryHeader(line: string) {
  if (BULLET_RE.test(line)) return false
  const text = line.trim()
  if (/company name/i.test(text)) return true
  if (RANGE_RE.test(text) || SINCE_RE.test(text)) return wordCount(text) <= 18
  if (ACTION_START_RE.test(text)) return false
  if (/[.;]$/.test(text) || wordCount(text) > 10) return false
  if (SINGLE_DATE_RE.test(text) && wordCount(text) <= 12) return true
  if (!/^[A-Z0-9]/.test(text)) return false
  return looksLikeRole(text) || COMPANY_RE.test(text)
}

const EXP_LABEL_RE =
  /^(company|organization|organisation|employer|client|designation|role|title|position|job title|duration|period|dates?|tenure|location|place)\s*(?:name)?\s*[:\-–]\s*(.*)$/i

function applyExperienceHeader(entry: DocExperience, line: string) {
  const cleaned = stripPlaceholders(line.replace(/company name/gi, ' '))
  const { start, end, rest } = extractDates(cleaned)
  if (start && !entry.start) entry.start = start
  if (end && !entry.end) entry.end = end
  let remaining = rest.replace(/\(\s*\)/g, ' ').replace(/\b(?:from|since)\s*$/i, '').trim()
  remaining = remaining.replace(/\s+(?:-|–|—|\|)\s*$/, '').trim()
  for (const piece of splitPieces(remaining)) {
    if (/^(?:month|year|till|date|present)$/i.test(piece)) continue
    if (!entry.title && looksLikeRole(piece) && !COMPANY_SUFFIX_RE.test(piece)) entry.title = piece
    else if (!entry.location && looksLikeLocation(piece) && (entry.company || entry.title)) entry.location = piece
    else if (!entry.company) entry.company = piece
    else if (!entry.title) entry.title = piece
    else if (!entry.location) entry.location = piece
  }
}

function newExperience(): DocExperience {
  return { id: newDocId('x'), title: '', company: '', location: '', start: '', end: '', bullets: [] }
}

function parseExperience(lines: string[]): DocExperience[] {
  const entries: DocExperience[] = []
  const blockHasMarkers = lines.some((line) => BULLET_RE.test(line))
  const state = { current: null as DocExperience | null, headerLines: 0 }

  const startEntry = () => {
    const entry = newExperience()
    entries.push(entry)
    state.current = entry
    state.headerLines = 0
    return entry
  }

  for (const line of lines) {
    if (!line) continue
    if (SKIP_LINE_RE.test(stripBullet(line))) continue

    const labeled = EXP_LABEL_RE.exec(stripBullet(line))
    if (labeled) {
      const field = labeled[1]!.toLowerCase()
      const value = stripPlaceholders(labeled[2] ?? '')
      let entry = state.current ?? startEntry()
      if (field === 'client' && entry.company) {
        if (value) entry.bullets.push(`Client: ${value}`)
        continue
      }
      const key: 'company' | 'title' | 'location' | 'dates' = /company|organi|employer|client/.test(field)
        ? 'company'
        : /designation|role|title|position/.test(field)
          ? 'title'
          : /location|place/.test(field)
            ? 'location'
            : 'dates'
      const filled = key === 'dates' ? Boolean(entry.start || entry.end) : Boolean(entry[key])
      if ((filled || entry.bullets.length > 0) && key !== 'location') entry = startEntry()
      if (key === 'dates') {
        const dates = extractDates(value)
        entry.start = dates.start
        entry.end = dates.end
      } else if (value && !isPlaceholder(value)) {
        entry[key] = value
      }
      state.headerLines += 1
      continue
    }

    if (isEntryHeader(line)) {
      const open = state.current
      const entry = open && open.bullets.length === 0 && state.headerLines < 3 ? open : startEntry()
      applyExperienceHeader(entry, line)
      state.headerLines += 1
      continue
    }

    const entry = state.current ?? startEntry()
    collectBullets(entry.bullets, blockHasMarkers, line)
  }

  return entries.filter((entry) => entry.title || entry.company || entry.bullets.length || entry.start || entry.end)
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

const PROJECT_NAME_RE = /^(?:project\s*(?:name|title)?\s*\d*|title|name)\s*[:\-–]\s*(.+)$/i
const PROJECT_TECH_RE =
  /^(?:technolog(?:y|ies)(?:\s*used)?|tech(?:nical)?\s*stack|tech|tools?(?:\s*used)?|environment|stack|skills\s*used|platform)\s*[:\-–]\s*(.+)$/i
const PROJECT_DATE_RE = /^(?:duration|period|dates?|timeline)\s*[:\-–]\s*(.+)$/i
const PROJECT_LINK_RE = /^(?:link|url|github|demo|repo(?:sitory)?)\s*[:\-–]\s*(.+)$/i

function parseProjects(lines: string[]): DocProject[] {
  const entries: DocProject[] = []
  const blockHasMarkers = lines.some((line) => BULLET_RE.test(line))
  const state = { current: null as DocProject | null }

  const start = () => {
    const entry: DocProject = { id: newDocId('p'), name: '', tech: '', link: '', start: '', end: '', bullets: [] }
    entries.push(entry)
    state.current = entry
    return entry
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!
    if (!line) continue
    const bare = stripBullet(line)
    if (/^project\s*[-#]?\s*\d+\s*:?\s*$/i.test(bare) || SKIP_LINE_RE.test(bare)) continue
    const current = state.current

    const named = PROJECT_NAME_RE.exec(bare)
    if (named) {
      const entry = current && !current.name ? current : start()
      entry.name = stripPlaceholders(named[1]!)
      continue
    }
    const tech = PROJECT_TECH_RE.exec(bare)
    if (tech) {
      const entry = current ?? start()
      entry.tech = stripPlaceholders(tech[1]!)
      continue
    }
    const dated = PROJECT_DATE_RE.exec(bare)
    if (dated) {
      const entry = current ?? start()
      const dates = extractDates(dated[1]!)
      entry.start = dates.start
      entry.end = dates.end
      continue
    }
    const linked = PROJECT_LINK_RE.exec(bare)
    if (linked) {
      const entry = current ?? start()
      entry.link = linked[1]!.trim()
      continue
    }

    const next = lines.slice(index + 1).find(Boolean) ?? ''
    const headerLike =
      !BULLET_RE.test(line) &&
      wordCount(bare) <= 12 &&
      !/[.;]$/.test(bare) &&
      !ACTION_START_RE.test(bare) &&
      /^[A-Z0-9]/.test(bare) &&
      (BULLET_RE.test(next) || !blockHasMarkers || /\|/.test(bare))
    if (headerLike && (!current || current.bullets.length > 0 || !current.name)) {
      const entry = current && !current.name && current.bullets.length === 0 ? current : start()
      const dates = extractDates(bare)
      entry.start = entry.start || dates.start
      entry.end = entry.end || dates.end
      const pieces = dates.rest
        .split(/\s*\|\s*|\s+[–—-]\s+/)
        .map((piece) => cleanPiece(stripPlaceholders(piece)))
        .filter(Boolean)
      entry.name = pieces[0] ?? ''
      if (pieces[1] && !entry.tech) entry.tech = pieces.slice(1).join(', ')
      continue
    }

    const entry = current ?? start()
    collectBullets(entry.bullets, blockHasMarkers, line)
  }
  return entries.filter((entry) => entry.name || entry.bullets.length)
}

// ---------------------------------------------------------------------------
// Education
// ---------------------------------------------------------------------------

function parseEducation(lines: string[]): DocEducation[] {
  const entries: DocEducation[] = []
  const state = { current: null as DocEducation | null }
  const start = () => {
    const entry: DocEducation = { id: newDocId('e'), degree: '', school: '', location: '', start: '', end: '', details: '' }
    entries.push(entry)
    state.current = entry
    return entry
  }

  for (const rawLine of lines) {
    if (!rawLine) continue
    const line = stripPlaceholders(stripBullet(rawLine))
    if (!line || isPlaceholder(line)) continue
    const { start: from, end: to, rest } = extractDates(line)
    const pieces = rest
      .split(/\s*\|\s*|\s*,\s*|\s+[–—-]\s+|\s+from\s+|\s+at\s+/i)
      .map((piece) => cleanPiece(piece))
      .filter((piece) => piece && !isPlaceholder(piece))

    const degreePiece = pieces.find((piece) => DEGREE_RE.test(piece) && !SCHOOL_RE.test(piece))
      ?? pieces.find((piece) => DEGREE_RE.test(piece))
    const schoolPiece = pieces.find((piece) => piece !== degreePiece && SCHOOL_RE.test(piece))

    let entry = state.current
    if (degreePiece && (!entry || entry.degree)) entry = start()
    else if (!degreePiece && schoolPiece && (!entry || entry.school)) entry = start()
    if (!entry) entry = start()

    if (degreePiece) entry.degree = degreePiece
    if (schoolPiece) entry.school = schoolPiece
    if (from && !entry.start) entry.start = from
    if (to && !entry.end) entry.end = to

    for (const piece of pieces) {
      if (piece === degreePiece || piece === schoolPiece) continue
      if (/\b(?:cgpa|gpa|percentage|grade|marks|distinction|honou?rs|first class|division)\b|%|\d\.\d+\s*\/\s*\d+/i.test(piece)) {
        entry.details = entry.details ? `${entry.details}; ${piece}` : piece
      } else if (!entry.location && looksLikeLocation(piece)) {
        entry.location = piece
      } else if (!entry.degree && wordCount(piece) <= 10) {
        entry.degree = piece
      } else if (!entry.school && wordCount(piece) <= 10) {
        entry.school = piece
      } else if (/^(?:in|specialization|major)\b/i.test(piece) && entry.degree) {
        entry.degree = `${entry.degree}, ${piece.replace(/^(?:specialization|major)\s*:?\s*/i, '')}`
      } else if (wordCount(piece) <= 14) {
        entry.details = entry.details ? `${entry.details}; ${piece}` : piece
      }
    }
  }
  return entries.filter((entry) => entry.degree || entry.school)
}

// ---------------------------------------------------------------------------
// Certifications / extras
// ---------------------------------------------------------------------------

const CERT_LEVEL_RE =
  /^(?:associate|professional|practitioner|specialty|speciality|expert|foundational|fundamentals|beginner|intermediate|advanced|level\s*\d+|part\s*\d+|[a-z]{2,4}-\d{2,4})$/i

function parseCertifications(lines: string[]): DocCertification[] {
  const out: DocCertification[] = []
  for (const rawLine of lines) {
    const line = stripPlaceholders(stripBullet(rawLine))
    if (!line || isPlaceholder(line)) continue
    for (const part of line.split(/\s*[;•]\s*/)) {
      if (!part.trim()) continue
      const { start, end, rest } = extractDates(part)
      const byIssuer = /\s+(?:by|from|issued by)\s+(.+)$/i.exec(rest)
      const base = byIssuer ? rest.slice(0, byIssuer.index) : rest
      const pieces = base
        .split(/\s*\|\s*|\s+[–—-]\s+|\s*,\s+(?=[A-Z])/)
        .map((piece) => cleanPiece(piece))
        .filter(Boolean)
      // "AWS Certified Solutions Architect – Associate": the level is part of the name.
      while (pieces.length > 1 && CERT_LEVEL_RE.test(pieces[1]!)) {
        pieces.splice(0, 2, `${pieces[0]} – ${pieces[1]}`)
      }
      const name = pieces[0] ?? ''
      if (!name) continue
      out.push({
        id: newDocId('c'),
        name,
        issuer: byIssuer ? cleanPiece(byIssuer[1]!) : (pieces[1] && wordCount(pieces[1]) <= 6 ? pieces[1] : ''),
        date: end || start,
      })
    }
  }
  return out
}

function parseExtraItems(lines: string[]) {
  const items: string[] = []
  const blockHasMarkers = lines.some((line) => BULLET_RE.test(line))
  for (const line of lines) {
    if (!line) continue
    collectBullets(items, blockHasMarkers, line)
  }
  return items.filter((item) => !isPlaceholder(item))
}

// ---------------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------------

function extractPhones(text: string) {
  const phones: string[] = []
  for (const match of text.matchAll(PHONE_CANDIDATE_RE)) {
    const value = match[0].trim()
    const digits = value.replace(/\D/g, '')
    if (digits.length < 9 || digits.length > 15) continue
    if (/^(?:19|20)\d{2}\s*[-–]\s*(?:19|20)\d{2}$/.test(value)) continue
    if (/^\d{1,2}[/.-]\d{4}/.test(value)) continue
    phones.push(value)
  }
  return phones
}

function splitNameAndRole(piece: string): { name: string; role: string; location: string } | null {
  const tokens = piece.split(/\s+/)
  const roleStart = tokens.findIndex(
    (token, index) =>
      index >= 2 &&
      /^(?:senior|sr\.?|junior|jr\.?|lead|principal|staff|associate|devops|software|cloud|platform|data|full|fullstack|frontend|front-end|backend|back-end|sap|qa|test|java|python|web|mobile|ui|ux|product|project|business|network|systems?|site|machine|ml|ai|it|engineer|developer|analyst|manager|consultant|architect|administrator|intern)$/i.test(
        token,
      ),
  )
  if (roleStart < 2 || roleStart > 4) return null
  const name = tokens.slice(0, roleStart).join(' ')
  let roleTokens = tokens.slice(roleStart)
  const locationTokens: string[] = []
  while (roleTokens.length > 1 && CITY_RE.test(roleTokens[roleTokens.length - 1]!)) {
    locationTokens.unshift(roleTokens.pop()!)
  }
  roleTokens = roleTokens.filter(Boolean)
  return { name, role: roleTokens.join(' '), location: locationTokens.join(' ') }
}

function looksLikeName(piece: string) {
  const value = piece.trim()
  if (!value || value.length > 42 || /\d|@/.test(value)) return false
  if (lookupHeading(value) || isPlaceholder(value)) return false
  if (looksLikeRole(value) || CITY_RE.test(value) || COMPANY_RE.test(value)) return false
  const words = value.split(/\s+/)
  if (words.length < 2 || words.length > 4) return false
  return words.every((word) => /^[A-Za-z][A-Za-z.'-]*$/.test(word))
}

function parseHeader(lines: string[], doc: ResumeDoc, fullText: string) {
  const summaryBits: string[] = []
  const headerText = lines.join('\n')

  const emails = headerText.match(EMAIL_RE) ?? fullText.match(EMAIL_RE) ?? []
  doc.email = emails[0] ?? ''
  const phones = extractPhones(headerText)
  doc.phone = phones[0] ?? extractPhones(fullText.slice(0, 600))[0] ?? ''
  const links = new Set<string>()
  const linkMatches: string[] = [...(headerText.match(LINK_RE) ?? []), ...(fullText.match(LINK_RE) ?? [])]
  for (const match of linkMatches) {
    if (HAS_EMAIL_RE.test(match)) continue
    links.add(match.replace(/[.,]$/, ''))
    if (links.size >= 4) break
  }
  doc.links = [...links]

  for (const rawLine of lines) {
    if (!rawLine) continue
    let line = rawLine
    for (const email of emails) line = line.split(email).join(' ')
    for (const phone of phones) line = line.split(phone).join(' ')
    for (const link of links) line = line.split(link).join(' ')
    line = line.replace(LINK_RE, ' ').replace(LABEL_PREFIX_RE, ' | ')
    line = stripPlaceholders(line)

    const pieces = line
      .split(/\s*[|•·●▪◆✉☎]\s*|\s{3,}/)
      .map((piece) => cleanPiece(piece))
      .filter((piece) => piece.length >= 2 && !isPlaceholder(piece) && !/^(?:name|email|phone|mobile|contact)$/i.test(piece))

    for (const piece of pieces) {
      if (wordCount(piece) > 12 || piece.length > 90) {
        summaryBits.push(piece)
        continue
      }
      if (!doc.name && looksLikeName(piece)) {
        doc.name = piece === piece.toUpperCase() ? titleCase(piece) : piece
        continue
      }
      if (!doc.name) {
        const split = splitNameAndRole(piece)
        if (split && looksLikeName(split.name)) {
          doc.name = split.name === split.name.toUpperCase() ? titleCase(split.name) : split.name
          if (split.role && !doc.headline) doc.headline = split.role
          if (split.location && !doc.location) doc.location = split.location
          continue
        }
      }
      if (!doc.headline && looksLikeRole(piece)) {
        doc.headline = piece
        continue
      }
      if (!doc.location && looksLikeLocation(piece)) {
        doc.location = piece
        continue
      }
      if (!doc.location && /,/.test(piece) && wordCount(piece) <= 6 && /^[A-Z]/.test(piece) && doc.name) {
        doc.location = piece
      }
    }
  }

  if (!doc.name) {
    const first = lines.find((line) => line && !HAS_EMAIL_RE.test(line) && !/\d{5,}/.test(line))
    const candidate = first ? cleanPiece(stripPlaceholders(first.replace(LABEL_PREFIX_RE, ''))) : ''
    if (candidate && wordCount(candidate) <= 4 && !lookupHeading(candidate) && !isPlaceholder(candidate)) {
      doc.name = candidate === candidate.toUpperCase() ? titleCase(candidate) : candidate
    }
  }
  return summaryBits.join(' ')
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

type Block = { kind: SectionKind; title: string; lines: string[] }

/** Parse raw resume text (from PDF / DOCX / paste) into an editable structured resume. */
export function parseResumeToDoc(raw: string): ResumeDoc {
  const doc = emptyResumeDoc()
  const lines = prepareLines(raw)
  const header: string[] = []
  const blocks: Block[] = []
  let current: Block | null = null

  for (const line of lines) {
    const heading = line ? matchHeading(line) : null
    if (heading) {
      current = { kind: heading.kind, title: heading.title, lines: heading.rest ? [heading.rest] : [] }
      blocks.push(current)
      continue
    }
    if (current) current.lines.push(line)
    else header.push(line)
  }

  // Without any recognizable headings, keep a short header and treat the rest as body.
  let headerLines = header
  let orphan: string[] = []
  if (blocks.length === 0) {
    const cut = Math.min(header.length, 6)
    headerLines = header.slice(0, cut)
    orphan = header.slice(cut)
  } else if (header.length > 8) {
    headerLines = header.slice(0, 8)
    orphan = header.slice(8)
  }

  const fullText = lines.join('\n')
  const headerSummary = parseHeader(headerLines, doc, fullText)
  const notes: string[] = []

  const summaryParts: string[] = []
  for (const block of blocks) {
    const body = block.lines.filter((line) => line !== '')
    if (body.length === 0) continue
    switch (block.kind) {
      case 'summary':
        summaryParts.push(body.map((line) => stripPlaceholders(stripBullet(line))).filter(Boolean).join(' '))
        break
      case 'skills':
        mergeSkillGroups(doc.skills, parseSkills(body))
        break
      case 'experience':
        doc.experience.push(...parseExperience(block.lines))
        break
      case 'projects':
        doc.projects.push(...parseProjects(block.lines))
        break
      case 'education':
        doc.education.push(...parseEducation(block.lines))
        break
      case 'certifications':
        doc.certifications.push(...parseCertifications(body))
        break
      case 'extra': {
        const items = parseExtraItems(block.lines)
        if (items.length) doc.extras.push({ id: newDocId('o'), title: block.title, items })
        break
      }
      case 'drop':
        notes.push(`Removed “${block.title}” — personal details and declarations are not needed on an ATS resume.`)
        break
    }
  }

  if (orphan.some(Boolean)) {
    const orphanBody = orphan.filter(Boolean)
    const bulletLike = orphanBody.filter((line) => BULLET_RE.test(line) || wordCount(line) >= 8)
    if (doc.experience.length === 0 && bulletLike.length >= 2) {
      doc.experience.push(...parseExperience(orphan))
    } else if (!summaryParts.length) {
      summaryParts.push(orphanBody.map(stripBullet).join(' '))
    }
  }

  doc.summary = (summaryParts.join(' ') || headerSummary).replace(/\s+/g, ' ').trim().slice(0, 1200)

  if (doc.skills.length === 0) {
    const detected = dedupeSkills(extractTechnicalSkillsFromText(fullText, 30)).filter(
      (skill) => skill.length <= 40 && !/^\d+$/.test(skill),
    )
    if (detected.length) {
      doc.skills = groupSkills(detected.slice(0, 28))
      notes.push('No skills section was found — skills below were detected from your resume text. Review them.')
    }
  }

  doc.coachingNotes = notes
  return doc
}

function mergeSkillGroups(target: DocSkillGroup[], incoming: DocSkillGroup[]) {
  for (const group of incoming) {
    const existing = target.find((item) => item.label.toLowerCase() === group.label.toLowerCase())
    if (existing) existing.items = dedupeSkills([...existing.items, ...group.items])
    else target.push(group)
  }
}
