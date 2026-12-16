import { FolderDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { INTERVIEW_NOTES_MAX } from '../../interview/roomExperience.ts'
import { interviewNotesFileName, SaveCancelledError, saveTextToComputer } from '../../interview/saveNotesFile.ts'
import { supabase } from '../../lib/supabase.ts'
import { loadInterviewNotes, saveInterviewNotes } from '../../services/interviewRoomExperience.ts'
import { Button } from '../ui/Button.tsx'

export function InterviewNotesPanel({
  notes,
  status,
  exporting,
  exportError,
  onChange,
  onSave,
  onSaveToComputer,
  onClose,
}: {
  notes: string
  status: 'idle' | 'saving' | 'saved' | 'error'
  exporting?: boolean
  exportError?: string | null
  onChange: (value: string) => void
  onSave: () => void
  onSaveToComputer: () => void
  onClose: () => void
}) {
  const label =
    status === 'saving'
      ? 'Saving...'
      : status === 'saved'
        ? 'Saved with this interview. Only you can read them.'
        : status === 'error'
          ? 'Could not save notes.'
          : 'Saved privately with this interview. Only you can read them.'
  return (
    <section className="flex h-full min-h-0 flex-col bg-white text-slate-800">
      <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="font-semibold text-navy-950">Notes</h2>
        <button type="button" className="text-sm text-slate-500 hover:text-navy-950" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col p-4">
        <p className="mb-3 text-xs text-slate-500">
          Save keeps these on your account. Save to computer writes a .txt copy you can pick a folder for on this PC.
        </p>
        <textarea
          value={notes}
          maxLength={INTERVIEW_NOTES_MAX}
          aria-label="Private notes"
          placeholder="Private notes. Only you can see these."
          className="min-h-40 w-full flex-1 resize-none rounded-lg border border-slate-200 p-3 text-sm"
          onChange={(event) => onChange(event.target.value)}
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className={`text-xs ${status === 'error' || exportError ? 'text-red-600' : 'text-slate-500'}`}>
            {exportError ?? label}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onSaveToComputer}
              disabled={exporting || !notes.trim()}
            >
              <FolderDown className="h-4 w-4" />
              {exporting ? 'Saving…' : 'Save to computer'}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={onSave} disabled={status === 'saving'}>
              {status === 'saving' ? 'Saving...' : status === 'saved' ? 'Saved' : 'Save'}
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}

export function InterviewNotesCard({
  sessionId,
  interviewerName,
  startsAtUtc,
}: {
  sessionId: string
  interviewerName: string
  startsAtUtc: string
}) {
  const [userId, setUserId] = useState('')
  const [notes, setNotes] = useState('')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const ready = useRef(false)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    void supabase.auth.getUser().then(({ data }) => {
      if (!cancelled && data.user) setUserId(data.user.id)
    })
    void loadInterviewNotes(sessionId)
      .then((value) => {
        if (cancelled) return
        setNotes(value)
        ready.current = true
      })
      .catch(() => {
        if (!cancelled) setStatus('error')
      })
    return () => {
      cancelled = true
      if (timer.current != null) window.clearTimeout(timer.current)
    }
  }, [sessionId])

  async function persist(value: string) {
    if (!userId) return
    setStatus('saving')
    try {
      await saveInterviewNotes(sessionId, userId, value)
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }

  async function saveToComputer() {
    if (!notes.trim() || exporting) return
    setExporting(true)
    setExportError(null)
    try {
      await saveTextToComputer(notes, interviewNotesFileName(interviewerName, startsAtUtc))
    } catch (caught) {
      if (caught instanceof SaveCancelledError) return
      setExportError(caught instanceof Error ? caught.message : 'Could not save notes to this computer.')
    } finally {
      setExporting(false)
    }
  }

  const label =
    status === 'saving' ? 'Saving...' : status === 'saved' ? 'Saved' : status === 'error' ? 'Could not save notes.' : 'Only you can see these notes.'

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-left">
      <h2 className="font-semibold text-navy-950">Your private notes</h2>
      <p className="mt-1 text-xs text-slate-500">
        Save keeps these on your account. Save to computer writes a .txt copy on this PC.
      </p>
      <textarea
        value={notes}
        maxLength={INTERVIEW_NOTES_MAX}
        aria-label="Private notes"
        placeholder="Private notes. Only you can see these."
        className="mt-2 min-h-32 w-full rounded-lg border border-slate-200 p-3 text-sm"
        onChange={(event) => {
          const value = event.target.value
          setNotes(value)
          if (!ready.current || !userId) return
          if (timer.current != null) window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => void persist(value), 800)
        }}
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className={`text-xs ${status === 'error' || exportError ? 'text-red-600' : 'text-slate-500'}`}>
          {exportError ?? label}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={exporting || !notes.trim()}
            onClick={() => void saveToComputer()}
          >
            <FolderDown className="h-4 w-4" />
            {exporting ? 'Saving…' : 'Save to computer'}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={status === 'saving' || !userId} onClick={() => void persist(notes)}>
            Save
          </Button>
        </div>
      </div>
    </section>
  )
}
