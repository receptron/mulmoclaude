// A file copied from an opened source to an opened destination a piece at a time, so its size is bounded by neither memory
// nor the largest buffer Node.js allocates.
import { readSync, writeFileSync } from "node:fs";
import type { FileHandle } from "node:fs/promises";

const BYTES_PER_MIB = 1024 * 1024;
const COPY_CHUNK_BYTES = BYTES_PER_MIB;

/** Content a verified writer copies from an opened file, instead of bytes it is given. */
export interface CopyFrom {
  copyFrom: FileHandle;
}

/** The synchronous form of `CopyFrom`: an opened file descriptor. */
export interface CopyFromDescriptor {
  copyFromDescriptor: number;
}

export const isCopyFrom = (content: unknown): content is CopyFrom => typeof content === "object" && content !== null && "copyFrom" in content;

export const isCopyFromDescriptor = (content: unknown): content is CopyFromDescriptor =>
  typeof content === "object" && content !== null && "copyFromDescriptor" in content;

/** Writes all of `source`, from its start, to `target` at its current position. */
export async function copyHandle(source: FileHandle, target: FileHandle): Promise<void> {
  const chunk = Buffer.alloc(COPY_CHUNK_BYTES);
  const cursor = { position: 0 };
  while (true) {
    const { bytesRead } = await source.read(chunk, 0, chunk.length, cursor.position);
    if (bytesRead === 0) return;
    await target.writeFile(chunk.subarray(0, bytesRead));
    cursor.position += bytesRead;
  }
}

/** Sync twin of `copyHandle`, for file descriptors. */
export function copyDescriptorSync(source: number, target: number): void {
  const chunk = Buffer.alloc(COPY_CHUNK_BYTES);
  const cursor = { position: 0 };
  while (true) {
    const bytesRead = readSync(source, chunk, 0, chunk.length, cursor.position);
    if (bytesRead === 0) return;
    writeFileSync(target, chunk.subarray(0, bytesRead));
    cursor.position += bytesRead;
  }
}
