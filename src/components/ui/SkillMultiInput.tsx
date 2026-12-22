import { ChevronDown, Plus } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { SKILLS } from '../../data/catalogs.ts'
import { parseSkillDraft, shouldShowSkillSuggestions, splitSkillDraftForCommit } from '../../matching/skillInput.ts'
import { cn } from '../../lib/cn.ts'
import { Button } from './Button.tsx'
import { TextInput } from './primitives.tsx'

type SkillMultiInputProps = {
  id: string
  value: string
  onChange: (draft: string) => void
  selected: string[]
  onAdd: (skills: string[]) => void
  options?: readonly string[]
  max?: number
  placeholder?: string
  disabled?: boolean
  addLabel?: string
  className?: string
  /** Override the helper line under the input. Pass empty string to hide it. */
  hint?: string
  /** Tighter dropdown rows and chips for compact forms (e.g. welcome). */
  compact?: boolean
}

function selectedKeySet(selected: string[]) {
  return new Set(selected.map((skill) => skill.trim().toLowerCase()).filter(Boolean))
}

function activeToken(draft: string) {
  const parts = draft.split(/[,;\n]/)
  return (parts[parts.length - 1] ?? '').trim().toLowerCase()
}

export function SkillMultiInput({
  id,
  value,
  onChange,
  selected,
  onAdd,
  options = SKILLS,
  max,
  placeholder = 'Python, SQL, React',
  disabled = false,
  addLabel = 'Add',
  className,
  hint,
  compact = false,
}: SkillMultiInputProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const fieldRef = useRef<HTMLDivElement | null>(null)
  const [open, setOpen] = useState(false)
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({})
  const selectedKeys = useMemo(() => selectedKeySet(selected), [selected])
  const atMax = typeof max === 'number' && selected.length >= max
  const remaining = typeof max === 'number' ? Math.max(0, max - selected.length) : Infinity
  const filter = activeToken(value)
  const showSuggestions = open && shouldShowSkillSuggestions(value) && !disabled && !atMax

  const suggestions = useMemo(() => {
    const available = options.filter((skill) => !selectedKeys.has(skill.trim().toLowerCase()))
    if (!filter) return available
    const matched = available.filter((skill) => skill.toLowerCase().includes(filter))
    // Prefer prefix hits so "py" surfaces Python ahead of deeper substring matches.
    const ranked = matched.sort((a, b) => {
      const aName = a.toLowerCase()
      const bName = b.toLowerCase()
      const aPrefix = aName.startsWith(filter) ? 0 : 1
      const bPrefix = bName.startsWith(filter) ? 0 : 1
      if (aPrefix !== bPrefix) return aPrefix - bPrefix
      return aName.localeCompare(bName)
    })
    return compact ? ranked.slice(0, 8) : ranked
  }, [options, selectedKeys, filter, compact])

  useLayoutEffect(() => {
    if (!showSuggestions) return
    function placeMenu() {
      const field = fieldRef.current
      if (!field) return
      const rect = field.getBoundingClientRect()
      const menu = document.getElementById(`${id}-suggestions`)
      const menuHeight = menu?.offsetHeight || 180
      const spaceBelow = window.innerHeight - rect.bottom
      const openUp = spaceBelow < menuHeight + 8 && rect.top > menuHeight + 8
      const width = Math.min(rect.width, window.innerWidth - 16)
      const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8)
      setMenuStyle({
        position: 'fixed',
        top: openUp ? Math.max(8, rect.top - menuHeight - 4) : rect.bottom + 4,
        left,
        width,
        zIndex: 80,
        backgroundColor: '#ffffff',
        opacity: 1,
        isolation: 'isolate',
      })
    }
    placeMenu()
    window.addEventListener('resize', placeMenu)
    window.addEventListener('scroll', placeMenu, true)
    return () => {
      window.removeEventListener('resize', placeMenu)
      window.removeEventListener('scroll', placeMenu, true)
    }
  }, [showSuggestions, value, suggestions.length])

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node
      if (rootRef.current?.contains(target)) return
      if (document.getElementById(`${id}-suggestions`)?.contains(target)) return
      setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [id, open])

  function commitSkills(skills: string[]) {
    if (disabled || atMax || skills.length === 0) return
    const limited = typeof max === 'number' ? skills.slice(0, remaining) : skills
    if (limited.length === 0) return
    onAdd(limited)
  }

  function commitDraft(raw: string) {
    const skills = parseSkillDraft(raw)
    if (skills.length === 0) return
    commitSkills(skills)
    onChange('')
  }

  function onDraftChange(next: string) {
    const { complete, remainder } = splitSkillDraftForCommit(next)
    if (complete.length > 0) {
      commitSkills(complete)
      onChange(remainder)
      setOpen(shouldShowSkillSuggestions(remainder))
      return
    }
    onChange(next)
    setOpen(shouldShowSkillSuggestions(next))
  }

  function pickSuggestion(skill: string) {
    if (disabled || atMax) return
    commitSkills([skill])
    onChange('')
    setOpen(false)
  }

  const canAddDraft = Boolean(value.trim()) && !disabled && !atMax
  const helper = hint ?? `Start typing to see suggestions, or press ${addLabel} for a skill you type.`

  return (
    <div ref={rootRef} className={cn('relative z-40', className)}>
      <div ref={fieldRef} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <TextInput
            id={id}
            placeholder={placeholder}
            value={value}
            disabled={disabled || atMax}
            className="pr-10 text-base"
            role="combobox"
            aria-expanded={showSuggestions}
            aria-controls={`${id}-suggestions`}
            aria-autocomplete="list"
            aria-describedby={`${id}-hint`}
            autoComplete="off"
            onFocus={() => {
              setOpen(shouldShowSkillSuggestions(value))
            }}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                if (suggestions.length === 1 && !value.includes(',') && !value.includes(';')) {
                  pickSuggestion(suggestions[0]!)
                  return
                }
                commitDraft(value)
              }
              if (event.key === 'ArrowDown' && shouldShowSkillSuggestions(value)) {
                event.preventDefault()
                setOpen(true)
              }
              if (event.key === 'Escape') setOpen(false)
            }}
            onBlur={() => {
              if (value.includes(',') || value.includes(';')) {
                commitDraft(value)
              }
            }}
          />
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled || atMax || !shouldShowSkillSuggestions(value) || suggestions.length === 0}
            aria-label={showSuggestions ? 'Hide skill suggestions' : 'Show skill suggestions'}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-500 hover:text-navy-950 disabled:opacity-40"
            onMouseDown={(event) => {
              event.preventDefault()
              if (disabled || atMax || !shouldShowSkillSuggestions(value)) return
              setOpen((current) => !current)
            }}
          >
            <ChevronDown className={cn('h-4 w-4 transition', open && 'rotate-180')} />
          </button>

          {showSuggestions
            ? createPortal(
            <div
              id={`${id}-suggestions`}
              role="listbox"
              aria-multiselectable="true"
              aria-label="Skill suggestions"
              className={cn(
                'overflow-auto border border-slate-200 bg-white shadow-[0_18px_40px_-18px_rgba(16,28,53,0.45)] ring-1 ring-black/5',
                compact ? 'max-h-48 rounded-lg py-0.5' : 'max-h-56 rounded-xl py-1',
              )}
              style={{ ...menuStyle, backgroundColor: '#ffffff', opacity: 1 }}
            >
              {suggestions.length === 0 ? (
                <p className={cn('text-slate-500', compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm')}>
                  {filter ? `No matches for “${filter}”. Press Add to use it.` : 'All listed skills are already added.'}
                </p>
              ) : (
                suggestions.map((skill) => (
                  <button
                    key={skill}
                    type="button"
                    role="option"
                    aria-selected={false}
                    className={cn(
                      'flex w-full items-center gap-2 text-left text-navy-950 hover:bg-slate-50',
                      compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-2 text-sm',
                    )}
                    onMouseDown={(event) => {
                      event.preventDefault()
                      pickSuggestion(skill)
                    }}
                  >
                    <Plus
                      className={cn('shrink-0 text-slate-400', compact ? 'h-3 w-3' : 'h-3.5 w-3.5')}
                      aria-hidden
                    />
                    {skill}
                  </button>
                ))
              )}
              {!compact ? (
                typeof max === 'number' ? (
                  <p className="border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-500">
                    Select multiple from this list · {remaining} left
                  </p>
                ) : (
                  <p className="border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-500">
                    Select multiple from this list. Type commas to add several at once.
                  </p>
                )
              ) : null}
            </div>,
            document.body,
          )
            : null}
        </div>
        <Button type="button" variant="outline" onClick={() => commitDraft(value)} disabled={!canAddDraft}>
          <Plus className="h-4 w-4" />
          {addLabel}
        </Button>
      </div>
      {helper || typeof max === 'number' ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-slate-500">
          {helper}
          {typeof max === 'number' ? `${helper ? ' ' : ''}Up to ${max}.` : ''}
        </p>
      ) : (
        <span id={`${id}-hint`} className="sr-only">
          Skill suggestions appear as you type.
        </span>
      )}
    </div>
  )
}
