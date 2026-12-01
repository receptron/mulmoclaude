# feat: core runtime-plugins installs from a local package file (#3705)

Part of receptron/mulmoterminal#3714 (build a plugin inside MulmoTerminal by answering questions):
the agent building a plugin has to install what it just packed, with nobody editing `plugins.json`.

## Change

- `installSource.ts`: a third source kind, `file:<absolute path>.tgz`, parsed to `{ kind: "file", path }`.
  - The path is normalized.
  - Refused: a relative path (core has no working directory; the host resolves it), a path not ending
    in `.tgz`, an empty path, a NUL byte.
  - A bare path without the prefix is still read as an npm name and refused, so nothing is guessed.
  - `sourceLabel` gives `file:<path>`.
- `fetchPackage.ts`: `fetchFile` reads the file, never the network.
  - Refused: what is not a regular file, and a file larger than the package byte limit npm and GitHub
    downloads use.
  - The size is checked before reading, so a huge file is not loaded into memory, and again after,
    since the file can change in between.
- `install.ts`: the identity check is unchanged. As for GitHub, the package's own `package.json`
  decides the name and version, and the same inspection runs. The bytes are copied into `plugins/`
  under the content-hashed name, so the entry does not depend on the original file.
- A folder is not a source: packing it runs its lifecycle scripts, and installing never runs plugin
  code. Whoever has the folder packs it first.
- `docs/plugin-runtime.md` ("Installing from code") describes the new source.

## Tests

- `test_install_source.ts`:
  - accepts an absolute `.tgz`, trimmed and normalized;
  - refuses relative paths, other suffixes, `.TGZ`, an empty path, a NUL byte, and a bare path
    without the prefix;
  - the label.
- `test_install.ts`:
  - a whole install from a file, with a fetch that fails if called, and the entry surviving deletion
    of the original;
  - replacing an installed version;
  - declining writes nothing;
  - a missing file, a directory, a non-gzip file and an oversized file are refused.
- Break-verified: accepting relative paths, accepting any suffix, accepting a directory, dropping the
  prefix from the label and skipping normalization each turn a test red. Dropping only the size check
  before the read does not: the check after the read refuses the same file with the same message.
  The earlier check exists to avoid reading a huge file into memory, which no test observes.
