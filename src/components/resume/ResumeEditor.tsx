import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Info,
  Loader2,
  Plus,
  Trash2,
  Wand2,
} from 'lucide-react'
import { cn } from '../../lib/cn.ts'
import {
  emptyCertification,
  emptyEducation,
  emptyExperience,
  emptyExtraSection,
  emptyProject,
  emptySkillGroup,
  formatDateRange,
  type DocEducation,
  type DocExperience,
  type DocProject,
  type ResumeDoc,
  type ResumeSectionKey,
} from '../../resume/resumeDoc.ts'
import { groupSkills } from '../../resume/resumeDocParse.ts'
import { WEAK_OPENER_RE, type ResumeIssue } from '../../resume/resumeDocTools.ts'

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

const inputClass =
  'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-navy-950 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100'

function Field({
  label,
  value,
  onChange,
  placeholder,
  invalid,
  type = 'text',
  className,
  list,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  invalid?: boolean
  type?: string
  className?: string
  list?: string
}) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span>
      <input
        type={type}
        value={value}
        list={list}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className={cn(inputClass, invalid && 'border-rose-300 bg-rose-50/40')}
      />
    </label>
  )
}

function AutoTextArea({
  value,
  onChange,
  placeholder,
  className,
  onKeyDown,
  textareaRef,
  minRows = 2,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void
  textareaRef?: (node: HTMLTextAreaElement | null) => void
  minRows?: number
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    node.style.height = 'auto'
    node.style.height = `${node.scrollHeight + 2}px`
  }, [value])
  return (
    <textarea
      ref={(node) => {
        ref.current = node
        textareaRef?.(node)
      }}
      rows={minRows}
      value={value}
      placeholder={placeholder}
      onKeyDown={onKeyDown}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        'block w-full resize-none overflow-hidden rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm leading-6 text-navy-950 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100',
        className,
      )}
    />
  )
}

/** Free-typing list editor (commas / new lines) that never eats the separator you just typed. */
function ListTextArea({
  items,
  onChange,
  separator,
  placeholder,
  minRows = 2,
}: {
  items: string[]
  onChange: (items: string[]) => void
  separator: 'comma' | 'line'
  placeholder?: string
  minRows?: number
}) {
  const join = (values: string[]) => values.join(separator === 'comma' ? ', ' : '\n')
  const split = (text: string) =>
    text
      .split(separator === 'comma' ? /\s*[,;\n]\s*/ : /\n/)
      .map((item) => item.trim())
      .filter(Boolean)
  const [text, setText] = useState(() => join(items))
  useEffect(() => {
    if (join(split(text)) !== join(items)) setText(join(items))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items])
  return (
    <AutoTextArea
      value={text}
      minRows={minRows}
      placeholder={placeholder}
      onChange={(value) => {
        setText(value)
        onChange(split(value))
      }}
    />
  )
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
  tone = 'slate',
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
  tone?: 'slate' | 'rose'
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-transparent transition disabled:cursor-not-allowed disabled:opacity-30',
        tone === 'rose' ? 'text-rose-600 hover:border-rose-200 hover:bg-rose-50' : 'text-slate-500 hover:border-slate-200 hover:bg-slate-50',
      )}
    >
      {children}
    </button>
  )
}

function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-indigo-300 bg-indigo-50/40 px-3 py-2 text-sm font-semibold text-indigo-800 transition hover:bg-indigo-50"
    >
      <Plus className="h-4 w-4" />
      {children}
    </button>
  )
}

function AiButton({
  label,
  busy,
  disabled,
  onClick,
}: {
  label: string
  busy: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="ats-ai-glow inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-300"
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
      {label}
    </button>
  )
}

function IssueList({ issues }: { issues: ResumeIssue[] }) {
  if (issues.length === 0) return null
  return (
    <ul className="space-y-1.5">
      {issues.map((issue) => (
        <li
          key={issue.id}
          className={cn(
            'flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-xs leading-5',
            issue.severity === 'fix'
              ? 'bg-rose-50 text-rose-900'
              : issue.severity === 'improve'
                ? 'bg-amber-50 text-amber-950'
                : 'bg-sky-50 text-sky-950',
          )}
        >
          {issue.severity === 'tip' ? <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
          {issue.message}
        </li>
      ))}
    </ul>
  )
}

function move<T>(items: T[], index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= items.length) return items
  const next = [...items]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item!)
  return next
}

