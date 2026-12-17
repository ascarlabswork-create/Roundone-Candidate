import { parseSkillDraft, shouldShowSkillSuggestions, splitSkillDraftForCommit } from './skillInput.ts'

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

expect(shouldShowSkillSuggestions('') === false, 'empty field does not suggest')
expect(shouldShowSkillSuggestions('   ') === false, 'blank field does not suggest')
expect(shouldShowSkillSuggestions('ja') === true, 'typing opens suggestions')
expect(JSON.stringify(parseSkillDraft('Excel')) === JSON.stringify(['Excel']), 'manual skill text can be added')
expect(JSON.stringify(parseSkillDraft('Python, SQL')) === JSON.stringify(['Python', 'SQL']), 'comma draft adds several skills')
expect(splitSkillDraftForCommit('Py').complete.length === 0, 'partial type stays in the draft')

console.log('skillInput.check passed')
