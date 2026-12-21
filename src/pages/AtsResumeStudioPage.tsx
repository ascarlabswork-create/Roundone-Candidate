import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCopy,
  Coins,
  FileDown,
  FileText,
  LayoutTemplate,
  Loader2,
  RotateCcw,
  Sparkles,
  Wand2,
} from 'lucide-react'
import { AtsTemplateThumb } from '../components/resume/AtsTemplateThumb.tsx'
import { ResumeDocument, ScaledPaper } from '../components/resume/ResumeDocument.tsx'
import { ResumeEditor } from '../components/resume/ResumeEditor.tsx'
import { Button } from '../components/ui/Button.tsx'
import { cn } from '../lib/cn.ts'
import {
  ATS_AI_IMPROVE_COST,
  ATS_AI_SECTION_COST,
  canSpendAiCredits,
  getAiCredits,
  refundAiCredits,
  spendAiCredits,
} from '../resume/aiCredits.ts'
import { requestAtsAiImprove, requestAtsSectionImprove } from '../resume/atsAiImprove.ts'
import { loadAtsStudioPayload, saveAtsStudioPayload } from '../resume/atsStudioStore.ts'
import { ATS_TEMPLATES, getAtsTemplate, type AtsTemplateId } from '../resume/atsTemplates.ts'
import {
  SAMPLE_RESUME_DOC,
  decodeResumeDoc,
  encodeResumeDoc,
  hasResumeContent,
  resumeDocToPlainText,
  resumeDocToWordHtml,
  type ResumeDoc,
  type ResumeSectionKey,
} from '../resume/resumeDoc.ts'
import { parseResumeToDoc } from '../resume/resumeDocParse.ts'
import {
  cleanResumeDoc,
  lintResumeDoc,
  resumeHealthScore,
  tailorResumeDoc,
  type ResumeIssue,
} from '../resume/resumeDocTools.ts'
import { upsertCandidateResume } from '../services/candidateResumes.ts'

type StudioPhase = 'pick' | 'edit'

const SECTION_TABS: Array<{ key: ResumeSectionKey; label: string }> = [
  { key: 'contact', label: 'Contact' },
  { key: 'summary', label: 'Summary' },
  { key: 'skills', label: 'Skills' },
  { key: 'experience', label: 'Experience' },
  { key: 'projects', label: 'Projects' },
  { key: 'education', label: 'Education' },
  { key: 'certifications', label: 'Certifications' },
  { key: 'extras', label: 'More' },
]

function fileSafeName(doc: ResumeDoc) {
  return `${(doc.name.trim() || 'Resume').replace(/[^A-Za-z0-9]+/g, '_')}_Resume`
}

