import type { AtsTemplate, AtsTemplateLayout } from '../../resume/atsTemplates.ts'

function MiniLines({ count = 4, tone = 'slate' }: { count?: number; tone?: 'slate' | 'white' | 'ink' }) {
  const color =
    tone === 'white' ? 'bg-white/70' : tone === 'ink' ? 'bg-navy-950/70' : 'bg-slate-300'
  return (
    <div className="space-y-1">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className={`h-1 rounded-full ${color}`}
          style={{ width: `${88 - index * 12}%` }}
        />
      ))}
    </div>
  )
}

function LayoutPreview({ layout }: { layout: AtsTemplateLayout }) {
  if (layout === 'double') {
    return (
      <div className="flex h-full gap-1.5 p-2">
        <div className="flex-[1.4] space-y-2">
          <div className="mx-auto h-2 w-14 rounded-full bg-slate-700" />
          <div className="h-1 w-full rounded bg-slate-200" />
          <MiniLines count={5} />
          <div className="h-1 w-10 rounded bg-slate-400" />
          <MiniLines count={4} />
        </div>
        <div className="flex-1 space-y-2 rounded bg-slate-100 p-1.5">
          <div className="h-1 w-10 rounded bg-slate-500" />
          <MiniLines count={3} />
          <div className="h-1 w-8 rounded bg-slate-500" />
          <MiniLines count={2} />
        </div>
      </div>
    )
  }

  if (layout === 'navy') {
    return (
      <div className="flex h-full">
        <div className="flex-[1.5] space-y-2 p-2">
          <div className="h-2 w-16 rounded-full bg-slate-700" />
          <div className="h-1 w-full rounded bg-slate-200" />
          <MiniLines count={5} />
          <div className="h-1 w-10 rounded bg-slate-400" />
          <MiniLines count={3} />
        </div>
        <div className="flex-1 space-y-2 bg-navy-950 p-2">
          <div className="mx-auto h-5 w-5 rounded-full bg-white/30" />
          <div className="h-1 w-10 rounded bg-white/50" />
          <MiniLines count={3} tone="white" />
          <div className="h-1 w-8 rounded bg-white/50" />
          <MiniLines count={2} tone="white" />
        </div>
      </div>
    )
  }

  if (layout === 'cream') {
    return (
      <div className="flex h-full flex-col items-center gap-2 p-2.5" style={{ background: '#f7f3ea' }}>
        <div className="h-2.5 w-20 rounded-full" style={{ background: '#5c4a32' }} />
        <div className="h-px w-full" style={{ background: '#d6cbb8' }} />
        <div className="w-full space-y-2">
          <div className="mx-auto h-1 w-12 rounded" style={{ background: '#8a7355' }} />
          <MiniLines count={3} tone="ink" />
          <div className="mx-auto h-1 w-10 rounded" style={{ background: '#8a7355' }} />
          <MiniLines count={4} tone="ink" />
        </div>
      </div>
    )
  }

  if (layout === 'impact') {
    return (
      <div className="flex h-full flex-col gap-2 p-2.5">
        <div className="mx-auto h-2 w-16 rounded-full bg-indigo-700" />
        <div className="rounded border border-indigo-100 bg-indigo-50/80 p-1.5">
          <div className="mb-1 h-1 w-12 rounded bg-indigo-500" />
          <MiniLines count={3} />
        </div>
        <div className="h-1 w-10 rounded bg-slate-400" />
        <MiniLines count={4} />
      </div>
    )
  }

  // ivy
  return (
    <div className="flex h-full flex-col items-center gap-2 p-2.5">
      <div className="h-2.5 rounded-full bg-navy-950" style={{ width: '4.5rem' }} />
      <div className="h-1 w-24 rounded bg-slate-300" />
      <div className="h-px w-full bg-slate-300" />
      <div className="w-full space-y-2 pt-1">
        <div className="mx-auto h-1 w-14 rounded bg-navy-950" />
        <MiniLines count={3} />
        <div className="mx-auto h-1 w-12 rounded bg-navy-950" />
        <MiniLines count={4} />
      </div>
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
      <div className="relative aspect-[3/4] overflow-hidden border-b border-slate-100 bg-slate-50">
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
