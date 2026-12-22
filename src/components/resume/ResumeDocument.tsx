import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '../../lib/cn.ts'
import type { AtsTemplate } from '../../resume/atsTemplates.ts'
import {
  cleanBullets,
  contactParts,
  formatDateRange,
  type ResumeDoc,
  type ResumeSectionKey,
} from '../../resume/resumeDoc.ts'

/** A4 at 96 dpi. */
export const PAPER_WIDTH_PX = 794
export const PAPER_HEIGHT_PX = 1123

function pt(value: number) {
  return `${value}pt`
}

function Heading({ template, children }: { template: AtsTemplate; children: string }) {
  const { style } = template
  const base: CSSProperties = {
    margin: `${pt(style.sectionGapPt)} 0 ${pt(4)}`,
    fontSize: pt(style.bodySizePt + (style.headingSmallCaps ? 2 : 1)),
    fontWeight: 700,
    letterSpacing: style.headingSmallCaps ? '0.04em' : '0.08em',
    textTransform: style.headingSmallCaps ? 'none' : 'uppercase',
    fontVariant: style.headingSmallCaps ? 'small-caps' : undefined,
    color: style.accent,
    lineHeight: 1.2,
    breakAfter: 'avoid',
  }
  if (style.headingStyle === 'rule') {
    Object.assign(base, { borderBottom: `1px solid ${style.accent}`, paddingBottom: pt(1.5) })
  } else if (style.headingStyle === 'accent-rule') {
    Object.assign(base, { borderBottom: `1.5px solid ${style.accent}66`, paddingBottom: pt(2) })
  } else if (style.headingStyle === 'bar') {
    Object.assign(base, { borderLeft: `3.5pt solid ${style.accent}`, paddingLeft: pt(6) })
  }
  return <h2 style={base}>{children}</h2>
}

function Row({ left, right, leftStyle }: { left: ReactNode; right?: string; leftStyle?: CSSProperties }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: pt(10), alignItems: 'baseline' }}>
      <div style={{ minWidth: 0, ...leftStyle }}>{left}</div>
      {right ? <div style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{right}</div> : null}
    </div>
  )
}

function Bullets({ items }: { items: string[] }) {
  const clean = cleanBullets(items)
  if (clean.length === 0) return null
  return (
    <ul style={{ margin: `${pt(2)} 0 0`, paddingLeft: pt(14), listStyleType: 'disc' }}>
      {clean.map((item, index) => (
        <li key={`${index}-${item.slice(0, 24)}`} style={{ marginBottom: pt(1.5), paddingLeft: pt(1) }}>
          {item}
        </li>
      ))}
    </ul>
  )
}

function Entry({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <div className={cn('resume-entry', active && 'resume-entry-active')} style={{ marginTop: pt(5), breakInside: 'avoid' }}>
      {children}
    </div>
  )
}

type Props = {
  doc: ResumeDoc
  template: AtsTemplate
  activeEntryId?: string | null
  activeSection?: ResumeSectionKey | null
  className?: string
}

