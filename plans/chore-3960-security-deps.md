# Security updates Dependabot cannot make (#3960)

- Remove the root `tar` resolution: nothing in the lockfile depends on `tar`.
- Add resolutions scoped to the package that holds the vulnerable copy: `miniflare/ws`, `readdir-glob/minimatch`, `@intlify/eslint-plugin-vue-i18n/glob`, `@intlify/eslint-plugin-vue-i18n/parse5`. Scoped, because other packages need other majors (`botframework-streaming` is on `ws` 7).
- Each entry can go once that package's own range reaches the fixed version.

Left as is: `domutils` 3 and `zod` 3 under `botbuilder`. The fixed `domutils` needs `domhandler` 6 and `htmlparser2` 9 gives it 5; `zod` 3 has no fixed release.

Root resolutions do not reach npm users. For them `archiver` has to move to `readdir-glob` 4, and `botbuilder` has to update.
