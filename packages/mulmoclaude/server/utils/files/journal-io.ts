import path from "node:path";
import fsp from "node:fs/promises";
import { leadsOutsideWorkspace, workspaceEntryPath, workspaceFolderPath } from "@mulmoclaude/core/files";
import { workspacePath } from "../../workspace/paths.js";
import { writeFileAtomic } from "./atomic.js";
import { writeJsonAtomic } from "./json.js";
import { isEnoent } from "./safe.js";
import { log } from "../../system/logger/index.js";
import { summariesRoot, dailyPathFor, topicPathFor, TOPICS_DIR, INDEX_FILE, STATE_FILE, DAILY_DIR, ARCHIVE_DIR } from "../../workspace/journal/paths.js";

const root = (rootOverride?: string) => rootOverride ?? workspacePath;

// Returns whatever the state file holds; `parseState` in
// `workspace/journal/state.ts` is what turns it into a `JournalState`.
export async function readJournalState(fallback: unknown, rootOverride?: string): Promise<unknown> {
  const filePath = path.join(summariesRoot(root(rootOverride)), STATE_FILE);
  try {
    return JSON.parse(await fsp.readFile(filePath, "utf-8"));
  } catch (err) {
    if (isEnoent(err)) return fallback;
    log.error("journal-io", "readJournalState failed", { error: String(err) });
    return fallback;
  }
}

export async function writeJournalState(state: unknown, rootOverride?: string): Promise<void> {
  const filePath = path.join(summariesRoot(root(rootOverride)), STATE_FILE);
  await writeJsonAtomic(filePath, state);
}

export async function writeJournalIndex(markdown: string, rootOverride?: string): Promise<void> {
  const filePath = path.join(summariesRoot(root(rootOverride)), INDEX_FILE);
  await writeFileAtomic(filePath, markdown);
}

export async function readDailySummary(date: string, rootOverride?: string): Promise<string | null> {
  try {
    return await fsp.readFile(dailyPathFor(root(rootOverride), date), "utf-8");
  } catch (err) {
    if (isEnoent(err)) return null;
    log.error("journal-io", `readDailySummary(${date}) failed`, {
      error: String(err),
    });
    return null;
  }
}

export async function writeDailySummary(date: string, content: string, rootOverride?: string): Promise<void> {
  await writeFileAtomic(dailyPathFor(root(rootOverride), date), content);
}

export async function readTopicFile(slug: string, rootOverride?: string): Promise<string | null> {
  try {
    return await fsp.readFile(topicPathFor(root(rootOverride), slug), "utf-8");
  } catch (err) {
    if (isEnoent(err)) return null;
    // EACCES/EPERM must propagate — swallowing them would let appendOrCreateTopic clobber an unreadable file.
    throw err;
  }
}

export async function writeTopicFile(slug: string, content: string, rootOverride?: string): Promise<void> {
  await writeFileAtomic(topicPathFor(root(rootOverride), slug), content);
}

export async function appendOrCreateTopic(slug: string, content: string, rootOverride?: string): Promise<"created" | "updated"> {
  const existing = await readTopicFile(slug, rootOverride);
  if (existing === null) {
    await writeTopicFile(slug, content, rootOverride);
    return "created";
  }
  await writeTopicFile(slug, `${existing.trimEnd()}\n\n${content}\n`, rootOverride);
  return "updated";
}

export async function listTopicSlugs(rootOverride?: string): Promise<string[]> {
  const dir = path.join(summariesRoot(root(rootOverride)), TOPICS_DIR);
  try {
    const files = await fsp.readdir(dir);
    return files.filter((file) => file.endsWith(".md")).map((file) => file.replace(/\.md$/, ""));
  } catch (err) {
    if (isEnoent(err)) return [];
    log.error("journal-io", "listTopicSlugs failed", { error: String(err) });
    return [];
  }
}

