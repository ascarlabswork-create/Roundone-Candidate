import type { CSSProperties } from 'react'
import type { AtsTemplate, AtsTemplateLayout } from '../../resume/atsTemplates.ts'

const SAMPLE = {
  name: 'Alex Morgan',
  contact: 'alex@email.com · LinkedIn · Remote',
  summary:
    'Software engineer with 4+ years shipping reliable APIs, cloud services, and customer-facing features.',
  skills: 'TypeScript · React · Node · AWS · SQL · Docker',
  experience: [
    'Senior Engineer · Northwind · 2022–Present',
    'Cut API latency 35% and owned on-call for payments.',
    'Led migration to event-driven services across 3 teams.',
    'Engineer · Contoso · 2019–2022',
    'Built CI pipelines and reduced release time by half.',
  ],
  education: 'B.S. Computer Science · State University',
  impact: ['+35% API speed', 'Owned payments on-call', 'Shipped 12 launches'],
}

function MatterLine({
  children,
  className = '',
  style,
}: {
  children: string
  className?: string
  style?: CSSProperties
}) {
  return (
    <p className={`truncate ${className}`} style={style}>
      {children}
    </p>
  )
}

function SectionLabel({
  children,
  className = '',
  style,
}: {
  children: string
  className?: string
  style?: CSSProperties
}) {
  return (
    <p
      className={`mt-1.5 border-b pb-0.5 text-[6px] font-bold uppercase tracking-wide ${className}`}
      style={style}
    >
      {children}
    </p>
  )
}