function download(content: string, type: string, filename: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function AtsResumeStudioPage() {
  const navigate = useNavigate()
  const initial = useMemo(() => loadAtsStudioPayload(), [])
  const jobText = initial?.jobText?.trim() ?? ''
  const hasJd = jobText.length >= 40
  const tailorOptions = useMemo(
    () => ({
      jobDescription: hasJd ? jobText : '',
      matchedSkills: initial?.matchedSkills ?? [],
      missingSkills: initial?.missingSkills ?? [],
    }),
    [hasJd, jobText, initial],
  )

  const savedDoc = useMemo(() => decodeResumeDoc(initial?.draftText) ?? decodeResumeDoc(initial?.aiDraft), [initial])
  const [doc, setDoc] = useState<ResumeDoc>(() => {
    if (savedDoc) return savedDoc
    const parsed = cleanResumeDoc(parseResumeToDoc(initial?.resumeText || initial?.draftText || ''))
    return tailorResumeDoc(parsed, tailorOptions)
  })
  const [phase, setPhase] = useState<StudioPhase>(savedDoc ? 'edit' : 'pick')
  const [templateId, setTemplateId] = useState<AtsTemplateId>(initial?.templateId ?? 'classic')
  const [section, setSection] = useState<ResumeSectionKey>('contact')
  const [focusEntryId, setFocusEntryId] = useState<string | null>(null)
  const [aiBusyKey, setAiBusyKey] = useState<string | null>(null)
  const [credits, setCredits] = useState(() => getAiCredits())
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [showAllIssues, setShowAllIssues] = useState(false)
  const [copied, setCopied] = useState(false)
  const dbSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const template = getAtsTemplate(templateId)
  const issues = useMemo(() => lintResumeDoc(doc), [doc])
  const score = resumeHealthScore(issues)
  const galleryDoc = hasResumeContent(doc) && doc.name.trim() ? doc : SAMPLE_RESUME_DOC
  const aiBusy = aiBusyKey != null

  useEffect(() => {
    if (!initial?.resumeText && !initial?.draftText) navigate('/candidate/ats-check', { replace: true })
  }, [initial, navigate])

  useEffect(() => {
    document.body.classList.add('resume-studio-print')
    return () => {
      document.body.classList.remove('resume-studio-print')
      if (dbSaveTimer.current) clearTimeout(dbSaveTimer.current)
    }
  }, [])

  // The first entry of a section opens automatically so its fields are visible.
  useEffect(() => {
    if (section === 'experience' && !doc.experience.some((entry) => entry.id === focusEntryId)) {
      setFocusEntryId(doc.experience[0]?.id ?? null)
    } else if (section === 'education' && !doc.education.some((entry) => entry.id === focusEntryId)) {
      setFocusEntryId(doc.education[0]?.id ?? null)
    } else if (section === 'projects' && !doc.projects.some((entry) => entry.id === focusEntryId)) {
      setFocusEntryId(doc.projects[0]?.id ?? null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section])

  function persist(nextDoc: ResumeDoc, nextTemplate: AtsTemplateId = templateId) {
    if (!initial) return
    const encoded = encodeResumeDoc(nextDoc)
    saveAtsStudioPayload({ ...initial, templateId: nextTemplate, draftText: encoded, aiDraft: encoded })
    if (dbSaveTimer.current) clearTimeout(dbSaveTimer.current)
    dbSaveTimer.current = setTimeout(() => {
      void upsertCandidateResume({
        sourceText: initial.resumeText || resumeDocToPlainText(nextDoc),
        draftText: encoded,
        jobText: initial.jobText || '',
        templateId: nextTemplate,
        matchedSkills: initial.matchedSkills ?? [],
        missingSkills: initial.missingSkills ?? [],
        suggestions: initial.suggestions ?? [],
      }).catch(() => {
        /* session copy is already saved */
      })
    }, 800)
  }

  function updateDoc(next: ResumeDoc) {
    setDoc(next)
    persist(next)
  }

  function chooseTemplate(id: AtsTemplateId) {
    setTemplateId(id)
    persist(doc, id)
    setPhase('edit')
    setError('')
    setInfo(`${getAtsTemplate(id).name} applied. Edit any field on the left — the preview updates as you type.`)
  }

  function spend(cost: number) {
    if (!canSpendAiCredits(cost) || !spendAiCredits(cost)) {
      setError(`You need ${cost} AI credit${cost > 1 ? 's' : ''}. You have ${getAiCredits()} left.`)
      setCredits(getAiCredits())
      return false
    }
    setCredits(getAiCredits())
    return true
  }

  function refund(cost: number) {
    refundAiCredits(cost)
    setCredits(getAiCredits())
  }

  async function onImproveAll() {
    if (!initial || aiBusy) return
    if (!spend(ATS_AI_IMPROVE_COST)) return
    setAiBusyKey('all')
    setError('')
    setInfo('')
    try {
      const outcome = await requestAtsAiImprove({
        resumeText: initial.resumeText,
        doc,
        jobDescription: tailorOptions.jobDescription,
        templateId,
        matchedSkills: tailorOptions.matchedSkills,
        missingSkills: tailorOptions.missingSkills,
        suggestions: initial.suggestions ?? [],
      })
      if (!outcome.ok) {
        refund(ATS_AI_IMPROVE_COST)
        setError('AI could not finish. Credits refunded.')
        return
      }
      updateDoc(outcome.doc)
      setPhase('edit')
      setInfo(
        outcome.source === 'ai'
          ? `AI rewrote your resume${hasJd ? ' for this job' : ''} (−${ATS_AI_IMPROVE_COST} credits). Review every section — facts like employers and dates were kept as-is.`
          : `Polished locally (−${ATS_AI_IMPROVE_COST} credits): action-verb bullets, grouped skills${hasJd ? ', JD-relevant bullets first' : ''}. AI service was unavailable.`,
      )
    } catch {
      refund(ATS_AI_IMPROVE_COST)
      setError('AI improve failed. Credits refunded.')
    } finally {
      setAiBusyKey(null)
    }
  }

  async function onImproveSection(target: 'summary' | 'skills' | 'experience' | 'projects', entryId?: string) {
    if (!initial || aiBusy) return
    if (!spend(ATS_AI_SECTION_COST)) return
    setAiBusyKey(entryId ? `${target}:${entryId}` : target)
    setError('')
    setInfo('')
    try {
      const outcome = await requestAtsSectionImprove({
        doc,
        resumeText: initial.resumeText,
        target,
        entryId,
        jobDescription: tailorOptions.jobDescription,
        matchedSkills: tailorOptions.matchedSkills,
        missingSkills: tailorOptions.missingSkills,
      })
      if (!outcome.ok) {
        refund(ATS_AI_SECTION_COST)
        setError('AI could not improve that section. Credit refunded.')
        return
      }
      updateDoc(outcome.doc)
      setInfo(`${outcome.source === 'ai' ? 'AI updated' : 'Polished'} ${entryId ? 'this entry' : target} (−${ATS_AI_SECTION_COST} credit). Undo by editing the fields directly.`)
    } catch {
      refund(ATS_AI_SECTION_COST)
      setError('Section AI failed. Credit refunded.')
    } finally {
      setAiBusyKey(null)
    }
  }

  function resetFromOriginal() {
    if (!initial?.resumeText) return
    if (!window.confirm('Rebuild the resume from your uploaded file? Your edits in the studio will be replaced.')) return
    const parsed = tailorResumeDoc(cleanResumeDoc(parseResumeToDoc(initial.resumeText)), tailorOptions)
    updateDoc(parsed)
    setInfo('Rebuilt from your uploaded resume.')
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(resumeDocToPlainText(doc, template.sectionOrder))
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      setError('Could not copy. Use Download Word instead.')
    }
  }

  function jumpToIssue(issue: ResumeIssue) {
    setSection(issue.section)
    setFocusEntryId(issue.entryId ?? null)
  }

  const sectionIssueCount = (key: ResumeSectionKey) =>
    issues.filter((issue) => issue.section === key && issue.severity !== 'tip').length
  const sortedIssues = [...issues].sort(
    (a, b) => ['fix', 'improve', 'tip'].indexOf(a.severity) - ['fix', 'improve', 'tip'].indexOf(b.severity),
  )
  const visibleIssues = showAllIssues ? sortedIssues : sortedIssues.slice(0, 4)

  if (!initial) {
    return (
      <div className="px-4 py-16 text-center sm:px-6">
        <p className="text-sm text-slate-600">No resume found.</p>
        <Link to="/candidate/ats-check" className="mt-3 inline-block font-medium text-coral-700 hover:underline">
          Back to ATS Check
        </Link>
      </div>
    )
  }

  return (
    <div className="ats-studio pb-16">
      <div className="border-b border-slate-200 bg-white/90">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/candidate/ats-check"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-navy-950 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to score
            </Link>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-sky-900">Resume studio</p>
              <h1 className="text-lg font-semibold text-navy-950 sm:text-xl">
                {phase === 'pick' ? 'Choose an ATS-friendly template' : 'Edit every field — preview updates live'}
              </h1>
            </div>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-950">
            <Coins className="h-4 w-4" />
            {credits} AI credits
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1400px] space-y-5 px-4 py-6 sm:px-6">
        {phase === 'pick' ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-indigo-800">
                  <LayoutTemplate className="h-3.5 w-3.5" />
                  {galleryDoc === SAMPLE_RESUME_DOC ? 'Template gallery' : 'Your resume in each template'}
                </p>
                <h2 className="mt-1 text-xl font-semibold text-navy-950">Pick a layout — you can switch any time</h2>
                <p className="mt-1 max-w-3xl text-sm text-slate-600">
                  All templates are single-column with standard headings, real text and no tables, icons or photos — the format
                  Workday, Greenhouse, Lever and Naukri parse most reliably.
                </p>
              </div>
              <Button type="button" variant="outline" onClick={() => setPhase('edit')}>
                Skip — start editing →
              </Button>
            </div>
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {ATS_TEMPLATES.filter((item) => item.featured).map((item) => (
                <AtsTemplateThumb
                  key={item.id}
                  template={item}
                  doc={galleryDoc}
                  selected={templateId === item.id}
                  onSelect={() => chooseTemplate(item.id)}
                />
              ))}
            </div>
          </section>
        ) : (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-sm font-semibold text-navy-950" htmlFor="studio-template">
                    Template
                  </label>
                  <select
                    id="studio-template"
                    value={templateId}
                    onChange={(event) => chooseTemplate(event.target.value as AtsTemplateId)}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm text-navy-950"
                  >
                    {ATS_TEMPLATES.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setPhase('pick')}>
                    <LayoutTemplate className="h-4 w-4" />
                    See all
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" disabled={aiBusy} onClick={() => void onImproveAll()} className="ats-ai-glow">
                    {aiBusyKey === 'all' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                    {aiBusyKey === 'all' ? 'AI is rewriting…' : `Improve all with AI (−${ATS_AI_IMPROVE_COST})`}
                  </Button>
                  <Button type="button" size="sm" variant="secondary" onClick={() => window.print()}>
                    <FileDown className="h-4 w-4" />
                    Download PDF
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      download(
                        resumeDocToWordHtml(doc, {
                          sectionOrder: template.sectionOrder,
                          fontFamily: template.style.fontFamily,
                          accent: template.style.accent,
                        }),
                        'application/msword',
                        `${fileSafeName(doc)}.doc`,
                      )
                    }
                  >
                    <FileText className="h-4 w-4" />
                    Word
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => void copyText()}>
                    <ClipboardCopy className="h-4 w-4" />
                    {copied ? 'Copied' : 'Copy text'}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={resetFromOriginal} title="Rebuild from uploaded resume">
                    <RotateCcw className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              {hasJd ? (
                <p className="mt-2 text-xs text-slate-600">
                  Tailoring for the pasted job description. AI rewrites wording and order only — it never adds employers, dates,
                  degrees or skills that aren’t in your resume.
                </p>
              ) : null}
              {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
              {info ? <p className="mt-2 text-sm text-emerald-800">{info}</p> : null}
            </section>

            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
              <div className="min-w-0 space-y-4">
                <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center gap-4">
                    <div
                      className={cn(
                        'grid h-16 w-16 shrink-0 place-items-center rounded-full border-4 text-xl font-bold',
                        score >= 85
                          ? 'border-emerald-400 text-emerald-700'
                          : score >= 65
                            ? 'border-amber-400 text-amber-700'
                            : 'border-rose-400 text-rose-700',
                      )}
                    >
                      {score}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-navy-950">Resume health</p>
                      <p className="text-xs leading-5 text-slate-600">
                        {issues.length === 0
                          ? 'Looks recruiter-ready. Download as PDF or Word.'
                          : `${issues.filter((issue) => issue.severity === 'fix').length} to fix · ${
                              issues.filter((issue) => issue.severity === 'improve').length
                            } to improve · ${issues.filter((issue) => issue.severity === 'tip').length} tips`}
                      </p>
                    </div>
                  </div>
                  {issues.length ? (
                    <ul className="mt-3 space-y-1.5">
                      {visibleIssues.map((issue) => (
                        <li key={issue.id}>
                          <button
                            type="button"
                            onClick={() => jumpToIssue(issue)}
                            className={cn(
                              'flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs leading-5 transition hover:brightness-95',
                              issue.severity === 'fix'
                                ? 'bg-rose-50 text-rose-900'
                                : issue.severity === 'improve'
                                  ? 'bg-amber-50 text-amber-950'
                                  : 'bg-sky-50 text-sky-950',
                            )}
                          >
                            <span className="mt-0.5 shrink-0 rounded bg-white/70 px-1.5 text-[10px] font-bold uppercase">
                              {issue.severity}
                            </span>
                            <span>{issue.message}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" /> No issues found
                    </p>
                  )}
                  {issues.length > 4 ? (
                    <button
                      type="button"
                      className="mt-2 text-xs font-semibold text-indigo-700 hover:underline"
                      onClick={() => setShowAllIssues((value) => !value)}
                    >
                      {showAllIssues ? 'Show fewer' : `Show all ${issues.length}`}
                    </button>
                  ) : null}
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex gap-1 overflow-x-auto border-b border-slate-100 p-2">
                    {SECTION_TABS.map((tab) => {
                      const count = sectionIssueCount(tab.key)
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setSection(tab.key)}
                          className={cn(
                            'relative shrink-0 rounded-lg px-3 py-2 text-sm font-semibold transition',
                            section === tab.key ? 'bg-navy-950 text-white' : 'text-slate-700 hover:bg-slate-100',
                          )}
                        >
                          {tab.label}
                          {count ? (
                            <span className="ml-1.5 inline-grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                              {count}
                            </span>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                  <div className="p-4">
                    <ResumeEditor
                      doc={doc}
                      onChange={updateDoc}
                      section={section}
                      focusEntryId={focusEntryId}
                      onFocusEntry={setFocusEntryId}
                      issues={issues.filter((issue) => issue.section === section)}
                      aiBusyKey={aiBusyKey}
                      aiLabel={`(−${ATS_AI_SECTION_COST})`}
                      aiDisabled={aiBusy}
                      onAi={(target, entryId) => void onImproveSection(target, entryId)}
                    />
                  </div>
                </section>

                <Button
                  type="button"
                  variant="secondary"
                  fullWidth
                  onClick={() => {
                    persist(doc)
                    navigate('/candidate/ats-check')
                  }}
                >
                  <Sparkles className="h-4 w-4" />
                  Save & return to ATS Check
                </Button>
              </div>

              <div className="min-w-0 xl:sticky xl:top-4 xl:self-start">
                <section className="rounded-2xl border border-slate-200 bg-slate-100/80 p-3 shadow-sm sm:p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-navy-950">Live preview · A4</p>
                    <p className="text-xs text-slate-500">{template.name}</p>
                  </div>
                  <div className="max-h-[calc(100vh-7rem)] overflow-y-auto rounded-xl">
                    <ScaledPaper showPageBreaks>
                      <ResumeDocument
                        doc={doc}
                        template={template}
                        className="resume-sheet-shadow"
                        activeSection={section}
                        activeEntryId={focusEntryId}
                      />
                    </ScaledPaper>
                  </div>
                </section>
                {doc.coachingNotes.length ? (
                  <section className="ats-coach-notes mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-amber-950">
                      Coaching notes · not printed on your resume
                    </p>
                    <ul className="mt-2 space-y-1.5 text-sm text-amber-950/90">
                      {doc.coachingNotes.map((note) => (
                        <li key={note}>• {note}</li>
                      ))}
                    </ul>
                  </section>
                ) : null}
              </div>
            </div>
          </>
        )}
      </div>

      {createPortal(
        <div className="resume-print-portal">
          <ResumeDocument doc={doc} template={template} />
        </div>,
        document.body,
      )}
    </div>
  )
}
