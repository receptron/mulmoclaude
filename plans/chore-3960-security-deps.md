# Security updates Dependabot cannot make (#3960)

- Remove the root `tar` resolution: nothing in the lockfile depends on `tar`.
- Add resolutions scoped to the package that holds the vulnerable copy: `miniflare/ws`, `readdir-glob/minimatch`, `@intlify/eslint-plugin-vue-i18n/glob`, `@intlify/eslint-plugin-vue-i18n/parse5`. Scoped, because other packages need other majors (at the time, `botframework-streaming` was on `ws` 7).
- An entry can go only when the lockfile resolved without it holds no affected version. A wider range upstream is not enough: `readdir-glob` 4 allows both fixed and affected `minimatch` 11 releases.

`domutils` 3 and `zod` 3 came from `botbuilder`, which is archived; they go with it, see `feat-3960-teams-agents-sdk.md`.

Root resolutions do not reach npm users. For them `mulmocast` has to stop using `archiver`.
