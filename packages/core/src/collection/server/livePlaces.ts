// Where the collections of a workspace keep what an import, export or delete must not take with a folder it replaces.
import { lstatSync, readdirSync, statSync, type Dirent } from "node:fs";
import path from "node:path";
import { mapWithConcurrency } from "@mulmoclaude/common";
import { discoverCollections, loadStagedCollection } from "./discovery";
import type { LoadedCollection } from "./discoveredCollection";
import { holdsLink, liesWithin } from "../../files/workspaceBoundary.js";
import { listFolderOrEmpty } from "../../files/missing.js";
import { realpathSyncOrNull } from "../../files/containment.js";
import { isOutOfDescriptors } from "../../files/outOfDescriptors.js";
import { projectSkillsDir, skillsStagingDir } from "./host";

export interface CollectionPlaces {
  slug: string;
  /** Its skill copies, and its entry in the active skills folder, collection or not. */
  skills: string[];
  /** Records and database files: the collection's own delete removes them, nothing else may. */
  records: string[];
  /** A data-source file: user-owned, removed by nothing. */
  userOwned: string[];
}

const SQLITE_SIDECARS = ["", "-wal", "-journal", "-shm"];

function placesOf(found: LoadedCollection[], slug: string, activeEntry: string[]): CollectionPlaces {
  const database = (file: string | undefined): string[] => (file === undefined ? [] : SQLITE_SIDECARS.map((suffix) => `${file}${suffix}`));
  return {
    slug,
    skills: [...found.map((collection) => collection.skillDir), ...activeEntry],
    records: found.flatMap((collection) => [collection.dataDir, ...database(collection.storageFile)]),
    userOwned: found.flatMap((collection) => (collection.dataSourceFile === undefined ? [] : [collection.dataSourceFile])),
  };
}

/** True when `dir` leads to a folder. Not so when it, or a folder on its way, is a link that cannot be followed, for whatever
 *  reason, or a file: nothing under it can then be reached, by anything. */
const isReachableFolder = (dir: string): boolean => {
  const real = realpathSyncOrNull(dir);
  return real !== null && statSync(real, { throwIfNoEntry: false })?.isDirectory() === true;
};

/** The entries of a skills folder; a name starting with a dot is not a skill. One that cannot be reached holds none. Any other failure to
 *  list it still fails, a denied listing of a folder that can be reached included. */
async function skillNames(dir: string | null): Promise<string[]> {
  if (dir === null) return [];
  const names = await listFolderOrEmpty(dir).catch((err: unknown) => {
    if (isOutOfDescriptors(err) || isReachableFolder(dir)) throw err;
    return [];
  });
  return names.filter((name) => !name.startsWith("."));
}

// Installed schemas read at once by one inventory; reading every one at once ran out of file descriptors.
const INVENTORY_READ_CONCURRENCY = 16;

type Listing = () => Map<string, Dirent>;

/** The typed listing of `dir`, read the first time it is asked for and kept for the rest of one inventory. */
const listingOnce = (dir: string): Listing => {
  const kept = new Map<string, Map<string, Dirent>>();
  return () => {
    const read = kept.get(dir) ?? new Map(readdirSync(dir, { withFileTypes: true }).map((dirent) => [dirent.name, dirent]));
    kept.set(dir, read);
    return read;
  };
};

/** True when `listing` says `name` is a folder or a file, never a link or a kind it cannot tell. */
const listedAsFolderOrFile = (listing: Listing, name: string): boolean => {
  const listed = listing().get(name);
  return listed !== undefined && (listed.isDirectory() || listed.isFile());
};

/** The entry to keep for a name the active skills folder listed. One that cannot be looked at, in a folder that can be listed but not
 *  entered, is kept as that whole folder when its listing says it is a folder or a file; one that may be a link could lead anywhere,
 *  so nothing that replaces a folder goes on. */
const activeEntryToKeep = (activeDir: string, slug: string, listing: Listing): string => {
  const entry = path.join(activeDir, slug);
  try {
    lstatSync(entry);
    return entry;
  } catch (err) {
    if (isOutOfDescriptors(err)) throw err;
    if (listedAsFolderOrFile(listing, slug)) return activeDir;
    throw new Error(`${entry} cannot be looked at and may be a link to anywhere`);
  }
};

