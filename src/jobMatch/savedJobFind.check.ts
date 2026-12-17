import { savedJobFindPath, shouldAutoFindSavedJobInterviewers } from './savedJobFind.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const targetId = 'job-target-1'
expect(
  savedJobFindPath(targetId) === '/candidate/job-match?target=job-target-1&find=1',
  'Saved job find path opens the job and starts interviewer search',
)
expect(
  shouldAutoFindSavedJobInterviewers({ targetId, findParam: '1' }) === true,
  'Profile Find interviewers starts a skill search',
)
expect(
  shouldAutoFindSavedJobInterviewers({ targetId, findParam: null }) === false,
  'Opening a saved job for review does not auto-search',
)
expect(
  shouldAutoFindSavedJobInterviewers({ targetId: null, findParam: '1' }) === false,
  'Find flag without a saved job does not auto-search',
)

console.log('saved job find checks passed')
