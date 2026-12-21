import { isErrorWithCode } from "@mulmoclaude/common";

/** Out of file descriptors: an answer about the process, never about the disk, so it must not be read as "not there". */
export const isOutOfDescriptors = (err: unknown): boolean => isErrorWithCode(err) && (err.code === "EMFILE" || err.code === "ENFILE");
