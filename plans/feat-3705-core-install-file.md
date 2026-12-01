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
  - The file is opened once, non-blocking, and its kind and size come from that handle. Checking the
    path and then reading it again would read whatever replaced it in between (review round 1).
  - Refused: what is not a regular file (a FIFO is refused at once instead of waiting for a writer),
    and a file larger than the package byte limit npm and GitHub downloads use.
  - The read is bounded (`readAtMost`): it stops one chunk past the limit, however much the file holds.
  - The read has the download deadline (`withDeadline`). A read stuck in the kernel (a stalled network
    filesystem) cannot be cancelled from Node — closing its handle waits for it — so the install stops
    waiting, aborts a signal so no further read starts, and the handle closes once the stalled read
    returns: at most one read and one descriptor per stalled call (review round 2, accepted).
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
- `test_install.ts` ("reading a local package file"):
  - `readAtMost` reads a file that fits, and stops one chunk past the limit against an endless reader
    (a file grown after its size was checked);
  - `withDeadline` rejects a read that never ends and leaves a prompt one alone;
  - a FIFO named `.tgz` is refused at once.
- Break-verified, each turning a test red:
  - accepting relative paths, accepting any suffix, accepting a directory;
  - dropping the prefix from the label, skipping normalization;
  - checking the limit late, opening blocking, not checking the handle's kind, a deadline that never
    fires.
  - Not covered: that `fetchFile` passes the download deadline to `withDeadline`. A test of it would
    wait for the deadline.
