# fix: refuse a blocked reference directory in any letter case (#3886)

On macOS `~/.SSH` and `~/.ssh` are one directory, but `isSensitiveMountPath` compared them exactly and `resolveReferenceDir` resolved with `realpathSync`, which keeps the case it was given. `~/.SSH` was therefore mounted, offered to the agent without Docker, and served by the file API.

## Change

- `isSensitiveMountPath` ignores letter case on macOS, as it already did on Windows. This covers every caller: the check at save time, the resolved check, plugin trees.
- `resolveReferenceDir` also checks the name on disk. Case folding by the filesystem goes further than `toLowerCase`: `.ſſh` opens `.ssh`.
- The path handed to docker and the file API is unchanged. The on-disk name is only checked, because a native realpath can rewrite a mapped drive on Windows.

## Consequence

On a case-sensitive macOS volume, a separate directory whose name differs from a blocked one only in letter case is refused too.

## Tests

- The comparison per platform, with Linux staying exact.
- Real directories in another spelling, skipped where the disk tells the names apart.