export function ResumeDocument({ doc, template, activeEntryId, activeSection, className }: Props) {
  const { style } = template
  const contact = contactParts(doc)
  const muted = '#374151'

  const sectionWrap = (key: ResumeSectionKey, body: ReactNode) => (
    <section key={key} className={cn('resume-section', activeSection === key && !activeEntryId && 'resume-section-active')}>
      {body}
    </section>
  )

  const sections: Record<ResumeSectionKey, () => ReactNode> = {
    contact: () => null,
    summary: () =>
      doc.summary.trim()
        ? sectionWrap(
            'summary',
            <>
              <Heading template={template}>Professional Summary</Heading>
              <p style={{ margin: 0, textAlign: 'left' }}>{doc.summary.trim()}</p>
            </>,
          )
        : null,
    skills: () => {
      const groups = doc.skills.filter((group) => group.items.length)
      if (groups.length === 0) return null
      const single = groups.length === 1 && /^skills?$/i.test(groups[0]!.label.trim())
      return sectionWrap(
        'skills',
        <>
          <Heading template={template}>{single ? 'Skills' : 'Technical Skills'}</Heading>
          {groups.map((group) => (
            <p key={group.id} style={{ margin: `0 0 ${pt(1.5)}` }}>
              {!single && group.label.trim() ? <strong style={{ fontWeight: 700 }}>{group.label.trim()}: </strong> : null}
              {group.items.join(', ')}
            </p>
          ))}
        </>,
      )
    },
    experience: () =>
      doc.experience.length
        ? sectionWrap(
            'experience',
            <>
              <Heading template={template}>Professional Experience</Heading>
              {doc.experience.map((entry) => {
                const dates = formatDateRange(entry.start, entry.end)
                const primary = entry.title.trim() || entry.company.trim() || 'Job title'
                const secondary = entry.title.trim() ? entry.company.trim() : ''
                return (
                  <Entry key={entry.id} active={activeEntryId === entry.id}>
                    <Row left={<strong style={{ fontWeight: 700 }}>{primary}</strong>} right={dates} />
                    {secondary || entry.location.trim() ? (
                      <Row
                        left={<span style={{ fontStyle: 'italic' }}>{secondary}</span>}
                        right={entry.location.trim()}
                        leftStyle={{ color: muted }}
                      />
                    ) : null}
                    <Bullets items={entry.bullets} />
                  </Entry>
                )
              })}
            </>,
          )
        : null,
    projects: () =>
      doc.projects.length
        ? sectionWrap(
            'projects',
            <>
              <Heading template={template}>Projects</Heading>
              {doc.projects.map((entry) => (
                <Entry key={entry.id} active={activeEntryId === entry.id}>
                  <Row
                    left={
                      <>
                        <strong style={{ fontWeight: 700 }}>{entry.name.trim() || 'Project name'}</strong>
                        {entry.tech.trim() ? <span style={{ fontStyle: 'italic', color: muted }}> | {entry.tech.trim()}</span> : null}
                        {entry.link.trim() ? <span style={{ color: muted }}> | {entry.link.trim().replace(/^https?:\/\//, '')}</span> : null}
                      </>
                    }
                    right={formatDateRange(entry.start, entry.end)}
                  />
                  <Bullets items={entry.bullets} />
                </Entry>
              ))}
            </>,
          )
        : null,
    education: () =>
      doc.education.length
        ? sectionWrap(
            'education',
            <>
              <Heading template={template}>Education</Heading>
              {doc.education.map((entry) => (
                <Entry key={entry.id} active={activeEntryId === entry.id}>
                  <Row
                    left={<strong style={{ fontWeight: 700 }}>{entry.degree.trim() || entry.school.trim() || 'Degree'}</strong>}
                    right={formatDateRange(entry.start, entry.end)}
                  />
                  {entry.degree.trim() && (entry.school.trim() || entry.location.trim()) ? (
                    <Row
                      left={<span style={{ fontStyle: 'italic' }}>{entry.school.trim()}</span>}
                      right={entry.location.trim()}
                      leftStyle={{ color: muted }}
                    />
                  ) : null}
                  {entry.details.trim() ? <p style={{ margin: `${pt(1)} 0 0` }}>{entry.details.trim()}</p> : null}
                </Entry>
              ))}
            </>,
          )
        : null,
    certifications: () =>
      doc.certifications.length
        ? sectionWrap(
            'certifications',
            <>
              <Heading template={template}>Certifications</Heading>
              <ul style={{ margin: 0, paddingLeft: pt(14), listStyleType: 'disc' }}>
                {doc.certifications.map((entry) => (
                  <li key={entry.id} style={{ marginBottom: pt(1.5) }}>
                    <Row
                      left={
                        <>
                          <strong style={{ fontWeight: 600 }}>{entry.name.trim()}</strong>
                          {entry.issuer.trim() ? <span>, {entry.issuer.trim()}</span> : null}
                        </>
                      }
                      right={entry.date.trim()}
                    />
                  </li>
                ))}
              </ul>
            </>,
          )
        : null,
    extras: () => {
      const extras = doc.extras.filter((extra) => extra.title.trim() && cleanBullets(extra.items).length)
      if (extras.length === 0) return null
      return sectionWrap(
        'extras',
        <>
          {extras.map((extra) => (
            <div key={extra.id}>
              <Heading template={template}>{extra.title.trim()}</Heading>
              <Bullets items={extra.items} />
            </div>
          ))}
        </>,
      )
    },
  }

  return (
    <article
      className={cn('resume-paper', className)}
      style={{
        fontFamily: style.fontFamily,
        fontSize: pt(style.bodySizePt),
        lineHeight: style.lineHeight,
        color: '#111827',
      }}
    >
      <table className="resume-print-frame">
        <thead>
          <tr>
            <td>
              <div className="resume-print-spacer" />
            </td>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <header
                className={cn('resume-section', activeSection === 'contact' && 'resume-section-active')}
                style={{ textAlign: style.headerAlign }}
              >
                <h1
                  style={{
                    margin: 0,
                    fontSize: pt(style.nameSizePt),
                    fontWeight: 700,
                    lineHeight: 1.1,
                    color: doc.name.trim() ? style.accent : '#9ca3af',
                    letterSpacing: style.nameUppercase ? '0.06em' : '0.01em',
                    textTransform: style.nameUppercase ? 'uppercase' : 'none',
                  }}
                >
                  {doc.name.trim() || 'Your Name'}
                </h1>
                {doc.headline.trim() ? (
                  <p style={{ margin: `${pt(3)} 0 0`, fontSize: pt(style.bodySizePt + 1.5), color: muted }}>
                    {doc.headline.trim()}
                  </p>
                ) : null}
                {contact.length ? (
                  <p style={{ margin: `${pt(4)} 0 0`, fontSize: pt(style.bodySizePt - 0.5), color: muted }}>
                    {contact.join('  |  ')}
                  </p>
                ) : null}
              </header>
              {template.sectionOrder.map((key) => (
                <div key={key}>{sections[key]()}</div>
              ))}
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td>
              <div className="resume-print-spacer" />
            </td>
          </tr>
        </tfoot>
      </table>
    </article>
  )
}

/** Scales an A4 sheet to fit its container; optionally marks page breaks. */
export function ScaledPaper({
  children,
  maxScale = 1,
  clipToFirstPage = false,
  showPageBreaks = false,
  className,
}: {
  children: ReactNode
  maxScale?: number
  clipToFirstPage?: boolean
  showPageBreaks?: boolean
  className?: string
}) {
  const outerRef = useRef<HTMLDivElement | null>(null)
  const innerRef = useRef<HTMLDivElement | null>(null)
  const [scale, setScale] = useState(maxScale)
  const [height, setHeight] = useState(PAPER_HEIGHT_PX)

  useLayoutEffect(() => {
    const outer = outerRef.current
    const inner = innerRef.current
    if (!outer || !inner) return
    const measure = () => {
      const width = outer.clientWidth
      if (width > 0) setScale(Math.min(maxScale, width / PAPER_WIDTH_PX))
      setHeight(Math.max(PAPER_HEIGHT_PX, inner.scrollHeight))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(outer)
    observer.observe(inner)
    return () => observer.disconnect()
  }, [maxScale])

  const visibleHeight = clipToFirstPage ? PAPER_HEIGHT_PX : height
  const pages = Math.max(1, Math.ceil((height - 4) / PAPER_HEIGHT_PX))

  return (
    <div ref={outerRef} className={cn('w-full', className)}>
      <div
        className="relative mx-auto overflow-hidden"
        style={{ width: PAPER_WIDTH_PX * scale, height: visibleHeight * scale }}
      >
        <div
          ref={innerRef}
          className="absolute left-0 top-0 origin-top-left"
          style={{ width: PAPER_WIDTH_PX, transform: `scale(${scale})` }}
        >
          {children}
          {showPageBreaks
            ? Array.from({ length: pages - 1 }, (_, index) => (
                <div
                  key={index}
                  className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-rose-300"
                  style={{ top: PAPER_HEIGHT_PX * (index + 1) }}
                  aria-hidden
                >
                  <span className="absolute right-2 top-1 rounded bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                    Page {index + 2}
                  </span>
                </div>
              ))
            : null}
        </div>
      </div>
      {showPageBreaks ? (
        <p className={cn('mt-2 text-center text-xs', pages > 2 ? 'text-rose-700' : 'text-slate-500')}>
          {pages === 1 ? 'Fits on 1 page' : `${pages} pages`}
          {pages > 2 ? ' — recruiters prefer 1–2 pages' : ''}
        </p>
      ) : null}
    </div>
  )
}
