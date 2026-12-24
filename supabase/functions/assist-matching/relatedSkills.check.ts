import { normalizeRelatedSkills, readRelatedSkillsRequest, relatedSkillsSystemPrompt } from "./relatedSkills.ts"

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

expect(readRelatedSkillsRequest({ skills: [], vocabulary: ["Java"] }) === null, "No selected skills is rejected")
expect(readRelatedSkillsRequest({ skills: ["Java"], vocabulary: [] }) === null, "Empty vocabulary is rejected")

const request = readRelatedSkillsRequest({
  skills: ["Java", "java", " "],
  vocabulary: ["Spring Boot", "Kotlin", "Java", "Accounts Payable", "spring boot"],
})
expect(request != null && request.skills.length === 1, "Selected skills are de-duplicated")
expect(request!.vocabulary.length === 4, "Vocabulary is de-duplicated")

const related = normalizeRelatedSkills(
  {
    skills: [
      { skill: "spring boot", reason: "Java framework." },
      { skill: "Java", reason: "Already selected." },
      { skill: "Rust", reason: "Not on the platform." },
      { skill: "Kotlin", reason: "JVM sibling." },
      { skill: "Kotlin", reason: "Duplicate." },
    ],
  },
  request!,
)
expect(related.length === 2, `Only new vocabulary skills are kept (got ${related.map((item) => item.skill).join(", ")})`)
expect(related[0].skill === "Spring Boot", "Vocabulary wording is used, not the model's casing")
expect(normalizeRelatedSkills("garbage", request!).length === 0, "Malformed output yields nothing")
expect(/ONLY from the vocabulary/.test(relatedSkillsSystemPrompt()), "Prompt restricts suggestions to the vocabulary")

console.log("relatedSkills checks passed")
