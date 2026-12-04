import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { roleDescription, roleDescriptionKey } from "../../../src/utils/role/description";
import { ROLES, RoleSchema } from "../../../src/config/roles";
import enMessages from "../../../src/lang/en";

const lookup = (table: Record<string, string>) => ({ has: (key: string) => key in table, translate: (key: string) => table[key] ?? key });
const TABLE = { [roleDescriptionKey("general")]: "Everyday assistant." };

describe("roleDescription", () => {
  it("prefers the role's own description, trimmed", () => {
    assert.equal(roleDescription({ id: "general", description: "  Mine.  " }, lookup(TABLE)), "Mine.");
    assert.equal(roleDescription({ id: "custom", description: "A custom role." }, lookup(TABLE)), "A custom role.");
  });

  it("falls back to a built-in role's line in the locale file", () => {
    assert.equal(roleDescription({ id: "general" }, lookup(TABLE)), "Everyday assistant.");
    assert.equal(roleDescription({ id: "general", description: "   " }, lookup(TABLE)), "Everyday assistant.");
  });

  it("is empty for a role with neither", () => {
    assert.equal(roleDescription({ id: "custom" }, lookup(TABLE)), "");
  });
});

describe("built-in role descriptions", () => {
  it("has a line for every built-in role in the English locale file", () => {
    const table: Record<string, unknown> = enMessages.roleDescriptions;
    for (const role of ROLES) assert.equal(typeof table[role.id], "string", role.id);
  });
});

describe("RoleSchema description", () => {
  const base = { id: "custom", name: "Custom", icon: "person", prompt: "p", availablePlugins: [] };

  it("keeps a string, and costs only the field when it has the wrong type", () => {
    assert.equal(RoleSchema.parse({ ...base, description: "Reads charts." }).description, "Reads charts.");
    const parsed = RoleSchema.safeParse({ ...base, description: 3 });
    assert.equal(parsed.success, true);
    assert.equal(parsed.success && parsed.data.description, undefined);
  });
});
