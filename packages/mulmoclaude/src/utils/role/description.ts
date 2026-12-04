// What the role list says about a role when the user points at it (#1037 A-4). A role's own
// `description` wins — a custom role, or one that overrides a built-in — and a built-in role falls
// back to its line in the locale file. Pure: the caller hands in its i18n lookups.

import type { Role } from "../../config/roles";

export interface DescriptionLookup {
  /** Whether the locale file has `key`. */
  has: (key: string) => boolean;
  translate: (key: string) => string;
}

export const roleDescriptionKey = (roleId: string): string => `roleDescriptions.${roleId}`;

export function roleDescription(role: Pick<Role, "id" | "description">, lookup: DescriptionLookup): string {
  const own = role.description?.trim() ?? "";
  if (own !== "") return own;
  const key = roleDescriptionKey(role.id);
  return lookup.has(key) ? lookup.translate(key) : "";
}
