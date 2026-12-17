// Wiring tests for the credential refresh flow: every `renewViaCli` call is a
// billed Claude session (#3309), so these count how often it is launched.

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { createCredentialsRefresher, type CredentialsRefreshIo } from "../../server/system/credentialsRefresh.js";
import { MAX_CONSECUTIVE_RENEWAL_FAILURES, RENEWAL_RETRY_COOLDOWN_MS, keychainOrFileReader } from "../../server/system/credentialsState.js";

const START_MS = Date.parse("2026-09-26T00:00:00Z");
const ONE_HOUR_MS = 3_600_000;

function blob(oauth: Record<string, unknown>): string {
  return JSON.stringify({ claudeAiOauth: { accessToken: "sk-ant-oat", refreshToken: "sk-ant-ort", expiresAt: START_MS + ONE_HOUR_MS, ...oauth } });
}

const EXPIRED = blob({ expiresAt: START_MS - ONE_HOUR_MS });
const EMPTY_ITEM = JSON.stringify({ claudeAiOauth: { accessToken: "", refreshToken: "", expiresAt: 0, scopes: [] } });

interface FakeRefreshIo extends CredentialsRefreshIo {
  renewals: number;
  clockMs: number;
  /** While true the fake reports settings blocking the launch, and launches nothing. */
  blockedBy: boolean;
}

/** Keychain returns `keychain[i]` on the i-th read (the last entry repeats); the CLI "responds" with `renewResponds`. */
function makeFakeRefreshIo(keychain: (string | null)[], renewResponds = true): FakeRefreshIo {
  let reads = 0;
  const fakeRefreshIo: FakeRefreshIo = {
    renewals: 0,
    clockMs: START_MS,
    blockedBy: false,
    storeName: "the test store",
    readCredentials: async () => keychain[Math.min(reads++, keychain.length - 1)] ?? null,
    renewViaCli: async () => {
      if (fakeRefreshIo.blockedBy) return "blocked";
      fakeRefreshIo.renewals += 1;
      return renewResponds ? "responded" : "failed";
    },
    nowMs: () => fakeRefreshIo.clockMs,
  };
  return fakeRefreshIo;
}

/** `times` sequential refreshes, each past the previous one's cooldown. */
async function refreshPastCooldowns(refresh: () => Promise<boolean>, fakeRefreshIo: FakeRefreshIo, times: number): Promise<void> {
  await Array.from({ length: times }).reduce<Promise<void>>(async (previous) => {
    await previous;
    await refresh();
    fakeRefreshIo.clockMs += RENEWAL_RETRY_COOLDOWN_MS;
  }, Promise.resolve());
}

