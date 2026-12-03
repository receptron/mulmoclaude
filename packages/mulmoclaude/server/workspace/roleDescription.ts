// How a saved role's `description` settles. The agent's manageRoles update may leave out a
// field it did not mean to change, so a missing description keeps the stored one; an empty one (what
// the role form sends when the field is cleared) removes it; anything else is stored trimmed. Pure.

export function withSettledDescription<T extends { description?: unknown }>(
  role: T,
  stored: { description?: string | undefined } | undefined,
): Omit<T, "description"> & { description?: string } {
  const { description, ...rest } = role;
  if (description === undefined) return stored?.description ? { ...rest, description: stored.description } : rest;
  const trimmed = typeof description === "string" ? description.trim() : "";
  return trimmed === "" ? rest : { ...rest, description: trimmed };
}
