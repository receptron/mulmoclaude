import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { saveChanges } from "../../../../plugins/collection-plugin/src/vue/saveChanges";

const PATCH = { set: { title: "new" }, unset: ["memo"] };
const WHOLE = { id: "first", title: "new", status: "open" };

function recordingHost() {
  const sent: unknown[][] = [];
  const send = async (...args: unknown[]) => {
    sent.push(args);
    return { ok: true as const, data: { itemId: "first", item: WHOLE } };
  };
  return { sent, send };
}

describe("saveChanges", () => {
  it("sends the patch to a host that takes one", async () => {
    const [patched, updated] = [recordingHost(), recordingHost()];
    await saveChanges({ patchItem: patched.send, updateItem: updated.send }, "notes", "first", PATCH, WHOLE);
    assert.deepEqual([patched.sent, updated.sent], [[["notes", "first", PATCH]], []]);
  });

  it("sends the whole record to a host that does not", async () => {
    const updated = recordingHost();
    await saveChanges({ updateItem: updated.send }, "notes", "first", PATCH, WHOLE);
    assert.deepEqual(updated.sent, [["notes", "first", WHOLE]]);
  });
});
