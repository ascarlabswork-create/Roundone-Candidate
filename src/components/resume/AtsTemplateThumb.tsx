import type { CSSProperties } from 'react'
import type { AtsTemplate, AtsTemplateLayout } from '../../resume/atsTemplates.ts'

/** Full sample resume shown in every gallery card (all sections visible). */
const SAMPLE = {
  name: 'Alex Morgan',
  contact: 'alex@email.com · LinkedIn · Remote',
  summary:
    'Software engineer with 4+ years shipping reliable APIs, cloud services, and customer-facing features across product squads.',
  skills: 'TypeScript · React · Node · AWS · SQL · Docker · Kubernetes · GraphQL',
  experience: [
    'Senior Engineer · Northwind · 2022–Present',
    'Cut API latency 35% and owned on-call for payments.',
    'Led migration to event-driven services across 3 teams.',
    'Engineer · Contoso · 2019–2022',
    'Built CI pipelines and reduced release time by half.',
  ],
  education: ['B.S. Computer Science · State University · 2019', 'Dean’s List · Capstone on distributed systems'],
  projects: ['Payments Hub — real-time ledger for 2M users', 'Resume Studio — ATS resume formatter'],
  certifications: ['AWS Solutions Architect Associate', 'CKA — Certified Kubernetes Administrator'],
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
    <p className={`whitespace-normal break-words ${className}`} style={style}>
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
      className={`mt-2 border-b pb-0.5 text-[6.5px] font-bold uppercase tracking-wide ${className}`}
      style={style}
    >
      {children}
    </p>
  )
}

function BulletList({
  items,
  className = '',
  prefix = '• ',
}: {
  items: string[]
  className?: string
  prefix?: string
}) {
  return (
    <>
      {items.map((line) => (
        <MatterLine key={line} className={className}>
          {`${prefix}${line}`}
        </MatterLine>
      ))}
    </>
  )
}

type Tone = {
  body: string
  mute: string
  label: string
  labelBorder: string
  name: string
}

function FullSections({
  tone,
  align = 'left',
  includeImpact = false,
  experienceClassName,
}: {
  tone: Tone
  align?: 'left' | 'center'
  includeImpact?: boolean
  experienceClassName?: string
}) {
  const alignCls = align === 'center' ? 'text-center' : ''
  return (
    <>
      <SectionLabel className={`${tone.labelBorder} ${tone.label} ${alignCls}`}>Summary</SectionLabel>
      <MatterLine className={`${tone.mute} ${alignCls}`}>{SAMPLE.summary}</MatterLine>

      <SectionLabel className={`${tone.labelBorder} ${tone.label} ${alignCls}`}>Skills</SectionLabel>
      <MatterLine className={`${tone.mute} ${alignCls}`}>{SAMPLE.skills}</MatterLine>

      {includeImpact ? (
        <>
          <SectionLabel className={`${tone.labelBorder} ${tone.label} ${alignCls}`}>Key impact</SectionLabel>
          <BulletList items={SAMPLE.impact} className={`${tone.mute} ${alignCls}`} />
        </>
      ) : null}

      <SectionLabel className={`${tone.labelBorder} ${tone.label} ${alignCls}`}>Experience</SectionLabel>
      <div className={experienceClassName}>
        {SAMPLE.experience.map((line) => (
          <MatterLine
            key={line}
            className={
              line.includes('·')
                ? `mt-1.5 font-semibold text-slate-800 ${alignCls}`
                : `${tone.mute} ${alignCls}`
            }
          >
            {line.includes('·') ? line : `• ${line}`}
          </MatterLine>
        ))}
      </div>

      <SectionLabel className={`${tone.labelBorder} ${tone.label} ${alignCls}`}>Projects</SectionLabel>
      <BulletList items={SAMPLE.projects} className={`${tone.mute} ${alignCls}`} />

      <SectionLabel className={`${tone.labelBorder} ${tone.label} ${alignCls}`}>Education</SectionLabel>
      <BulletList items={SAMPLE.education} className={`${tone.mute} ${alignCls}`} />

      <SectionLabel className={`${tone.labelBorder} ${tone.label} ${alignCls}`}>Certifications</SectionLabel>
      <BulletList items={SAMPLE.certifications} className={`${tone.mute} ${alignCls}`} />
    </>
  )
}