// ---------------------------------------------------------------------------
// Bullets
// ---------------------------------------------------------------------------

function BulletsEditor({
  bullets,
  onChange,
  placeholder,
}: {
  bullets: string[]
  onChange: (bullets: string[]) => void
  placeholder: string
}) {
  const refs = useRef<Array<HTMLTextAreaElement | null>>([])
  const pendingFocus = useRef<number | null>(null)
  const setFocusIndex = (index: number) => {
    pendingFocus.current = index
  }
  useEffect(() => {
    if (pendingFocus.current == null) return
    refs.current[pendingFocus.current]?.focus()
    pendingFocus.current = null
  })

  const list = bullets.length ? bullets : ['']
  const update = (index: number, value: string) => onChange(list.map((item, i) => (i === index ? value : item)))

  return (
    <div className="space-y-2">
      {list.map((bullet, index) => {
        const weak = WEAK_OPENER_RE.test(bullet.trim())
        const long = bullet.length > 240
        return (
          <div key={index} className="flex items-start gap-1.5">
            <span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" aria-hidden />
            <div className="min-w-0 flex-1">
              <AutoTextArea
                value={bullet}
                minRows={1}
                placeholder={placeholder}
                textareaRef={(node) => {
                  refs.current[index] = node
                }}
                className={cn(weak && 'border-amber-300')}
                onChange={(value) => update(index, value.replace(/\n/g, ' '))}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    const next = [...list]
                    next.splice(index + 1, 0, '')
                    onChange(next)
                    setFocusIndex(index + 1)
                  }
                  if (event.key === 'Backspace' && !bullet && list.length > 1) {
                    event.preventDefault()
                    onChange(list.filter((_, i) => i !== index))
                    setFocusIndex(Math.max(0, index - 1))
                  }
                }}
              />
              {weak || long ? (
                <p className="mt-1 text-[11px] text-amber-800">
                  {weak ? 'Start with an action verb (Built, Led, Automated…) instead of “Responsible for / Worked on”. ' : ''}
                  {long ? 'Over 2 lines — tighten it.' : ''}
                </p>
              ) : null}
            </div>
            <div className="flex shrink-0 flex-col">
              <IconButton label="Move bullet up" disabled={index === 0} onClick={() => onChange(move(list, index, -1))}>
                <ArrowUp className="h-3.5 w-3.5" />
              </IconButton>
              <IconButton label="Move bullet down" disabled={index === list.length - 1} onClick={() => onChange(move(list, index, 1))}>
                <ArrowDown className="h-3.5 w-3.5" />
              </IconButton>
            </div>
            <IconButton label="Delete bullet" tone="rose" onClick={() => onChange(list.filter((_, i) => i !== index))}>
              <Trash2 className="h-3.5 w-3.5" />
            </IconButton>
          </div>
        )
      })}
      <div className="flex flex-wrap items-center gap-2 pl-3">
        <AddButton
          onClick={() => {
            onChange([...list, ''])
            setFocusIndex(list.length)
          }}
        >
          Add bullet
        </AddButton>
        <span className="text-[11px] text-slate-500">Press Enter for a new bullet. Formula: action verb + what + tool + result (number).</span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Entry card (experience / projects / education)
// ---------------------------------------------------------------------------