function LayoutPreview({ layout }: { layout: AtsTemplateLayout }) {
  const body = 'text-[6.5px] leading-[8px] text-slate-700'
  const mute = 'text-[5.5px] leading-[7px] text-slate-500'

  if (layout === 'double') {
    return (
      <div className="flex h-full gap-1.5 overflow-hidden p-2">
        <div className={`min-w-0 flex-[1.45] ${body}`}>
          <MatterLine className="text-center text-[8px] font-semibold text-navy-950">{SAMPLE.name}</MatterLine>
          <MatterLine className={`text-center ${mute}`}>{SAMPLE.contact}</MatterLine>
          <SectionLabel className="border-slate-300 text-navy-950">Experience</SectionLabel>
          {SAMPLE.experience.map((line) => (
            <MatterLine key={line} className={line.includes('·') ? 'mt-1 font-semibold text-slate-800' : ''}>
              {line.includes('·') ? line : `• ${line}`}
            </MatterLine>
          ))}
          <SectionLabel className="border-slate-300 text-navy-950">Summary</SectionLabel>
          <p className={`${mute} line-clamp-3`}>{SAMPLE.summary}</p>
        </div>
        <div className={`min-w-0 flex-1 space-y-1 rounded bg-slate-100 p-1.5 ${body}`}>
          <SectionLabel className="mt-0 border-slate-300 text-navy-950">Skills</SectionLabel>
          <p className={`${mute} whitespace-normal`}>{SAMPLE.skills}</p>
          <SectionLabel className="border-slate-300 text-navy-950">Education</SectionLabel>
          <MatterLine className={mute}>{SAMPLE.education}</MatterLine>
          <SectionLabel className="border-slate-300 text-navy-950">Highlights</SectionLabel>
          {SAMPLE.impact.map((line) => (
            <MatterLine key={line} className={mute}>
              {`• ${line}`}
            </MatterLine>
          ))}
        </div>
      </div>
    )
  }

  if (layout === 'navy') {
    return (
      <div className="flex h-full overflow-hidden">
        <div className={`min-w-0 flex-[1.5] p-2 ${body}`}>
          <MatterLine className="text-[8px] font-semibold text-navy-950">{SAMPLE.name}</MatterLine>
          <MatterLine className={mute}>{SAMPLE.contact}</MatterLine>
          <SectionLabel className="border-slate-300 text-navy-950">Experience</SectionLabel>
          {SAMPLE.experience.slice(0, 4).map((line) => (
            <MatterLine key={line} className={line.includes('·') ? 'mt-1 font-semibold' : ''}>
              {line.includes('·') ? line : `• ${line}`}
            </MatterLine>
          ))}
          <SectionLabel className="border-slate-300 text-navy-950">Summary</SectionLabel>
          <p className={`${mute} line-clamp-3`}>{SAMPLE.summary}</p>
        </div>
        <div className="min-w-0 flex-1 space-y-1 bg-navy-950 p-2 text-[6.5px] leading-[8px] text-white/90">
          <div className="mx-auto mb-1 h-5 w-5 rounded-full bg-white/25" aria-hidden />
          <SectionLabel className="mt-0 border-white/30 text-white">Skills</SectionLabel>
          <p className="text-[5.5px] leading-[7px] text-white/80">{SAMPLE.skills}</p>
          <SectionLabel className="border-white/30 text-white">Education</SectionLabel>
          <MatterLine className="text-[5.5px] text-white/80">{SAMPLE.education}</MatterLine>
          <SectionLabel className="border-white/30 text-white">Impact</SectionLabel>
          {SAMPLE.impact.map((line) => (
            <MatterLine key={line} className="text-[5.5px] text-white/80">
              {`• ${line}`}
            </MatterLine>
          ))}
        </div>
      </div>
    )
  }

  if (layout === 'cream') {
    return (
      <div
        className={`flex h-full flex-col overflow-hidden p-2.5 ${body}`}
        style={{ background: '#f7f3ea', color: '#4a3b28' }}
      >
        <MatterLine className="text-center font-serif text-[8px] font-semibold" style={{ color: '#5c4a32' }}>
          {SAMPLE.name}
        </MatterLine>
        <MatterLine className="text-center text-[5.5px]" style={{ color: '#8a7355' }}>
          {SAMPLE.contact}
        </MatterLine>
        <div className="my-1 h-px w-full" style={{ background: '#d6cbb8' }} />
        <SectionLabel style={{ borderColor: '#d6cbb8', color: '#5c4a32' }}>Experience</SectionLabel>
        {SAMPLE.experience.map((line) => (
          <MatterLine key={line} className={line.includes('·') ? 'mt-1 font-semibold' : 'text-[5.5px]'}>
            {line.includes('·') ? line : `• ${line}`}
          </MatterLine>
        ))}
        <SectionLabel style={{ borderColor: '#d6cbb8', color: '#5c4a32' }}>Skills</SectionLabel>
        <p className="text-[5.5px] leading-[7px]">{SAMPLE.skills}</p>
        <SectionLabel style={{ borderColor: '#d6cbb8', color: '#5c4a32' }}>Education</SectionLabel>
        <MatterLine className="text-[5.5px]">{SAMPLE.education}</MatterLine>
      </div>
    )
  }

  if (layout === 'impact') {
    return (
      <div className={`flex h-full flex-col overflow-hidden p-2 ${body}`}>
        <MatterLine className="text-center text-[8px] font-semibold text-indigo-900">{SAMPLE.name}</MatterLine>
        <MatterLine className={`text-center ${mute}`}>{SAMPLE.contact}</MatterLine>
        <div className="mt-1.5 rounded border border-indigo-100 bg-indigo-50/90 p-1.5">
          <SectionLabel className="mt-0 border-indigo-200 text-indigo-900">Key impact</SectionLabel>
          {SAMPLE.impact.map((line) => (
            <MatterLine key={line} className="text-[5.5px] text-indigo-950">
              {`• ${line}`}
            </MatterLine>
          ))}
        </div>
        <SectionLabel className="border-indigo-200 text-indigo-900">Experience</SectionLabel>
        {SAMPLE.experience.slice(0, 3).map((line) => (
          <MatterLine key={line} className={line.includes('·') ? 'mt-1 font-semibold' : ''}>
            {line.includes('·') ? line : `• ${line}`}
          </MatterLine>
        ))}
        <SectionLabel className="border-indigo-200 text-indigo-900">Skills</SectionLabel>
        <p className={`${mute}`}>{SAMPLE.skills}</p>
      </div>
    )
  }

  if (layout === 'modern') {
    return (
      <div className={`flex h-full flex-col overflow-hidden ${body}`}>
        <div className="bg-teal-700 px-2 py-1.5 text-white">
          <MatterLine className="text-[8px] font-semibold text-white">{SAMPLE.name}</MatterLine>
          <MatterLine className="text-[5.5px] text-teal-50">{SAMPLE.contact}</MatterLine>
        </div>
        <div className="space-y-0.5 p-2">
          <SectionLabel className="mt-0 border-teal-200 text-teal-900">Skills</SectionLabel>
          <p className={mute}>{SAMPLE.skills}</p>
          <SectionLabel className="border-teal-200 text-teal-900">Experience</SectionLabel>
          {SAMPLE.experience.map((line) => (
            <MatterLine key={line} className={line.includes('·') ? 'mt-1 font-semibold' : ''}>
              {line.includes('·') ? line : `• ${line}`}
            </MatterLine>
          ))}
          <SectionLabel className="border-teal-200 text-teal-900">Education</SectionLabel>
          <MatterLine className={mute}>{SAMPLE.education}</MatterLine>
        </div>
      </div>
    )
  }

  if (layout === 'timeline') {
    return (
      <div className={`flex h-full flex-col overflow-hidden p-2 ${body}`}>
        <MatterLine className="text-[8px] font-semibold text-navy-950">{SAMPLE.name}</MatterLine>
        <MatterLine className={mute}>{SAMPLE.contact}</MatterLine>
        <SectionLabel className="border-slate-300 text-navy-950">Experience</SectionLabel>
        <div className="mt-1 space-y-1 border-l-2 border-sky-400 pl-2">
          {SAMPLE.experience.map((line) => (
            <MatterLine key={line} className={line.includes('·') ? 'font-semibold text-slate-800' : mute}>
              {line.includes('·') ? line : `• ${line}`}
            </MatterLine>
          ))}
        </div>
        <SectionLabel className="border-slate-300 text-navy-950">Skills</SectionLabel>
        <p className={mute}>{SAMPLE.skills}</p>
        <SectionLabel className="border-slate-300 text-navy-950">Education</SectionLabel>
        <MatterLine className={mute}>{SAMPLE.education}</MatterLine>
      </div>
    )
  }

  if (layout === 'bold') {
    return (
      <div className={`flex h-full flex-col overflow-hidden p-2 ${body}`}>
        <div className="border-b-2 border-navy-950 pb-1">
          <MatterLine className="text-[9px] font-black uppercase tracking-tight text-navy-950">{SAMPLE.name}</MatterLine>
          <MatterLine className={mute}>{SAMPLE.contact}</MatterLine>
        </div>
        <SectionLabel className="border-slate-400 text-navy-950">Summary</SectionLabel>
        <p className={`${mute} line-clamp-2`}>{SAMPLE.summary}</p>
        <SectionLabel className="border-slate-400 text-navy-950">Experience</SectionLabel>
        {SAMPLE.experience.slice(0, 4).map((line) => (
          <MatterLine key={line} className={line.includes('·') ? 'mt-1 font-semibold' : ''}>
            {line.includes('·') ? line : `• ${line}`}
          </MatterLine>
        ))}
        <SectionLabel className="border-slate-400 text-navy-950">Skills</SectionLabel>
        <p className={mute}>{SAMPLE.skills}</p>
      </div>
    )
  }

  // ivy
  return (
    <div className={`flex h-full flex-col overflow-hidden p-2.5 ${body}`}>
      <MatterLine className="text-center font-serif text-[8px] font-semibold text-navy-950">{SAMPLE.name}</MatterLine>
      <MatterLine className={`text-center ${mute}`}>{SAMPLE.contact}</MatterLine>
      <div className="my-1 h-px w-full bg-slate-300" />
      <SectionLabel className="border-navy-950/30 text-center text-navy-950">Experience</SectionLabel>
      {SAMPLE.experience.map((line) => (
        <MatterLine key={line} className={line.includes('·') ? 'mt-1 text-center font-semibold' : `text-center ${mute}`}>
          {line.includes('·') ? line : `• ${line}`}
        </MatterLine>
      ))}
      <SectionLabel className="border-navy-950/30 text-center text-navy-950">Skills</SectionLabel>
      <p className={`text-center ${mute}`}>{SAMPLE.skills}</p>
      <SectionLabel className="border-navy-950/30 text-center text-navy-950">Education</SectionLabel>
      <MatterLine className={`text-center ${mute}`}>{SAMPLE.education}</MatterLine>
    </div>
  )
}

export function AtsTemplateThumb({
  template,
  selected,
  onSelect,
}: {
  template: AtsTemplate
  selected?: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`ats-template-gallery-card group flex flex-col overflow-hidden rounded-2xl border bg-white text-left shadow-sm transition ${
        selected
          ? 'border-indigo-400 ring-2 ring-indigo-200'
          : 'border-slate-200 hover:-translate-y-1 hover:border-indigo-200 hover:shadow-md'
      }`}
    >
      <div className="relative aspect-[3/4] overflow-hidden border-b border-slate-100 bg-white">
        <LayoutPreview layout={template.layout} />
        <span className="absolute bottom-2 right-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-[9px] font-bold tracking-wide text-white shadow">
          ATS
        </span>
      </div>
      <div className="flex flex-1 flex-col px-3 py-3">
        <p className="text-center text-sm font-semibold text-navy-950">{template.name}</p>
        <p className="mt-1.5 text-center text-[11px] leading-4 text-slate-500">{template.peerNote}</p>
      </div>
    </button>
  )
}
