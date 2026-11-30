// Reading what a package file says it is — before it is put in the ledger, and without running any of
// its code. The file is unpacked into a temporary folder beside the plugins folder (a temporary file
// belongs next to its destination, not in the OS temp dir), read, and removed.
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { linkLeadingOut, resolvesInside } from "./containment.js";
import { extractTgz } from "./extract.js";
import { ensureInsideBase } from "./load.js";
import { resolveEntrySpecifier, toPackageJson } from "./packageJson.js";

export interface InspectedPackage {
  name: string;
  version: string;
  entrySpec: string;
}

const TEMP_PREFIX = ".inspect-";

const UNPARSABLE = Symbol("unparsable");

function parseJsonFile(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf-8"));
  } catch {
    return UNPARSABLE;
  }
}

export type Inspected = { ok: true; value: InspectedPackage } | { ok: false; error: string };

const refuse = (error: string): Inspected => ({ ok: false, error });

function readPackage(dir: string): Inspected {
  const outward = linkLeadingOut(dir);
  if (outward !== null) return refuse(`the package holds a link that leads outside it: ${outward}`);
  const pkgPath = path.join(dir, "package.json");
  if (!existsSync(pkgPath)) return refuse("the package has no package.json");
  const parsed = parseJsonFile(pkgPath);
  if (parsed === UNPARSABLE) return refuse("the package's package.json is not valid JSON");
  const pkg = toPackageJson(parsed);
  if (pkg?.name === undefined || pkg.version === undefined) return refuse("the package's package.json has no name or version");
  const entrySpec = resolveEntrySpecifier(pkg);
  if (entrySpec === null) return refuse("the package's package.json names no server entry (exports, module or main)");
  const entryAbs = path.join(dir, entrySpec);
  if (!ensureInsideBase(entryAbs, dir) || !resolvesInside(entryAbs, dir)) return refuse(`the package's server entry ${entrySpec} is not in it`);
  return { ok: true, value: { name: pkg.name, version: pkg.version, entrySpec } };
}

/** What the package file says it is, or why it is not a package this loader can use. */
export async function inspectPackage(bytes: Uint8Array, pluginsDir: string): Promise<Inspected> {
  const work = await mkdtemp(path.join(pluginsDir, TEMP_PREFIX));
  try {
    const tgz = path.join(work, "package.tgz");
    await writeFile(tgz, bytes);
    const unpacked = path.join(work, "unpacked");
    try {
      extractTgz(tgz, unpacked);
    } catch (err) {
      return refuse(`the file could not be unpacked as a package: ${String(err)}`);
    }
    return readPackage(unpacked);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