function EntryCard({
  title,
  subtitle,
  open,
  onToggle,
  onMoveUp,
  onMoveDown,
  onDelete,
  aiAction,
  issues,
  children,
}: {
  title: string
  subtitle: string
  open: boolean
  onToggle: () => void
  onMoveUp?: () => void
  onMoveDown?: () => void
  onDelete: () => void
  aiAction?: ReactNode
  issues: ResumeIssue[]
  children: ReactNode
}) {
  const fixes = issues.filter((issue) => issue.severity !== 'tip').length
  return (
    <div className={cn('rounded-xl border bg-white transition', open ? 'border-indigo-200 shadow-sm' : 'border-slate-200')}>
      <div className="flex items-center gap-1 px-2 py-2">
        <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-slate-50">
          {open ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" /> : <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />}
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-navy-950">{title}</span>
            <span className="block truncate text-xs text-slate-500">{subtitle}</span>
          </span>
          {fixes ? (
            <span className="ml-auto shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
              {fixes} to fix
            </span>
          ) : null}
        </button>
        <IconButton label="Move up" disabled={!onMoveUp} onClick={() => onMoveUp?.()}>
          <ArrowUp className="h-4 w-4" />
        </IconButton>
        <IconButton label="Move down" disabled={!onMoveDown} onClick={() => onMoveDown?.()}>
          <ArrowDown className="h-4 w-4" />
        </IconButton>
        <IconButton label="Delete" tone="rose" onClick={onDelete}>
          <Trash2 className="h-4 w-4" />
        </IconButton>
      </div>
      {open ? (
        <div className="space-y-3 border-t border-slate-100 px-3 pb-4 pt-3">
          <IssueList issues={issues} />
          {children}
          {aiAction ? <div className="flex justify-end">{aiAction}</div> : null}
        </div>
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Section editors
// ---------------------------------------------------------------------------

export type ResumeEditorProps = {
  doc: ResumeDoc
  onChange: (next: ResumeDoc) => void
  section: ResumeSectionKey
  focusEntryId: string | null
  onFocusEntry: (id: string | null) => void
  issues: ResumeIssue[]
  aiBusyKey: string | null
  aiLabel: string
  aiDisabled: boolean
  onAi: (target: 'summary' | 'skills' | 'experience' | 'projects', entryId?: string) => void
}

function SectionHeader({ title, hint, action }: { title: string; hint: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 className="text-base font-semibold text-navy-950">{title}</h3>
        <p className="mt-0.5 text-xs leading-5 text-slate-600">{hint}</p>
      </div>
      {action}
    </div>
  )
}

function ContactEditor({ doc, onChange, issues }: Pick<ResumeEditorProps, 'doc' | 'onChange' | 'issues'>) {
  const set = (patch: Partial<ResumeDoc>) => onChange({ ...doc, ...patch })
  const has = (id: string) => issues.some((issue) => issue.id.startsWith(id))
  return (
    <div className="space-y-4">
      <SectionHeader title="Contact details" hint="Plain text only — ATS can’t read contact info placed in icons, headers or images." />
      <IssueList issues={issues} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Full name" value={doc.name} onChange={(name) => set({ name })} placeholder="Rahul Verma" invalid={has('contact-name')} />
        <Field label="Target title / headline" value={doc.headline} onChange={(headline) => set({ headline })} placeholder="Senior DevOps Engineer" />
        <Field label="Email" type="email" value={doc.email} onChange={(email) => set({ email })} placeholder="rahul.verma@gmail.com" invalid={has('contact-email')} />
        <Field label="Phone" value={doc.phone} onChange={(phone) => set({ phone })} placeholder="+91 98765 43210" invalid={has('contact-phone')} />
        <Field label="Location" value={doc.location} onChange={(location) => set({ location })} placeholder="Pune, India" className="sm:col-span-2" />
      </div>
      <div>
        <span className="mb-1 block text-xs font-semibold text-slate-600">Links (one per line)</span>
        <ListTextArea
          items={doc.links}
          separator="line"
          onChange={(links) => set({ links })}
          placeholder={'linkedin.com/in/your-name\ngithub.com/your-name'}
        />
      </div>
    </div>
  )
}

function SummaryEditor(props: ResumeEditorProps) {
  const { doc, onChange, issues } = props
  const length = doc.summary.trim().length
  return (
    <div className="space-y-3">
      <SectionHeader
        title="Professional summary"
        hint="2–4 lines: your role, years of experience, strongest tools, and one measurable result. No “I” or “my”."
        action={
          <AiButton
            label={`AI rewrite ${props.aiLabel}`}
            busy={props.aiBusyKey === 'summary'}
            disabled={props.aiDisabled}
            onClick={() => props.onAi('summary')}
          />
        }
      />
      <IssueList issues={issues} />
      <AutoTextArea
        value={doc.summary}
        minRows={5}
        onChange={(summary) => onChange({ ...doc, summary })}
        placeholder="DevOps Engineer with 4+ years of experience automating CI/CD and Kubernetes on AWS. Cut deployment time 60% by…"
      />
      <p className={cn('text-xs', length > 650 ? 'text-rose-700' : length >= 200 ? 'text-emerald-700' : 'text-slate-500')}>
        {length} characters · ideal 250–550
      </p>
    </div>
  )
}

function SkillsEditor(props: ResumeEditorProps) {
  const { doc, onChange, issues } = props
  const groups = doc.skills
  const setGroups = (skills: ResumeDoc['skills']) => onChange({ ...doc, skills })
  return (
    <div className="space-y-3">
      <SectionHeader
        title="Skills"
        hint="Group by category so recruiters scan quickly. List only tools you can discuss in an interview."
        action={
          <AiButton
            label={`AI order for JD ${props.aiLabel}`}
            busy={props.aiBusyKey === 'skills'}
            disabled={props.aiDisabled}
            onClick={() => props.onAi('skills')}
          />
        }
      />
      <IssueList issues={issues} />
      {groups.map((group, index) => (
        <div key={group.id} className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex items-end gap-2">
            <Field
              label="Category"
              value={group.label}
              list="resume-skill-categories"
              placeholder="Cloud"
              className="flex-1"
              onChange={(label) => setGroups(groups.map((item) => (item.id === group.id ? { ...item, label } : item)))}
            />
            <IconButton label="Move up" disabled={index === 0} onClick={() => setGroups(move(groups, index, -1))}>
              <ArrowUp className="h-4 w-4" />
            </IconButton>
            <IconButton label="Move down" disabled={index === groups.length - 1} onClick={() => setGroups(move(groups, index, 1))}>
              <ArrowDown className="h-4 w-4" />
            </IconButton>
            <IconButton label="Delete category" tone="rose" onClick={() => setGroups(groups.filter((item) => item.id !== group.id))}>
              <Trash2 className="h-4 w-4" />
            </IconButton>
          </div>
          <div className="mt-2">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Skills (comma separated)</span>
            <ListTextArea
              items={group.items}
              separator="comma"
              minRows={1}
              placeholder="AWS, Azure, GCP"
              onChange={(items) => setGroups(groups.map((item) => (item.id === group.id ? { ...item, items } : item)))}
            />
          </div>
        </div>
      ))}
      <datalist id="resume-skill-categories">
        {['Languages', 'Frameworks & Libraries', 'Cloud', 'DevOps & CI/CD', 'Containers & Orchestration', 'Monitoring & Logging', 'Databases', 'OS & Networking', 'Tools', 'Soft Skills'].map(
          (label) => (
            <option key={label} value={label} />
          ),
        )}
      </datalist>
      <div className="flex flex-wrap gap-2">
        <AddButton onClick={() => setGroups([...groups, emptySkillGroup('')])}>Add category</AddButton>
        {groups.length > 0 ? (
          <button
            type="button"
            onClick={() => setGroups(groupSkills(groups.flatMap((group) => group.items)))}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Auto-group by category
          </button>
        ) : null}
      </div>
    </div>
  )
}

function ExperienceEditor(props: ResumeEditorProps) {
  const { doc, onChange, issues, focusEntryId, onFocusEntry } = props
  const entries = doc.experience
  const setEntries = (experience: DocExperience[]) => onChange({ ...doc, experience })
  const patch = (id: string, value: Partial<DocExperience>) =>
    setEntries(entries.map((entry) => (entry.id === id ? { ...entry, ...value } : entry)))

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Professional experience"
        hint="Most recent first. Each role: title, company, location, dates, then 3–5 bullets with results."
        action={
          entries.length ? (
            <AiButton
              label={`AI improve all roles ${props.aiLabel}`}
              busy={props.aiBusyKey === 'experience'}
              disabled={props.aiDisabled}
              onClick={() => props.onAi('experience')}
            />
          ) : null
        }
      />
      <IssueList issues={issues.filter((issue) => !issue.entryId)} />
      {entries.map((entry, index) => {
        const open = focusEntryId === entry.id
        const current = /present/i.test(entry.end)
        return (
          <EntryCard
            key={entry.id}
            title={entry.title || 'Untitled role'}
            subtitle={[entry.company || 'Company missing', formatDateRange(entry.start, entry.end)].filter(Boolean).join(' · ')}
            open={open}
            onToggle={() => onFocusEntry(open ? null : entry.id)}
            onMoveUp={index > 0 ? () => setEntries(move(entries, index, -1)) : undefined}
            onMoveDown={index < entries.length - 1 ? () => setEntries(move(entries, index, 1)) : undefined}
            onDelete={() => {
              if (window.confirm(`Delete ${entry.title || 'this role'}?`)) setEntries(entries.filter((item) => item.id !== entry.id))
            }}
            issues={issues.filter((issue) => issue.entryId === entry.id)}
            aiAction={
              <AiButton
                label={`AI improve this role ${props.aiLabel}`}
                busy={props.aiBusyKey === `experience:${entry.id}`}
                disabled={props.aiDisabled}
                onClick={() => props.onAi('experience', entry.id)}
              />
            }
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Job title" value={entry.title} onChange={(title) => patch(entry.id, { title })} placeholder="DevOps Engineer" invalid={!entry.title.trim()} />
              <Field label="Company" value={entry.company} onChange={(company) => patch(entry.id, { company })} placeholder="Infosys Ltd" invalid={!entry.company.trim()} />
              <Field label="Location" value={entry.location} onChange={(location) => patch(entry.id, { location })} placeholder="Bengaluru, India" />
              <div className="grid grid-cols-2 gap-2">
                <Field label="Start" value={entry.start} onChange={(start) => patch(entry.id, { start })} placeholder="Jan 2021" />
                <Field label="End" value={entry.end} onChange={(end) => patch(entry.id, { end })} placeholder="Present" />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={current}
                onChange={(event) => patch(entry.id, { end: event.target.checked ? 'Present' : '' })}
                className="h-4 w-4 rounded border-slate-300"
              />
              I currently work here
            </label>
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">Achievements & responsibilities</span>
              <BulletsEditor
                bullets={entry.bullets}
                onChange={(bullets) => patch(entry.id, { bullets })}
                placeholder="Automated Jenkins pipelines for 20 microservices, cutting release time from 2 days to 30 minutes"
              />
            </div>
          </EntryCard>
        )
      })}
      <AddButton
        onClick={() => {
          const entry = emptyExperience()
          setEntries([entry, ...entries])
          onFocusEntry(entry.id)
        }}
      >
        Add role
      </AddButton>
    </div>
  )
}

function ProjectsEditor(props: ResumeEditorProps) {
  const { doc, onChange, issues, focusEntryId, onFocusEntry } = props
  const entries = doc.projects
  const setEntries = (projects: DocProject[]) => onChange({ ...doc, projects })
  const patch = (id: string, value: Partial<DocProject>) =>
    setEntries(entries.map((entry) => (entry.id === id ? { ...entry, ...value } : entry)))
  return (
    <div className="space-y-3">
      <SectionHeader title="Projects" hint="Name, tech stack, and 1–3 bullets on what you built and the outcome." />
      <IssueList issues={issues} />
      {entries.map((entry, index) => {
        const open = focusEntryId === entry.id
        return (
          <EntryCard
            key={entry.id}
            title={entry.name || 'Untitled project'}
            subtitle={entry.tech || 'Add tech stack'}
            open={open}
            onToggle={() => onFocusEntry(open ? null : entry.id)}
            onMoveUp={index > 0 ? () => setEntries(move(entries, index, -1)) : undefined}
            onMoveDown={index < entries.length - 1 ? () => setEntries(move(entries, index, 1)) : undefined}
            onDelete={() => setEntries(entries.filter((item) => item.id !== entry.id))}
            issues={[]}
            aiAction={
              <AiButton
                label={`AI improve this project ${props.aiLabel}`}
                busy={props.aiBusyKey === `projects:${entry.id}`}
                disabled={props.aiDisabled}
                onClick={() => props.onAi('projects', entry.id)}
              />
            }
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Project name" value={entry.name} onChange={(name) => patch(entry.id, { name })} placeholder="Self-healing Kubernetes platform" />
              <Field label="Tech stack" value={entry.tech} onChange={(tech) => patch(entry.id, { tech })} placeholder="Kubernetes, Go, Prometheus" />
              <Field label="Link (optional)" value={entry.link} onChange={(link) => patch(entry.id, { link })} placeholder="github.com/you/project" />
              <div className="grid grid-cols-2 gap-2">
                <Field label="Start" value={entry.start} onChange={(start) => patch(entry.id, { start })} placeholder="Jan 2023" />
                <Field label="End" value={entry.end} onChange={(end) => patch(entry.id, { end })} placeholder="Mar 2023" />
              </div>
            </div>
            <BulletsEditor bullets={entry.bullets} onChange={(bullets) => patch(entry.id, { bullets })} placeholder="Built … using … which resulted in …" />
          </EntryCard>
        )
      })}
      <AddButton
        onClick={() => {
          const entry = emptyProject()
          setEntries([...entries, entry])
          onFocusEntry(entry.id)
        }}
      >
        Add project
      </AddButton>
    </div>
  )
}

function EducationEditor(props: ResumeEditorProps) {
  const { doc, onChange, issues, focusEntryId, onFocusEntry } = props
  const entries = doc.education
  const setEntries = (education: DocEducation[]) => onChange({ ...doc, education })
  const patch = (id: string, value: Partial<DocEducation>) =>
    setEntries(entries.map((entry) => (entry.id === id ? { ...entry, ...value } : entry)))
  return (
    <div className="space-y-3">
      <SectionHeader title="Education" hint="Highest degree first. Add GPA / percentage only if it helps you." />
      <IssueList issues={issues.filter((issue) => !issue.entryId)} />
      {entries.map((entry, index) => {
        const open = focusEntryId === entry.id
        return (
          <EntryCard
            key={entry.id}
            title={entry.degree || 'Degree missing'}
            subtitle={[entry.school || 'School missing', formatDateRange(entry.start, entry.end)].filter(Boolean).join(' · ')}
            open={open}
            onToggle={() => onFocusEntry(open ? null : entry.id)}
            onMoveUp={index > 0 ? () => setEntries(move(entries, index, -1)) : undefined}
            onMoveDown={index < entries.length - 1 ? () => setEntries(move(entries, index, 1)) : undefined}
            onDelete={() => setEntries(entries.filter((item) => item.id !== entry.id))}
            issues={issues.filter((issue) => issue.entryId === entry.id)}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Degree" value={entry.degree} onChange={(degree) => patch(entry.id, { degree })} placeholder="B.Tech in Computer Science" invalid={!entry.degree.trim()} />
              <Field label="University / college" value={entry.school} onChange={(school) => patch(entry.id, { school })} placeholder="Savitribai Phule Pune University" invalid={!entry.school.trim()} />
              <Field label="Location" value={entry.location} onChange={(location) => patch(entry.id, { location })} placeholder="Pune, India" />
              <div className="grid grid-cols-2 gap-2">
                <Field label="Start" value={entry.start} onChange={(start) => patch(entry.id, { start })} placeholder="2014" />
                <Field label="Graduation" value={entry.end} onChange={(end) => patch(entry.id, { end })} placeholder="2018" />
              </div>
              <Field label="Details (GPA, honors, coursework)" value={entry.details} onChange={(details) => patch(entry.id, { details })} placeholder="CGPA 8.2/10 · First Class with Distinction" className="sm:col-span-2" />
            </div>
          </EntryCard>
        )
      })}
      <AddButton
        onClick={() => {
          const entry = emptyEducation()
          setEntries([...entries, entry])
          onFocusEntry(entry.id)
        }}
      >
        Add education
      </AddButton>
    </div>
  )
}

function CertificationsEditor({ doc, onChange }: ResumeEditorProps) {
  const entries = doc.certifications
  const setEntries = (certifications: ResumeDoc['certifications']) => onChange({ ...doc, certifications })
  return (
    <div className="space-y-3">
      <SectionHeader title="Certifications" hint="Use the official certificate name so ATS keyword matching works." />
      {entries.map((entry, index) => (
        <div key={entry.id} className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_6rem_auto]">
          <Field label="Certification" value={entry.name} onChange={(name) => setEntries(entries.map((item) => (item.id === entry.id ? { ...item, name } : item)))} placeholder="AWS Certified Solutions Architect – Associate" />
          <Field label="Issuer" value={entry.issuer} onChange={(issuer) => setEntries(entries.map((item) => (item.id === entry.id ? { ...item, issuer } : item)))} placeholder="Amazon Web Services" />
          <Field label="Year" value={entry.date} onChange={(date) => setEntries(entries.map((item) => (item.id === entry.id ? { ...item, date } : item)))} placeholder="2023" />
          <div className="flex items-end gap-0.5">
            <IconButton label="Move up" disabled={index === 0} onClick={() => setEntries(move(entries, index, -1))}>
              <ArrowUp className="h-4 w-4" />
            </IconButton>
            <IconButton label="Delete" tone="rose" onClick={() => setEntries(entries.filter((item) => item.id !== entry.id))}>
              <Trash2 className="h-4 w-4" />
            </IconButton>
          </div>
        </div>
      ))}
      <AddButton onClick={() => setEntries([...entries, emptyCertification()])}>Add certification</AddButton>
    </div>
  )
}

function ExtrasEditor({ doc, onChange }: ResumeEditorProps) {
  const extras = doc.extras
  const setExtras = (next: ResumeDoc['extras']) => onChange({ ...doc, extras: next })
  return (
    <div className="space-y-3">
      <SectionHeader title="Additional sections" hint="Achievements, awards, languages, volunteering — only what strengthens your application." />
      {extras.map((extra) => (
        <div key={extra.id} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex items-end gap-2">
            <Field
              label="Section title"
              value={extra.title}
              list="resume-extra-titles"
              className="flex-1"
              onChange={(title) => setExtras(extras.map((item) => (item.id === extra.id ? { ...item, title } : item)))}
            />
            <IconButton label="Delete section" tone="rose" onClick={() => setExtras(extras.filter((item) => item.id !== extra.id))}>
              <Trash2 className="h-4 w-4" />
            </IconButton>
          </div>
          <BulletsEditor
            bullets={extra.items}
            onChange={(items) => setExtras(extras.map((item) => (item.id === extra.id ? { ...item, items } : item)))}
            placeholder="Won the internal hackathon (team of 4) for an automated cost-reporting bot"
          />
        </div>
      ))}
      <datalist id="resume-extra-titles">
        {['Achievements', 'Awards', 'Languages', 'Volunteering', 'Publications', 'Leadership', 'Interests'].map((title) => (
          <option key={title} value={title} />
        ))}
      </datalist>
      <AddButton onClick={() => setExtras([...extras, emptyExtraSection()])}>Add section</AddButton>
    </div>
  )
}

export function ResumeEditor(props: ResumeEditorProps) {
  switch (props.section) {
    case 'contact':
      return <ContactEditor doc={props.doc} onChange={props.onChange} issues={props.issues} />
    case 'summary':
      return <SummaryEditor {...props} />
    case 'skills':
      return <SkillsEditor {...props} />
    case 'experience':
      return <ExperienceEditor {...props} />
    case 'projects':
      return <ProjectsEditor {...props} />
    case 'education':
      return <EducationEditor {...props} />
    case 'certifications':
      return <CertificationsEditor {...props} />
    case 'extras':
      return <ExtrasEditor {...props} />
  }
}
