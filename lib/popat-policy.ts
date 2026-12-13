/** Shared, pure policy for Popat, the AI assistant a team member can be given. No database or session imports. */
export const POPAT_NAME = "Popat"

/** An account with no saved choice (made before this option existed) keeps the assistant. Only an explicit "no" removes it. */
export const popatAllowed = (saved: boolean | null | undefined) => saved !== false

export const POPAT_OFF_MESSAGE = "Popat, the AI assistant, is not assigned to your account. Ask your manager if you need it."
