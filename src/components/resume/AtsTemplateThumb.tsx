import { Check } from 'lucide-react'
import { cn } from '../../lib/cn.ts'
import type { AtsTemplate } from '../../resume/atsTemplates.ts'
import type { ResumeDoc } from '../../resume/resumeDoc.ts'
import { ResumeDocument, ScaledPaper } from './ResumeDocument.tsx'

export function AtsTemplateThumb({
  template,
  doc,
  selected,
  onSelect,
}: {
  template: AtsTemplate
  doc: ResumeDoc
  selected?: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'ats-template-gallery-card group flex h-full flex-col overflow-hidden rounded-2xl border bg-white text-left shadow-sm transition',
        selected
          ? 'border-indigo-400 ring-2 ring-indigo-200'
          : 'border-slate-200 hover:-translate-y-1 hover:border-indigo-200 hover:shadow-md',
      )}
    >
      <div className="relative border-b border-slate-100 bg-slate-100 p-3">
        <div className="pointer-events-none overflow-hidden rounded-md bg-white shadow-sm" aria-hidden>
          <ScaledPaper clipToFirstPage>
            <ResumeDocument doc={doc} template={template} />
          </ScaledPaper>
        </div>
        <span className="absolute bottom-4 right-4 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-1 text-[10px] font-bold tracking-wide text-white shadow">
          ATS SAFE
        </span>
        {selected ? (
          <span className="absolute left-4 top-4 inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2 py-1 text-[10px] font-bold text-white shadow">
            <Check className="h-3 w-3" />
            CURRENT
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col px-4 py-3">
        <p className="text-sm font-semibold text-navy-950">{template.name}</p>
        <p className="mt-1 text-xs leading-5 text-slate-600">{template.blurb}</p>
        <p className="mt-auto pt-2 text-[11px] font-medium text-indigo-800">Best for: {template.bestFor}</p>
      </div>
    </button>
  )
}