function SidebarSections({ light }: { light?: boolean }) {
  const label = light
    ? 'mt-0 border-slate-300 text-navy-950'
    : 'mt-0 border-white/30 text-white'
  const mute = light ? 'text-[6px] leading-[7.5px] text-slate-600' : 'text-[6px] leading-[7.5px] text-white/80'
  return (
    <>
      <SectionLabel className={label}>Skills</SectionLabel>
      <MatterLine className={mute}>{SAMPLE.skills}</MatterLine>
      <SectionLabel className={`${label} !mt-2`}>Education</SectionLabel>
      <BulletList items={SAMPLE.education} className={mute} />
      <SectionLabel className={`${label} !mt-2`}>Highlights</SectionLabel>
      <BulletList items={SAMPLE.impact} className={mute} />
      <SectionLabel className={`${label} !mt-2`}>Certifications</SectionLabel>
      <BulletList items={SAMPLE.certifications} className={mute} />
    </>
  )
}

function HeaderBlock({
  className = '',
  nameClassName,
  contactClassName,
  align = 'left',
}: {
  className?: string
  nameClassName: string
  contactClassName: string
  align?: 'left' | 'center'
}) {
  return (
    <div className={`${className} ${align === 'center' ? 'text-center' : ''}`}>
      <MatterLine className={nameClassName}>{SAMPLE.name}</MatterLine>
      <MatterLine className={contactClassName}>{SAMPLE.contact}</MatterLine>
    </div>
  )
}