describe("createCredentialsRefresher", () => {
  it("accepts a valid token without launching the CLI", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([blob({})]);
    assert.equal(await createCredentialsRefresher(fakeRefreshIo)(), true);
    assert.equal(fakeRefreshIo.renewals, 0);
  });

  // The #3309 loop: an empty Keychain item used to launch a session on every call.
  it("never launches the CLI for credentials no renewal can fix", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([EMPTY_ITEM]);
    const refresh = createCredentialsRefresher(fakeRefreshIo);
    for (let call = 0; call < 5; call += 1) assert.equal(await refresh(), false);
    assert.equal(fakeRefreshIo.renewals, 0);
  });

  it("does not launch the CLI when the Keychain has nothing", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([null]);
    assert.equal(await createCredentialsRefresher(fakeRefreshIo)(), false);
    assert.equal(fakeRefreshIo.renewals, 0);
  });

  it("renews an expired token once", async () => {
    const fresh = blob({});
    const fakeRefreshIo = makeFakeRefreshIo([EXPIRED, fresh]);
    assert.equal(await createCredentialsRefresher(fakeRefreshIo)(), true);
    assert.equal(fakeRefreshIo.renewals, 1);
  });

  it("fails when the Keychain is still expired after the CLI responded", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([EXPIRED]);
    assert.equal(await createCredentialsRefresher(fakeRefreshIo)(), false);
    assert.equal(fakeRefreshIo.renewals, 1);
  });

  it("waits out the cooldown before launching the CLI again", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([EXPIRED], false);
    const refresh = createCredentialsRefresher(fakeRefreshIo);
    await refresh();
    await refresh();
    assert.equal(fakeRefreshIo.renewals, 1);
    fakeRefreshIo.clockMs += RENEWAL_RETRY_COOLDOWN_MS;
    await refresh();
    assert.equal(fakeRefreshIo.renewals, 2);
  });

  it("stops launching the CLI after the maximum consecutive failures", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([EXPIRED], false);
    const refresh = createCredentialsRefresher(fakeRefreshIo);
    for (let call = 0; call < MAX_CONSECUTIVE_RENEWAL_FAILURES + 5; call += 1) {
      await refresh();
      fakeRefreshIo.clockMs += RENEWAL_RETRY_COOLDOWN_MS;
    }
    assert.equal(fakeRefreshIo.renewals, MAX_CONSECUTIVE_RENEWAL_FAILURES);
  });

  it("starts renewing again after a fresh login clears the failures", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([EXPIRED], false);
    const refresh = createCredentialsRefresher(fakeRefreshIo);
    for (let call = 0; call < MAX_CONSECUTIVE_RENEWAL_FAILURES; call += 1) {
      await refresh();
      fakeRefreshIo.clockMs += RENEWAL_RETRY_COOLDOWN_MS;
    }
    const keychain = [blob({ expiresAt: fakeRefreshIo.clockMs + ONE_HOUR_MS }), EXPIRED];
    let reads = 0;
    fakeRefreshIo.readCredentials = async () => keychain[Math.min(reads++, keychain.length - 1)] ?? null;
    assert.equal(await refresh(), true);
    await refresh();
    assert.equal(fakeRefreshIo.renewals, MAX_CONSECUTIVE_RENEWAL_FAILURES + 1);
  });

  it("counts a renewal that throws toward the cap", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([EXPIRED]);
    fakeRefreshIo.renewViaCli = async () => {
      fakeRefreshIo.renewals += 1;
      throw new Error("posix_spawnp failed");
    };
    const refresh = createCredentialsRefresher(fakeRefreshIo);
    for (let call = 0; call < MAX_CONSECUTIVE_RENEWAL_FAILURES + 5; call += 1) {
      assert.equal(await refresh(), false);
      fakeRefreshIo.clockMs += RENEWAL_RETRY_COOLDOWN_MS;
    }
    assert.equal(fakeRefreshIo.renewals, MAX_CONSECUTIVE_RENEWAL_FAILURES);
  });

  it("counts a Keychain read that throws after the CLI ran toward the cap", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([EXPIRED]);
    let reads = 0;
    fakeRefreshIo.readCredentials = async () => {
      reads += 1;
      if (reads % 2 === 0) throw new Error("security exited 44");
      return EXPIRED;
    };
    const refresh = createCredentialsRefresher(fakeRefreshIo);
    for (let call = 0; call < MAX_CONSECUTIVE_RENEWAL_FAILURES + 5; call += 1) {
      await refresh();
      fakeRefreshIo.clockMs += RENEWAL_RETRY_COOLDOWN_MS;
    }
    assert.equal(fakeRefreshIo.renewals, MAX_CONSECUTIVE_RENEWAL_FAILURES);
  });

  it("launches nothing while settings block renewal, and does not count it toward the cap", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([EXPIRED], false);
    fakeRefreshIo.blockedBy = true;
    const refresh = createCredentialsRefresher(fakeRefreshIo);
    assert.equal(await refresh(), false);
    await refreshPastCooldowns(refresh, fakeRefreshIo, MAX_CONSECUTIVE_RENEWAL_FAILURES + 1);
    assert.equal(fakeRefreshIo.renewals, 0);
    fakeRefreshIo.blockedBy = false;
    await refresh();
    assert.equal(fakeRefreshIo.renewals, 1);
  });

  it("keeps earlier real failures across a blocked call", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([EXPIRED], false);
    const refresh = createCredentialsRefresher(fakeRefreshIo);
    await refreshPastCooldowns(refresh, fakeRefreshIo, MAX_CONSECUTIVE_RENEWAL_FAILURES - 1);
    fakeRefreshIo.blockedBy = true;
    await refreshPastCooldowns(refresh, fakeRefreshIo, 1);
    fakeRefreshIo.blockedBy = false;
    await refreshPastCooldowns(refresh, fakeRefreshIo, 3);
    assert.equal(fakeRefreshIo.renewals, MAX_CONSECUTIVE_RENEWAL_FAILURES);
  });

  it("does not restart the wait: the call right after a repair launches", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([EXPIRED], false);
    const refresh = createCredentialsRefresher(fakeRefreshIo);
    await refresh();
    fakeRefreshIo.clockMs += RENEWAL_RETRY_COOLDOWN_MS;
    fakeRefreshIo.blockedBy = true;
    await refresh();
    fakeRefreshIo.blockedBy = false;
    await refresh();
    assert.equal(fakeRefreshIo.renewals, 2);
  });

  it("counts a CLI that responded but left the store expired: no relaunch before the wait, then the cap", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([EXPIRED], true);
    const refresh = createCredentialsRefresher(fakeRefreshIo);
    assert.equal(await refresh(), false);
    assert.equal(await refresh(), false);
    assert.equal(fakeRefreshIo.renewals, 1);
    await refreshPastCooldowns(refresh, fakeRefreshIo, MAX_CONSECUTIVE_RENEWAL_FAILURES + 2);
    assert.equal(fakeRefreshIo.renewals, MAX_CONSECUTIVE_RENEWAL_FAILURES);
  });

  it("launches the CLI once for concurrent calls", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([EXPIRED], false);
    const refresh = createCredentialsRefresher(fakeRefreshIo);
    const results = await Promise.all([refresh(), refresh(), refresh()]);
    assert.deepEqual(results, [false, false, false]);
    assert.equal(fakeRefreshIo.renewals, 1);
  });

  it("reports false instead of throwing when the Keychain read fails", async () => {
    const fakeRefreshIo = makeFakeRefreshIo([EXPIRED]);
    fakeRefreshIo.readCredentials = async () => {
      throw new Error("security exited 44");
    };
    assert.equal(await createCredentialsRefresher(fakeRefreshIo)(), false);
    assert.equal(fakeRefreshIo.renewals, 0);
  });
});

// macOS reads the Keychain and the credentials file as one store (#3865): a login
// kept only in the file is renewed and handed over like a Keychain one.
describe("createCredentialsRefresher — the macOS Keychain-or-file reader", () => {
  function twoStoreIo(keychain: string | null, file: { text: string | null }): FakeRefreshIo {
    const fake = makeFakeRefreshIo([]);
    fake.readCredentials = keychainOrFileReader({ readKeychain: async () => keychain, readFile: async () => file.text, nowMs: () => fake.clockMs });
    fake.renewViaCli = async () => {
      fake.renewals += 1;
      file.text = blob({});
      return "responded";
    };
    return fake;
  }

  it("renews an expired login that only the file holds", async () => {
    const fake = twoStoreIo(null, { text: EXPIRED });
    assert.equal(await createCredentialsRefresher(fake)(), true);
    assert.equal(fake.renewals, 1);
  });

  it("launches nothing when the file is valid and the Keychain expired", async () => {
    const fake = twoStoreIo(EXPIRED, { text: blob({}) });
    assert.equal(await createCredentialsRefresher(fake)(), true);
    assert.equal(fake.renewals, 0);
  });
});
