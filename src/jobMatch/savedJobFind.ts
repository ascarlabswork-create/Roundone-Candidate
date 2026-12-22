export const SAVED_JOB_FIND_PARAM = 'find'

export function savedJobFindPath(targetId: string) {
  const id = targetId.trim()
  return `/candidate/job-match?target=${encodeURIComponent(id)}&${SAVED_JOB_FIND_PARAM}=1`
}

export function shouldAutoFindSavedJobInterviewers(input: {
  targetId: string | null
  findParam: string | null
}) {
  return Boolean(input.targetId?.trim()) && input.findParam === '1'
}
