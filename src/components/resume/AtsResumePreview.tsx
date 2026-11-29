import type { ReactNode } from 'react'
import { cn } from '../../lib/cn.ts'
import type { AtsTemplateLayout } from '../../resume/atsTemplates.ts'
import { getAtsTemplate, type AtsTemplateId } from '../../resume/atsTemplates.ts'

export type ResumePreviewSection = {
  title: string
  lines: string[]
}

export type ResumePreviewModel = {
  name: string
  contact: string
  sections: ResumePreviewSection[]
}

const SECTION_TITLES =
  /^(SUMMARY|PROFESSIONAL SUMMARY|SKILLS|TECHNICAL SKILLS|EXPERIENCE|WORK EXPERIENCE|PROFESSIONAL EXPERIENCE|EXPERIENCE \(PRIORITIZED FOR THIS JD\)|KEY IMPACT|EDUCATION|PROJECTS|CERTIFICATIONS|NEXT STEPS FOR THIS JD|AI NEXT STEPS FOR THIS JD|AI POLISH NOTES|COACHING NOTES)$/i

export function isMetaSection(title: string) {
  return /next steps|polish notes|coaching notes/i.test(title)
}

/** Rebuild plain ATS text from an editable preview model. */
export function serializeResumePreview(model: ResumePreviewModel) {
  const blocks = [model.name.trim() || 'Your Name']
  if (model.contact.trim()) blocks.push(model.contact.trim())
  for (const section of model.sections) {
    if (!section.title.trim()) continue
    blocks.push('')
    blocks.push(section.title.trim().toUpperCase())
    for (const line of section.lines) {
      if (line.trim()) blocks.push(line.trim())
    }
  }
  return blocks.join('\n').trim()
}

function cleanSectionTitle(title: string) {
  return title.replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Parse plain ATS text into a resume-like preview model. */
export function parseResumePreview(text: string): ResumePreviewModel {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line, index, all) => !(line === '' && all[index - 1] === ''))

  let name = 'Your Name'
  let contact = ''
  const sections: ResumePreviewSection[] = []
  let current: ResumePreviewSection | null = null
  let sawName = false

  for (const line of lines) {
    if (!sawName && line && !SECTION_TITLES.test(line)) {
      name = line
      sawName = true
      continue
    }

    if (sawName && !current && /@|linkedin|\+?\d[\d\s().-]{6,}|·/.test(line) && !SECTION_TITLES.test(line)) {
      contact = contact ? `${contact} · ${line}` : line
      continue
    }

    if (SECTION_TITLES.test(line)) {
      current = { title: cleanSectionTitle(line), lines: [] }
      sections.push(current)
      continue
    }

    if (!current) {
      if (line && !/@|linkedin|\+?\d/.test(line)) {
        current = { title: 'SUMMARY', lines: [line] }
        sections.push(current)
      }
      continue
    }

    if (line) current.lines.push(line)
  }

  return { name, contact, sections }
}

function renderLine(line: string, sectionTitle: string) {
  const stripped = line.replace(/^[-*•▪▸►◦]\s*/, '')
  const forceBullet =
    /^[-*•▪▸►◦]\s+/.test(line) || /EXPERIENCE|EDUCATION|IMPACT|PROJECT/i.test(sectionTitle)

  if (forceBullet) {
    return (
      <p key={line} className="flex gap-2.5">
        <span className="mt-[0.55rem] h-1.5 w-1.5 shrink-0 rounded-full bg-slate-500" aria-hidden />
        <span>{stripped}</span>
      </p>
    )
  }

  return <p key={line}>{line}</p>
}

function sectionBlock(section: ResumePreviewSection, headingClass: string, bodyClass: string) {
  return (
    <section key={section.title}>
      <h4 className={headingClass}>{section.title}</h4>
      <div className={bodyClass}>{section.lines.map((line) => renderLine(line, section.title))}</div>
    </section>
  )
}

function splitSidebarSections(sections: ResumePreviewSection[]) {
  const side: ResumePreviewSection[] = []
  const main: ResumePreviewSection[] = []
  for (const section of sections) {
    if (/skills|education|languages|certification|achievements|key impact/i.test(section.title)) {
      side.push(section)
    } else {
      main.push(section)
    }
  }
  if (side.length === 0 && sections.length > 1) {
    return { main: sections.slice(0, -1), side: sections.slice(-1) }
  }
  return { main, side }
}

