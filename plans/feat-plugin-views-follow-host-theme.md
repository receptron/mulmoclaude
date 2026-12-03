# Plugin views follow the host's theme (#3751)

MulmoTerminal shows the `@mulmoclaude/*` plugin cards inside a Shadow DOM, on its own themes (light
and dark). Five of them always draw light, so MulmoTerminal puts a forced white surface under them.

## The rule

Every colour a view draws becomes `var(--<host variable>, <today's colour>)`:

| Role | Host variable |
|---|---|
| card background | `--bg-panel` |
| quiet surface (code, table header, quote area) | `--bg-subtle` |
| raised control (buttons, toggles) | `--bg-elevated`, hover `--bg-hover` |
| selected or dragged-over item, its tint | `--bg-selected` |
| editor / input | `--bg-input` |
| source panel | `--bg-deep` |
| lines | `--border` |
| text, strong / normal / quiet / faint | `--text`, `--text-secondary`, `--text-muted`, `--text-dim` |
| link, focus, primary action | `--accent`; button `--accent-bg` / `--accent-bg-hover` on `--on-accent` |

Custom properties are inherited across the Shadow DOM boundary, so no script is needed. MulmoClaude
defines none of these names (`git grep` for each, in CSS, Vue and `setProperty`), so every colour
there is the fallback: **MulmoClaude does not change**. Tailwind classes become arbitrary values
with the Tailwind colour as the fallback, e.g. `bg-[var(--bg-elevated,var(--color-gray-100))]`, which
compiles to the same `var(--color-gray-100)` when the host sets nothing.

Error and warning colours (red, amber) stay as they are: they read on either background.

## Order

One PR per plugin: markdown, html, form, mulmoscript, collection. MulmoTerminal marks each one as
following the appearance (`followsAppearance` in its plugin registry) after it is released.

## Not here

The code block copy button, drawn by `@mulmoclaude/markdown-utils` and shared with MulmoClaude's
chat.
