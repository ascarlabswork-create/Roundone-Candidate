import { normalizeSkillVerdicts, readSkillMatchRequest, skillMatchSystemPrompt } from "./atsSkillMatch.ts"

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const resume =
  "SAP Technical Consultant. Built OData services in SAP Gateway. Rewrote reports with ABAP on HANA. Designed ABAP Objects class hierarchy for pricing. Crystal Reports and SSRS dashboards."

expect(readSkillMatchRequest({ resume_text: "short", skills: [{ skill: "ABAP" }] }) === null, "Too-short resume is rejected")
expect(readSkillMatchRequest({ resume_text: resume, skills: [] }) === null, "No skills is rejected")

const request = readSkillMatchRequest({
  resume_text: resume,
  job_context: "SAP ABAP developer",
  skills: [
    { skill: "ABAP RAP", current: "related", evidence: "ABAP Objects" },
    { skill: "Business Intelligence Reporting" },
    { skill: "Snowflake" },
    { skill: "abap rap" },
    { skill: "" },
  ],
})
expect(request != null && request.skills.length === 3, "Skills are de-duplicated and empty ones dropped")

const verdicts = normalizeSkillVerdicts(
  {
    verdicts: [
      { skill: "ABAP RAP", kind: "related", evidence: "ABAP Objects", reason: "Classic ABAP, not RAP." },
      { skill: "Business Intelligence Reporting", kind: "equivalent", evidence: "Crystal Reports and SSRS", reason: "BI reporting tools." },
      { skill: "Snowflake", kind: "equivalent", evidence: "Snowflake warehouse", reason: "Invented." },
      { skill: "Kubernetes", kind: "equivalent", evidence: "ABAP", reason: "Not requested." },
    ],
  },
  request!,
)
expect(verdicts.length === 2, "Ungrounded and unrequested verdicts are dropped")
expect(verdicts.some((item) => item.skill === "Business Intelligence Reporting" && item.kind === "equivalent"), "Grounded equivalent kept")
expect(normalizeSkillVerdicts("garbage", request!).length === 0, "Malformed output yields nothing")
expect(/Tableau is not Power BI/.test(skillMatchSystemPrompt()), "Prompt guards against competing-tool false positives")

console.log("atsSkillMatch checks passed")
