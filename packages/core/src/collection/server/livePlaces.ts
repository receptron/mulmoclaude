// Where the collections of a workspace keep what an import, export or delete must not take with a folder it replaces.
import { statSync } from "node:fs";
import path from "node:path";
import { discoverCollections, loadStagedCollection } from "./discovery";
import type { LoadedCollection } from "./discoveredCollection";
import { holdsLink, liesWithin } from "../../files/workspaceBoundary.js";
import { listFolderOrEmpty } from "../../files/missing.js";
import { projectSkillsDir, skillsStagingDir } from "./host";

export interface CollectionPlaces {
  slug: string;
  /** Every spelling that names this skill: on a volume that ignores case, two of them can be one folder. */
  names: string[];
  /** Its skill copies; for a skill that is not a collection, its entry in the active skills folder. */
  skills: string[];
  /** Records and database files: the collection's own delete removes them, nothing else may. */
  records: string[];
  /** A data-source file: user-owned, removed by nothing. */
  userOwned: string[];
}

const SQLITE_SIDECARS = ["", "-wal", "-journal", "-shm"];

/** The spellings of one skill; the first is the one it is listed under. */
type Spellings = [string, ...string[]];

function placesOf(found: LoadedCollection[], names: Spellings, activeEntries: string[]): CollectionPlaces {
  const database = (file: string | undefined): string[] => (file === undefined ? [] : SQLITE_SIDECARS.map((suffix) => `${file}${suffix}`));
  return {
    slug: names[0],
    names,
    skills: [...found.map((collection) => collection.skillDir), ...activeEntries],
    records: found.flatMap((collection) => [collection.dataDir, ...database(collection.storageFile)]),
    userOwned: found.flatMap((collection) => (collection.dataSourceFile === undefined ? [] : [collection.dataSourceFile])),
  };
}

/** The entries of a skills folder; set-aside copies are not skills. */
async function skillNames(dir: string | null): Promise<string[]> {
  return dir === null ? [] : (await listFolderOrEmpty(dir)).filter((name) => !name.startsWith("."));
}

const fileId = (target: string): string | null => {
  const found = statSync(target, { throwIfNoEntry: false });
  return found === undefined ? null : `${found.dev}:${found.ino}`;
};

/** Spellings that differ only in case and lead to one folder in either skills folder are one skill. */
function groupSpellings(names: string[], dirs: string[]): Spellings[] {
  const sameFolder = (one: string, other: string): boolean =>
    one.toLowerCase() === other.toLowerCase() &&
    dirs.some((dir) => {
      const folderId = fileId(path.join(dir, one));
      return folderId !== null && folderId === fileId(path.join(dir, other));
    });
  return names.reduce<Spellings[]>((groups, name) => {
    const group = groups.find((spellings) => sameFolder(spellings[0], name));
    if (group === undefined) return [...groups, [name]];
    group.push(name);
    return groups;
  }, []);
}

async function placesNamed(names: Spellings, active: Map<string, LoadedCollection>, workspaceRoot: string, activeDir: string): Promise<CollectionPlaces> {
  const found = names.map((name) => active.get(name)).find((collection) => collection !== undefined);
  const staged = found === undefined || found.source === "project" ? await loadStagedCollection(found?.slug ?? names[0], workspaceRoot) : null;
  const collections = [found, staged].filter((collection): collection is LoadedCollection => collection !== undefined && collection !== null);
  return placesOf(
    collections,
    names,
    names.map((name) => path.join(activeDir, name)),
  );
}

/** Every skill's places: each collection's, as its active schema and its installed schema declare them (an installation with no
 *  active copy included), and every other entry of the active skills folder, which is someone's skill too. */
export async function livePlaces(workspaceRoot: string): Promise<CollectionPlaces[]> {
  const activeDir = projectSkillsDir(workspaceRoot);
  const staging = skillsStagingDir(workspaceRoot);
  const active = new Map((await discoverCollections({ workspaceRoot })).map((collection) => [collection.slug, collection]));
  const names = [...new Set([...active.keys(), ...(await skillNames(staging)), ...(await skillNames(activeDir))])];
  const groups = groupSpellings(names, staging === null ? [activeDir] : [activeDir, staging]);
  return Promise.all(groups.map((spellings) => placesNamed(spellings, active, workspaceRoot, activeDir)));
}

/** The places of the skill called `slug`, in any spelling that leads to its folder. */
export const placesOfSkill = (all: CollectionPlaces[], slug: string): CollectionPlaces | undefined => all.find((places) => places.names.includes(slug));

/** Every place except the skill copies of `slug`, which its own import or delete replaces. */
export const placesToKeep = (all: CollectionPlaces[], slug: string): string[] =>
  all.flatMap((places) => [...(places.names.includes(slug) ? [] : places.skills), ...places.records, ...places.userOwned]);

/** True when moving or removing one of `trees` could take one of `kept`: it holds one, or it holds a link, which could lead
 *  anywhere. A link is refused rather than followed, so some safe layouts are refused too. */
export const holdsAny = (trees: string[], kept: string[]): boolean => trees.some((tree) => holdsLink(tree) || kept.some((place) => liesWithin(tree, place)));