interface ActiveFolder {
  names: Set<string>;
  listing: Listing;
}

async function placesNamed(slug: string, active: Map<string, LoadedCollection>, workspaceRoot: string, activeFolder: ActiveFolder): Promise<CollectionPlaces> {
  const found = active.get(slug);
  const staged = found === undefined || found.source === "project" ? await loadStagedCollection(slug, workspaceRoot) : null;
  const collections = [found, staged].filter((collection): collection is LoadedCollection => collection !== undefined && collection !== null);
  const activeEntry = activeFolder.names.has(slug) ? [activeEntryToKeep(projectSkillsDir(workspaceRoot), slug, activeFolder.listing)] : [];
  return placesOf(collections, slug, activeEntry);
}

/** Every skill's places, one entry per name on disk: each collection's, as its active schema and its installed schema declare
 *  them (an installation with no active copy included), and every other entry of the active skills folder, which is someone's
 *  skill too. */
export async function livePlaces(workspaceRoot: string): Promise<CollectionPlaces[]> {
  const active = new Map((await discoverCollections({ workspaceRoot })).map((collection) => [collection.slug, collection]));
  const activeNames = new Set(await skillNames(projectSkillsDir(workspaceRoot)));
  const fromDisk = [...(await skillNames(skillsStagingDir(workspaceRoot))), ...activeNames];
  const names = [...new Set([...active.keys(), ...fromDisk])];
  // An entry in the active skills folder is named only where its listing showed one.
  const activeFolder = { names: activeNames, listing: listingOnce(projectSkillsDir(workspaceRoot)) };
  return mapWithConcurrency(names, INVENTORY_READ_CONCURRENCY, (slug) => placesNamed(slug, active, workspaceRoot, activeFolder));
}

/** The identity of a folder entry, never of what a link leads to; null for anything that is not a folder, a link included. */
export const folderEntryId = (target: string): string | null => {
  const found = lstatSync(target, { bigint: true, throwIfNoEntry: false });
  return found === undefined || !found.isDirectory() ? null : `${found.dev}:${found.ino}`;
};

/** The skill an operation acts on: its name, and the entries for that name in the two skills folders. */
export interface OwnSkill {
  slug: string;
  skillDirs: string[];
  entries: Set<string>;
}

const skillEntries = (skillDirs: string[], slug: string): string[] => skillDirs.map((dir) => path.join(dir, slug));

export function ownSkill(workspaceRoot: string, slug: string): OwnSkill {
  const staging = skillsStagingDir(workspaceRoot);
  const skillDirs = [projectSkillsDir(workspaceRoot), ...(staging === null ? [] : [staging])];
  const entries = skillEntries(skillDirs, slug).map(folderEntryId);
  return { slug, skillDirs, entries: new Set(entries.filter((found): found is string => found !== null)) };
}

/** An operation that acts on no skill of its own. */
export const NO_OWN_SKILL: OwnSkill = { slug: "", skillDirs: [], entries: new Set() };

/** A skill is the operation's own under its name, or under another spelling of it whose folder entry IS its folder entry, as on
 *  a volume that ignores case. Another name, or an entry that is a link, is never the same skill: that refuses some safe
 *  layouts, and keeps every other skill's folders protected. */
export const isOwnSkill = (places: CollectionPlaces, own: OwnSkill): boolean =>
  places.slug === own.slug ||
  (places.slug.toLowerCase() === own.slug.toLowerCase() &&
    skillEntries(own.skillDirs, places.slug).some((entry) => {
      const found = folderEntryId(entry);
      return found !== null && own.entries.has(found);
    }));

/** Every place except the skill copies of `own`, which its own import or delete replaces. */
export const placesToKeep = (all: CollectionPlaces[], own: OwnSkill): string[] =>
  all.flatMap((places) => [...(isOwnSkill(places, own) ? [] : places.skills), ...places.records, ...places.userOwned]);

/** True when moving or removing one of `trees` could take one of `kept`: it holds one, or it holds a link, which could lead
 *  anywhere. A link is refused rather than followed, so some safe layouts are refused too. */
export const holdsAny = (trees: string[], kept: string[]): boolean => trees.some((tree) => holdsLink(tree) || kept.some((place) => liesWithin(tree, place)));
