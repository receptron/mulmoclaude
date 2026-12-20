// Where the collections of a workspace keep what an import, export or delete must not take with a folder it replaces.
import { discoverCollections, loadStagedCollection } from "./discovery";
import type { LoadedCollection } from "./discoveredCollection";
import { liesWithin } from "../../files/workspaceBoundary.js";
import { listFolderOrEmpty } from "../../files/missing.js";
import { skillsStagingDir } from "./host";

export interface CollectionPlaces {
  slug: string;
  skills: string[];
  /** Records and database files: the collection's own delete removes them, nothing else may. */
  records: string[];
  /** A data-source file: user-owned, removed by nothing. */
  userOwned: string[];
}

const SQLITE_SIDECARS = ["", "-wal", "-journal", "-shm"];

function placesOf(found: LoadedCollection[], slug: string): CollectionPlaces {
  const database = (file: string | undefined): string[] => (file === undefined ? [] : SQLITE_SIDECARS.map((suffix) => `${file}${suffix}`));
  return {
    slug,
    skills: found.map((collection) => collection.skillDir),
    records: found.flatMap((collection) => [collection.dataDir, ...database(collection.storageFile)]),
    userOwned: found.flatMap((collection) => (collection.dataSourceFile === undefined ? [] : [collection.dataSourceFile])),
  };
}

/** The slugs of the installed-skills folder, with or without an active copy; set-aside copies are not installations. */
async function installedSlugs(workspaceRoot: string): Promise<string[]> {
  const staging = skillsStagingDir(workspaceRoot);
  return staging === null ? [] : (await listFolderOrEmpty(staging)).filter((name) => !name.startsWith("."));
}

/** Every collection's places, as its active schema and its installed schema declare them, an installation with no active copy
 *  included. */
export async function livePlaces(workspaceRoot: string): Promise<CollectionPlaces[]> {
  const active = new Map((await discoverCollections({ workspaceRoot })).map((collection) => [collection.slug, collection]));
  const slugs = [...new Set([...active.keys(), ...(await installedSlugs(workspaceRoot))])];
  return Promise.all(
    slugs.map(async (slug) => {
      const found = active.get(slug);
      const staged = found === undefined || found.source === "project" ? await loadStagedCollection(slug, workspaceRoot) : null;
      return placesOf(
        [found, staged].filter((collection): collection is LoadedCollection => collection !== undefined && collection !== null),
        slug,
      );
    }),
  );
}

/** Every place except the skill copies of `slug`, which its own import or delete replaces. */
export const placesToKeep = (all: CollectionPlaces[], slug: string): string[] =>
  all.flatMap((places) => [...(places.slug === slug ? [] : places.skills), ...places.records, ...places.userOwned]);

/** True when one of `trees` really holds one of `kept`. */
export const holdsAny = (trees: string[], kept: string[]): boolean => trees.some((tree) => kept.some((place) => liesWithin(tree, place)));
