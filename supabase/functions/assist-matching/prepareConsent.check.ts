import { prepareConsentError, readPrepareConsent } from "./prepareConsent.ts"

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

const BACKGROUND = "Five years building Spring Boot services and React dashboards."

for (const consent of [true, false, undefined, "true", 1, null]) {
  expect(prepareConsentError("", consent) === null, `Empty background never needs consent (${String(consent)})`)
  expect(prepareConsentError("   \n ", consent) === null, `Whitespace-only background never needs consent (${String(consent)})`)
}

expect(prepareConsentError(BACKGROUND, true) === null, "Background with consent is allowed")
for (const consent of [false, undefined, null, "true", 1, "yes"]) {
  expect(prepareConsentError(BACKGROUND, consent) === "consent_required", `Background without strict true consent is rejected (${String(consent)})`)
}

expect(readPrepareConsent({}, { backgroundConsent: true }) === true, "Reads camelCase consent")
expect(readPrepareConsent({}, { background_consent: true }) === true, "Reads snake_case consent")
expect(readPrepareConsent({ background_consent: true }, {}) === true, "Reads top-level consent")
expect(readPrepareConsent({}, {}) === false, "Missing consent is false")
expect(readPrepareConsent({}, { backgroundConsent: "true" }) === false, "String consent is not accepted")
expect(readPrepareConsent({ background_consent: true }, { backgroundConsent: false }) === false, "Explicit input refusal wins")

console.log("prepareConsent checks passed")
