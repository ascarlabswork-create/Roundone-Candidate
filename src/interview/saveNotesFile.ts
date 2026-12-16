export class SaveCancelledError extends Error {
  constructor() {
    super('Save cancelled')
    this.name = 'SaveCancelledError'
  }
}

export function fileSafeName(value: string) {
  const cleaned = value
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.slice(0, 80) || 'interview'
}

export function interviewNotesFileName(interviewerName: string, at: Date | string) {
  const date = (at instanceof Date ? at : new Date(at)).toISOString().slice(0, 10)
  return `interview-notes-${fileSafeName(interviewerName)}-${date}.txt`
}

function isAbortError(error: unknown) {
  return (error instanceof DOMException || error instanceof Error) && error.name === 'AbortError'
}

type SaveFilePickerWindow = Window & {
  showSaveFilePicker?: (options: {
    suggestedName?: string
    types?: Array<{ description: string; accept: Record<string, string[]> }>
  }) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob) => Promise<void>
      close: () => Promise<void>
    }>
  }>
}

async function pickSaveLocation(fileName: string) {
  const picker = (window as SaveFilePickerWindow).showSaveFilePicker
  if (!picker) return null
  try {
    return await picker({
      suggestedName: fileName,
      types: [{ description: 'Text file', accept: { 'text/plain': ['.txt'] } }],
    })
  } catch (error) {
    if (isAbortError(error)) throw new SaveCancelledError()
    return null
  }
}

function triggerBrowserDownload(blob: Blob, fileName: string) {
  const href = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = href
  link.download = fileName
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export async function saveTextToComputer(text: string, fileName: string) {
  const blob = new Blob([text], { type: 'text/plain' })
  const handle = await pickSaveLocation(fileName)
  if (!handle) {
    triggerBrowserDownload(blob, fileName)
    return
  }
  const writable = await handle.createWritable()
  await writable.write(blob)
  await writable.close()
}
