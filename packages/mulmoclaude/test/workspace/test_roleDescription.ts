import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withSettledDescription } from "../../server/workspace/roleDescription.js";

const role: { id: string; name: string; description?: unknown } = { id: "a", name: "A" };

describe("withSettledDescription", () => {
  it("keeps the stored description when the update leaves the field out", () => {
    assert.deepEqual(withSettledDescription(role, { description: "Stored." }), { ...role, description: "Stored." });
    assert.deepEqual(withSettledDescription(role, undefined), role);
    assert.deepEqual(withSettledDescription(role, {}), role);
  });

  it("clears it when the update sends an empty or blank one", () => {
    assert.deepEqual(withSettledDescription({ ...role, description: "" }, { description: "Stored." }), role);
    assert.deepEqual(withSettledDescription({ ...role, description: "   " }, { description: "Stored." }), role);
  });

  it("stores a sent description trimmed, over the stored one", () => {
    assert.deepEqual(withSettledDescription({ ...role, description: "  New.  " }, { description: "Stored." }), { ...role, description: "New." });
  });

  it("drops a description that is not a string", () => {
    assert.deepEqual(withSettledDescription({ ...role, description: 3 }, { description: "Stored." }), role);
  });
});
