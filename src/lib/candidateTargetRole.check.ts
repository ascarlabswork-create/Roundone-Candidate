import {
  bookingSkillsAfterLaterFindSearch,
  profileSavePayload,
  profileTargetRoleFromStored,
} from './candidateTargetRole.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const welcomeRole = 'Backend Developer'
const profilePrefill = profileTargetRoleFromStored(welcomeRole)
expect(profilePrefill === 'Backend Developer', 'Welcome role appears in Profile Target role')

const edited = profileSavePayload({
  headline: 'SDE 2 preparing for Google',
  targetRole: '  Product Manager  ',
  skills: ['Python', 'SQL'],
})
expect(edited.targetRole === 'Product Manager', 'Profile save writes the edited target role')
expect(edited.headline === 'SDE 2 preparing for Google', 'Target role stays separate from Headline')
expect(JSON.stringify(edited.skills) === JSON.stringify(['Python', 'SQL']), 'Target role stays separate from Skills')

const refreshed = profileTargetRoleFromStored(edited.targetRole)
expect(refreshed === 'Product Manager', 'Edited target role survives refresh')

const pythonBooking = bookingSkillsAfterLaterFindSearch(['Python'], ['SQL'])
expect(JSON.stringify(pythonBooking) === JSON.stringify(['Python']), 'Later SQL search does not relabel a Python booking')

console.log('candidate target role checks passed')