export function AtsResumePreview({
  text,
  className,
  showMeta = true,
  templateId,
  layout: layoutProp,
}: {
  text: string
  className?: string
  showMeta?: boolean
  templateId?: AtsTemplateId
  layout?: AtsTemplateLayout
}) {
  const model = parseResumePreview(text)
  const bodySections = model.sections.filter((section) => !isMetaSection(section.title))
  const metaSections = model.sections.filter((section) => isMetaSection(section.title))
  const layout = layoutProp ?? (templateId ? getAtsTemplate(templateId).layout : 'ivy')

  const paper =
    layout === 'cream'
      ? 'ats-resume-paper ats-resume-cream mx-auto max-w-3xl overflow-hidden shadow-sm'
      : layout === 'navy' || layout === 'double' || layout === 'modern'
        ? 'ats-resume-paper mx-auto max-w-3xl overflow-hidden bg-white shadow-sm'
        : 'ats-resume-paper mx-auto max-w-3xl overflow-hidden bg-white shadow-sm'

  let body: ReactNode

  if (layout === 'modern') {
    body = (
      <div>
        <header className="bg-teal-700 px-6 py-6 text-white sm:px-10">
          <h3 className="text-2xl font-semibold tracking-tight sm:text-[1.75rem]">{model.name}</h3>
          {model.contact ? <p className="mt-2 text-xs leading-5 text-teal-50 sm:text-sm">{model.contact}</p> : null}
        </header>
        <div className="space-y-5 px-6 py-7 sm:px-10 sm:py-9">
          {bodySections.map((section) =>
            sectionBlock(
              section,
              'border-b border-teal-200 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-teal-900',
              'mt-2.5 space-y-1.5 text-[13px] leading-6 text-slate-800',
            ),
          )}
        </div>
      </div>
    )
  } else if (layout === 'timeline') {
    body = (
      <div className="px-6 py-7 sm:px-10 sm:py-10">
        <header className="border-b border-slate-300 pb-4">
          <h3 className="text-2xl font-semibold tracking-tight text-navy-950 sm:text-[1.75rem]">{model.name}</h3>
          {model.contact ? <p className="mt-2 text-xs leading-5 text-slate-600 sm:text-sm">{model.contact}</p> : null}
        </header>
        <div className="mt-6 space-y-5">
          {bodySections.map((section) => {
            const isExperience = /experience|impact|project/i.test(section.title)
            return (
              <section key={section.title}>
                <h4 className="border-b border-navy-950/20 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-navy-950">
                  {section.title}
                </h4>
                <div
                  className={cn(
                    'mt-2.5 space-y-1.5 text-[13px] leading-6 text-slate-800',
                    isExperience && 'border-l-2 border-sky-400 pl-4',
                  )}
                >
                  {section.lines.map((line) => renderLine(line, section.title))}
                </div>
              </section>
            )
          })}
        </div>
      </div>
    )
  } else if (layout === 'bold') {
    body = (
      <div className="px-6 py-7 sm:px-10 sm:py-10">
        <header className="border-b-2 border-navy-950 pb-4">
          <h3 className="text-3xl font-black uppercase tracking-tight text-navy-950 sm:text-[2rem]">{model.name}</h3>
          {model.contact ? <p className="mt-2 text-xs leading-5 text-slate-600 sm:text-sm">{model.contact}</p> : null}
        </header>
        <div className="mt-6 space-y-5">
          {bodySections.map((section) =>
            sectionBlock(
              section,
              'border-b border-slate-400 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-navy-950',
              'mt-2.5 space-y-1.5 text-[13px] leading-6 text-slate-800',
            ),
          )}
        </div>
      </div>
    )
  } else if (layout === 'double' || layout === 'navy') {
    const { main, side } = splitSidebarSections(bodySections)
    const sideTone = layout === 'navy' ? 'bg-navy-950 text-white' : 'bg-slate-50 text-navy-950'
    const sideHeading =
      layout === 'navy'
        ? 'border-b border-white/25 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-white'
        : 'border-b border-navy-950/20 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-navy-950'
    const sideBody =
      layout === 'navy'
        ? 'mt-2.5 space-y-1.5 text-[12px] leading-5 text-white/90'
        : 'mt-2.5 space-y-1.5 text-[12px] leading-5 text-slate-700'
    body = (
      <div className="grid min-h-[28rem] grid-cols-1 sm:grid-cols-[minmax(0,1.55fr)_minmax(10rem,0.9fr)]">
        <div className="px-6 py-7 sm:px-8 sm:py-9">
          <header className="border-b border-slate-300 pb-4">
            <h3 className="font-serif text-2xl font-semibold tracking-tight text-navy-950 sm:text-[1.75rem]">
              {model.name}
            </h3>
            {model.contact ? <p className="mt-2 text-xs leading-5 text-slate-600 sm:text-sm">{model.contact}</p> : null}
          </header>
          <div className="mt-6 space-y-5">
            {main.map((section) =>
              sectionBlock(
                section,
                'border-b border-navy-950/20 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-navy-950',
                'mt-2.5 space-y-1.5 text-[13px] leading-6 text-slate-800',
              ),
            )}
          </div>
        </div>
        <aside className={`space-y-5 px-5 py-7 sm:py-9 ${sideTone}`}>
          {layout === 'navy' ? (
            <div className="mx-auto mb-2 h-14 w-14 rounded-full bg-white/20" aria-hidden />
          ) : null}
          {side.map((section) => sectionBlock(section, sideHeading, sideBody))}
        </aside>
      </div>
    )
  } else {
    const serifHeader = layout === 'cream' || layout === 'ivy'
    body = (
      <div className="px-6 py-7 sm:px-10 sm:py-10">
        <header className="border-b border-slate-300 pb-4 text-center">
          <h3
            className={cn(
              'text-2xl font-semibold tracking-tight text-navy-950 sm:text-[1.75rem]',
              serifHeader ? 'font-serif' : 'font-sans',
            )}
          >
            {model.name}
          </h3>
          {model.contact ? <p className="mt-2 text-xs leading-5 text-slate-600 sm:text-sm">{model.contact}</p> : null}
        </header>
        <div className="mt-6 space-y-5">
          {bodySections.map((section) =>
            sectionBlock(
              section,
              layout === 'impact'
                ? 'border-b border-indigo-200 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-900'
                : 'border-b border-navy-950/20 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-navy-950',
              'mt-2.5 space-y-1.5 text-[13px] leading-6 text-slate-800',
            ),
          )}
        </div>
      </div>
    )
  }

  return (
    <div className={cn('ats-resume-sheet', className)}>
      <article className={paper}>{body}</article>

      {showMeta && metaSections.length > 0 ? (
        <div className="ats-coach-notes mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-950">Coaching notes (not part of resume)</p>
          <ul className="mt-2 space-y-1.5 text-sm text-amber-950/90">
            {metaSections.flatMap((section) =>
              section.lines.map((line) => (
                <li key={`${section.title}-${line}`}>• {line.replace(/^[-*•]\s*/, '')}</li>
              )),
            )}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
