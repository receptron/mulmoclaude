import { randomBytes } from "node:crypto";

const RANDOM_BYTES = 6;
/** The longest file name common filesystems accept. */
const MAX_NAME_BYTES = 255;

/** A fresh sibling name to write `leaf` under before the rename. A `leaf` too long to carry the suffix is left out, so
 *  every name the filesystem accepts can also be written atomically. */
export function stagingNameFor(leaf: string): string {
  const suffix = `.${randomBytes(RANDOM_BYTES).toString("hex")}.tmp`;
  return Buffer.byteLength(leaf + suffix) > MAX_NAME_BYTES ? suffix : `${leaf}${suffix}`;
}
