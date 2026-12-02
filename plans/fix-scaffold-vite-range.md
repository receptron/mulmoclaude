# fix: sync the plugin scaffold's vite range with bookmarks-plugin (#3742)

`test_toolchain_sync` requires `create-mulmoclaude-plugin`'s template devDependency ranges to equal
`bookmarks-plugin`'s. The dependency update #3737 raised bookmarks-plugin's `vite` to `^8.4.1`; set the
template's `vite` to the same range.

Verify: `packages/create-mulmoclaude-plugin` tests fail before the change and pass after.