export async function readAllTopicFiles(rootOverride?: string): Promise<Map<string, string>> {
  const dir = path.join(summariesRoot(root(rootOverride)), TOPICS_DIR);
  const out = new Map<string, string>();
  let files: string[];
  try {
    files = await fsp.readdir(dir);
  } catch {
    return out;
  }
  for (const file of files) {
    if (!file.endsWith(".md")) continue;
    try {
      const content = await fsp.readFile(path.join(dir, file), "utf-8");
      out.set(file.replace(/\.md$/, ""), content);
    } catch {
      // skip unreadable files
    }
  }
  return out;
}

const archivedTopicPath = (slug: string, rootOverride?: string): string => path.join(summariesRoot(root(rootOverride)), ARCHIVE_DIR, TOPICS_DIR, `${slug}.md`);

// Every topic sits in one folder, so one stands for all of them.
const ANY_TOPIC = "topic";

const allInside = (places: readonly string[]): boolean => !leadsOutsideWorkspace(() => places.forEach(workspaceEntryPath));

// The pass records what it did and rebuilds the index after each phase: work it cannot record is done again on the next run.
const checkpoints = (rootOverride?: string): string[] => [STATE_FILE, INDEX_FILE].map((name) => path.join(summariesRoot(root(rootOverride)), name));

// Asked before a day is summarised: one half written would be marked done and never tried again.
export function canWriteDay(date: string, rootOverride?: string): boolean {
  return allInside([dailyPathFor(root(rootOverride), date), topicPathFor(root(rootOverride), ANY_TOPIC), ...checkpoints(rootOverride)]);
}

// Asked before topics are merged: a merge whose sources cannot be archived keeps the same text twice.
export function canMergeTopics(rootOverride?: string): boolean {
  return allInside([topicPathFor(root(rootOverride), ANY_TOPIC), archivedTopicPath(ANY_TOPIC, rootOverride), ...checkpoints(rootOverride)]);
}

// Returns false if the source doesn't exist or the move fails.
export async function archiveTopic(slug: string, rootOverride?: string): Promise<boolean> {
  const src = topicPathFor(root(rootOverride), slug);
  const dst = archivedTopicPath(slug, rootOverride);
  try {
    await fsp.mkdir(workspaceFolderPath(path.dirname(dst)), { recursive: true });
    await fsp.rename(workspaceEntryPath(src), workspaceEntryPath(dst));
    return true;
  } catch (err) {
    log.warn("journal-io", `archiveTopic(${slug}) failed`, {
      error: String(err),
    });
    return false;
  }
}

export interface DailyFileEntry {
  year: string;
  month: string;
  day: string;
}

const YEAR_RE = /^\d{4}$/;
const MONTH_RE = /^\d{2}$/;
const isYearDir = (name: string) => YEAR_RE.test(name);
const isMonthDir = (name: string) => MONTH_RE.test(name);

export async function listDailyFiles(rootOverride?: string): Promise<DailyFileEntry[]> {
  const dailyRoot = path.join(summariesRoot(root(rootOverride)), DAILY_DIR);
  const years = await safeReaddir(dailyRoot);
  const out: DailyFileEntry[] = [];
  for (const year of years.filter(isYearDir)) {
    const entries = await listDaysForYear(dailyRoot, year);
    out.push(...entries);
  }
  return out;
}

async function listDaysForYear(dailyRoot: string, year: string): Promise<DailyFileEntry[]> {
  const months = await safeReaddir(path.join(dailyRoot, year));
  const out: DailyFileEntry[] = [];
  for (const month of months.filter(isMonthDir)) {
    const dayFiles = await safeReaddir(path.join(dailyRoot, year, month));
    for (const dayFile of dayFiles) {
      if (dayFile.endsWith(".md")) {
        out.push({ year, month, day: dayFile.replace(/\.md$/, "") });
      }
    }
  }
  return out;
}

async function safeReaddir(dir: string): Promise<string[]> {
  try {
    return await fsp.readdir(dir);
  } catch {
    return [];
  }
}

export async function countArchivedTopics(rootOverride?: string): Promise<number> {
  const dir = path.join(summariesRoot(root(rootOverride)), ARCHIVE_DIR, TOPICS_DIR);
  try {
    const files = await fsp.readdir(dir);
    return files.filter((file) => file.endsWith(".md")).length;
  } catch {
    return 0;
  }
}
