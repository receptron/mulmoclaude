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
  /** Its skill copies, and its entry in the active skills folder, collection or not. */
  skills: string[];
  /** Records and database files: the collection's own delete removes them, nothing else may. */
  records: string[];
  /** A data-source file: user-owned, removed by nothing. */
  userOwned: string[];
}

const SQLITE_SIDECARS = ["", "-wal", "-journal", "-shm"];

function placesOf(found: LoadedCollection[], slug: string, activeEntry: string): CollectionPlaces {
  const database = (file: string | undefined): string[] => (file === undefined ? [] : SQLITE_SIDECARS.map((suffix) => `${file}${suffix}`));
  return {
    slug,
    skills: [...found.map((collection) => collection.skillDir), activeEntry],
    records: found.flatMap((collection) => [collection.dataDir, ...database(collection.storageFile)]),
    userOwned: found.flatMap((collection) => (collection.dataSourceFile === undefined ? [] : [collection.dataSourceFile])),
  };
}

/** The entries of a skills folder; set-aside copies are not skills. */
async function skillNames(dir: string | null): Promise<string[]> {
  return dir === null ? [] : (await listFolderOrEmpty(dir)).filter((name) => !name.startsWith("."));
}

async function placesNamed(slug: string, active: Map<string, LoadedCollection>, workspaceRoot: string): Promise<CollectionPlaces> {
  const found = active.get(slug);
  const staged = found === undefined || found.source === "project" ? await loadStagedCollection(slug, workspaceRoot) : null;
  const collections = [found, staged].filter((collection): collection is LoadedCollection => collection !== undefined && collection !== null);
  return placesOf(collections, slug, path.join(projectSkillsDir(workspaceRoot), slug));
}

/** Every skill's places, one entry per name on disk: each collection's, as its active schema and its installed schema declare
 *  them (an installation with no active copy included), and every other entry of the active skills folder, which is someone's
 *  skill too. */
export async function livePlaces(workspaceRoot: string): Promise<CollectionPlaces[]> {
  const active = new Map((await discoverCollections({ workspaceRoot })).map((collection) => [collection.slug, collection]));
  const fromDisk = [...(await skillNames(skillsStagingDir(workspaceRoot))), ...(await skillNames(projectSkillsDir(workspaceRoot)))];
  const names = [...new Set([...active.keys(), ...fromDisk])];
  return Promise.all(names.map((slug) => placesNamed(slug, active, workspaceRoot)));
}

const fileId = (target: string): string | null => {
  const found = statSync(target, { throwIfNoEntry: false });
  return found === undefined ? null : `${found.dev}:${found.ino}`;
};

/** The skill an operation acts on, known by its folders on disk as well as by name: on a volume that ignores case another
 *  spelling of its name is the same folder, and the same skill. */
export interface OwnSkill {
  slug: string;
  folders: Set<string>;
}

export function ownSkill(workspaceRoot: string, slug: string): OwnSkill {
  const staging = skillsStagingDir(workspaceRoot);
  const copies = [path.join(projectSkillsDir(workspaceRoot), slug), ...(staging === null ? [] : [path.join(staging, slug)])];
  return { slug, folders: new Set(copies.map(fileId).filter((found): found is string => found !== null)) };
}

/** An operation that acts on no skill of its own. */
export const NO_OWN_SKILL: OwnSkill = { slug: "", folders: new Set() };

export const isOwnSkill = (places: CollectionPlaces, own: OwnSkill): boolean =>
  places.slug === own.slug ||
  places.skills.some((skill) => {
    const found = fileId(skill);
    return found !== null && own.folders.has(found);
  });

/** Every place except the skill copies of `own`, which its own import or delete replaces. */
export const placesToKeep = (all: CollectionPlaces[], own: OwnSkill): string[] =>
  all.flatMap((places) => [...(isOwnSkill(places, own) ? [] : places.skills), ...places.records, ...places.userOwned]);

/** True when moving or removing one of `trees` could take one of `kept`: it holds one, or it holds a link, which could lead
 *  anywhere. A link is refused rather than followed, so some safe layouts are refused too. */
export const holdsAny = (trees: string[], kept: string[]): boolean => trees.some((tree) => holdsLink(tree) || kept.some((place) => liesWithin(tree, place)));
