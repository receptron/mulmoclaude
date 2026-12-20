/** True when folding the path's `.` and `..` lexically could name another entry than the filesystem reaches: a `..` after a
 *  name (the name may be a link, or a file), a last part of `.` or `..`, or a trailing separator. `separators` matches the
 *  platform's separators. */
export function foldsDifferently(spelled: string, separators: RegExp): boolean {
  const parts = spelled.split(separators);
  const last = parts.at(-1);
  if (last === "" || last === "." || last === "..") return parts.length > 1 || last !== "";
  return parts.some((part, index) => part === ".." && parts.slice(0, index).some((before) => before !== "" && before !== "." && before !== ".."));
}