function LayoutPreview({ layout }: { layout: AtsTemplateLayout }) {
  const slate: Tone = {
    body: 'text-[6.5px] leading-[8px] text-slate-700',
    mute: 'text-[6px] leading-[7.5px] text-slate-600',
    label: 'text-navy-950',
    labelBorder: 'border-slate-300',
    name: 'text-navy-950',
  }

  if (layout === 'double') {
    return (
      <div className={`flex gap-1.5 p-2 ${slate.body}`}>
        <div className="min-w-0 flex-[1.45]">
          <HeaderBlock
            align="center"
            nameClassName="text-[8px] font-semibold text-navy-950"
            contactClassName={slate.mute}
          />
          <FullSections
            tone={slate}
            includeImpact={false}
          />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5 rounded bg-slate-100 p-1.5">
          <SidebarSections light />
        </div>
      </div>
    )
  }

  if (layout === 'navy') {
    return (
      <div className="flex">
        <div className={`min-w-0 flex-[1.5] p-2 ${slate.body}`}>
          <HeaderBlock
            nameClassName="text-[8px] font-semibold text-navy-950"
            contactClassName={slate.mute}
          />
          <SectionLabel className="border-slate-300 text-navy-950">Summary</SectionLabel>
          <MatterLine className={slate.mute}>{SAMPLE.summary}</MatterLine>
          <SectionLabel className="border-slate-300 text-navy-950">Experience</SectionLabel>
          {SAMPLE.experience.map((line) => (
            <MatterLine
              key={line}
              className={line.includes('·') ? 'mt-1.5 font-semibold text-slate-800' : slate.mute}
            >
              {line.includes('·') ? line : `• ${line}`}
            </MatterLine>
          ))}
          <SectionLabel className="border-slate-300 text-navy-950">Projects</SectionLabel>
          <BulletList items={SAMPLE.projects} className={slate.mute} />
        </div>
        <div className="min-w-0 flex-1 bg-navy-950 p-2 text-[6.5px] leading-[8px] text-white/90">
          <div className="mx-auto mb-1.5 h-6 w-6 rounded-full bg-white/25" aria-hidden />
          <SidebarSections />
        </div>
      </div>
    )
  }

  if (layout === 'cream') {
    return (
      <div className={`flex flex-col p-2.5 ${slate.body}`} style={{ background: '#f7f3ea', color: '#4a3b28' }}>
        <HeaderBlock
          align="center"
          nameClassName="font-serif text-[8px] font-semibold"
          contactClassName="text-[6px]"
        />
        <div className="my-1.5 h-px w-full" style={{ background: '#d6cbb8' }} />
        <FullSections
          tone={{
            body: slate.body,
            mute: 'text-[6px] leading-[7.5px]',
            label: 'text-amber-950',
            labelBorder: 'border-amber-200/80',
            name: 'text-amber-950',
          }}
          align="center"
        />
      </div>
    )
  }

  if (layout === 'impact') {
    const tone: Tone = {
      body: slate.body,
      mute: slate.mute,
      label: 'text-indigo-900',
      labelBorder: 'border-indigo-200',
      name: 'text-indigo-900',
    }
    return (
      <div className={`flex flex-col p-2 ${tone.body}`}>
        <HeaderBlock
          align="center"
          nameClassName="text-[8px] font-semibold text-indigo-900"
          contactClassName={tone.mute}
        />
        <div className="mt-1.5 rounded border border-indigo-100 bg-indigo-50/90 p-1.5">
          <SectionLabel className="mt-0 border-indigo-200 text-indigo-900">Key impact</SectionLabel>
          <BulletList items={SAMPLE.impact} className="text-[6px] text-indigo-950" />
        </div>
        <FullSections tone={tone} includeImpact={false} />
      </div>
    )
  }

  if (layout === 'modern') {
    const tone: Tone = {
      body: slate.body,
      mute: slate.mute,
      label: 'text-teal-900',
      labelBorder: 'border-teal-200',
      name: 'text-white',
    }
    return (
      <div className={`flex flex-col ${tone.body}`}>
        <div className="bg-teal-700 px-2 py-2 text-white">
          <HeaderBlock
            nameClassName="text-[8px] font-semibold text-white"
            contactClassName="text-[6px] text-teal-50"
          />
        </div>
        <div className="p-2">
          <FullSections tone={tone} />
        </div>
      </div>
    )
  }

  if (layout === 'timeline') {
    return (
      <div className={`flex flex-col p-2 ${slate.body}`}>
        <HeaderBlock
          nameClassName="text-[8px] font-semibold text-navy-950"
          contactClassName={slate.mute}
        />
        <FullSections tone={slate} experienceClassName="mt-1 border-l-2 border-sky-400 pl-2" />
      </div>
    )
  }

  if (layout === 'bold') {
    return (
      <div className={`flex flex-col p-2 ${slate.body}`}>
        <div className="border-b-2 border-navy-950 pb-1.5">
          <MatterLine className="text-[9px] font-black uppercase tracking-tight text-navy-950">{SAMPLE.name}</MatterLine>
          <MatterLine className={slate.mute}>{SAMPLE.contact}</MatterLine>
        </div>
        <FullSections
          tone={{
            ...slate,
            labelBorder: 'border-slate-400',
          }}
        />
      </div>
    )
  }

  // ivy — full single-column resume
  return (
    <div className={`flex flex-col p-2.5 ${slate.body}`}>
      <HeaderBlock
        align="center"
        nameClassName="font-serif text-[8px] font-semibold text-navy-950"
        contactClassName={slate.mute}
      />
      <div className="my-1.5 h-px w-full bg-slate-300" />
      <FullSections
        tone={{
          ...slate,
          labelBorder: 'border-navy-950/30',
        }}
        align="center"
      />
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
      className={`ats-template-gallery-card group flex h-full flex-col overflow-hidden rounded-2xl border bg-white text-left shadow-sm transition ${
        selected
          ? 'border-indigo-400 ring-2 ring-indigo-200'
          : 'border-slate-200 hover:-translate-y-1 hover:border-indigo-200 hover:shadow-md'
      }`}
    >
      <div className="relative min-h-[28rem] flex-1 border-b border-slate-100 bg-white">
        <LayoutPreview layout={template.layout} />
        <span className="absolute bottom-2 right-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-[9px] font-bold tracking-wide text-white shadow">
          ATS
        </span>
      </div>
      <div className="flex flex-col px-3 py-3">
        <p className="text-center text-sm font-semibold text-navy-950">{template.name}</p>
        <p className="mt-1.5 text-center text-[11px] leading-4 text-slate-500">{template.peerNote}</p>
      </div>
    </button>
  )
}
