export function profileTargetRoleFromStored(storedTargetRole: string | null | undefined) {
  return storedTargetRole?.trim() ?? ''
}

export function profileTargetRoleSaveValue(targetRole: string) {
  return targetRole.trim() || null
}

export function profileSavePayload(input: {
  headline: string
  targetRole: string
  skills: string[]
}) {
  return {
    headline: input.headline.trim() || null,
    targetRole: profileTargetRoleSaveValue(input.targetRole),
    skills: input.skills,
  }
}

export function bookingSkillsAfterLaterFindSearch(
  bookingMatchSkills: readonly string[],
  _laterFindSkills: readonly string[],
) {
  return [...bookingMatchSkills]
}
