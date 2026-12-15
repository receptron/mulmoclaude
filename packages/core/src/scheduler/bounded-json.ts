// `JSON.stringify(value)?.slice(0, maxLength)` that stops building at maxLength,
// so a YAML alias tree (`&a [*b, *b, …]`, each level doubling) costs the budget
// rather than its fully expanded size. Pure.

import { isRecord } from "@mulmoclaude/common";

const isOmitted = (value: unknown): boolean => value === undefined || typeof value === "function" || typeof value === "symbol";

interface Sink {
  parts: string[];
  length: number;
  readonly maxLength: number;
  readonly ancestors: Set<object>;
}

/** The first `maxLength` characters of `JSON.stringify(value)` for plain data
 *  (strings, numbers, booleans, null, arrays, plain objects), or undefined
 *  where JSON.stringify gives undefined. Throws, as JSON.stringify does, on a
 *  cycle met before the budget runs out. Anything that is not plain data is
 *  handed to JSON.stringify whole. */
export function boundedJson(value: unknown, maxLength: number): string | undefined {
  if (isOmitted(value)) return undefined;
  const sink: Sink = { parts: [], length: 0, maxLength, ancestors: new Set() };
  writeValue(sink, value);
  return sink.parts.join("").slice(0, maxLength);
}

const isFull = (sink: Sink): boolean => sink.length >= sink.maxLength;

function emit(sink: Sink, text: string): void {
  sink.parts.push(text);
  sink.length += text.length;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function writeValue(sink: Sink, value: unknown): void {
  if (isFull(sink)) return;
  if (typeof value === "string") writeString(sink, value);
  else if (Array.isArray(value)) writeArray(sink, value);
  else if (isPlainObject(value)) writeObject(sink, value);
  else emit(sink, JSON.stringify(value) ?? "null");
}

// Escaping only lengthens, so a prefix as long as the room left already fills it.
function writeString(sink: Sink, text: string): void {
  emit(sink, JSON.stringify(text.slice(0, sink.maxLength - sink.length)));
}

function withAncestor(sink: Sink, container: object, write: () => void): void {
  if (sink.ancestors.has(container)) throw new TypeError("Converting circular structure to JSON");
  sink.ancestors.add(container);
  write();
  sink.ancestors.delete(container);
}

// Array.from turns holes into undefined, which the leaf path writes as null; `some` alone skips them.
function writeArray(sink: Sink, items: readonly unknown[]): void {
  withAncestor(sink, items, () => {
    emit(sink, "[");
    Array.from(items).some((item, index) => {
      if (index > 0) emit(sink, ",");
      writeValue(sink, item);
      return isFull(sink);
    });
    emit(sink, "]");
  });
}

function writeObject(sink: Sink, record: Record<string, unknown>): void {
  withAncestor(sink, record, () => {
    emit(sink, "{");
    Object.keys(record)
      .filter((key) => !isOmitted(record[key]))
      .some((key, index) => {
        if (index > 0) emit(sink, ",");
        writeString(sink, key);
        emit(sink, ":");
        writeValue(sink, record[key]);
        return isFull(sink);
      });
    emit(sink, "}");
  });
}
