# Changelog

All notable changes to MulmoClaude are documented here.

Format follows [Keep a Changelog](https://keepachangelog.com/). Versions use [Semantic Versioning](https://semver.org/).

---

## [Unreleased]

### Changed

#### `presentSpreadsheet` is on `@gui-chat-plugin/spreadsheet` 6.4.0

A dataset's description can be paged through its exclusions as well, and a view that is cut ends with the request that goes on. Importing a file whose name would be too long to store beside its description is refused before anything is written.

#### The Teams bridge is on the Microsoft 365 Agents SDK (#3960)

`@mulmobridge/teams` used `botbuilder`, which Microsoft has archived with known vulnerabilities in its dependencies. Environment variables and the Azure setup stay as they are, and the bridge now needs Node.js 22.12. `MICROSOFT_APP_TYPE=UserAssignedMSI` no longer asks for a password, and requests are limited per address like the other webhook bridges.

## [2.30.0] - 2027-01-01

**A CSV or TSV can be kept as a dataset from a chat, and saves from plugins and the document view take turns within a folder.**

Ships `@mulmoclaude/accounting-plugin@6.2.1`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.4.0`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.19.0`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@9.1.0`, `@mulmoclaude/markdown-utils@4.3.1`, `@mulmoclaude/mulmoscript-plugin@8.2.0`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`, `@receptron/task-scheduler@2.0.0`.

This release publishes `@mulmoclaude/core@7.19.0`; the others are unchanged.

### Added

#### `presentSpreadsheet` can keep a CSV or TSV as a dataset (#3957, PR #3958)

A call with `data: {"import": "artifacts/uploads/sales.csv"}` copies the file into `artifacts/data/` beside a description of how it reads; before, every import was refused. When the name is already taken, the import uses the next free one. If saving the description fails, the reply names the copy that is already there. Plugins get the same conditional write as `writeIf` on `runtime.files.data`, `config` and `artifacts`.

### Changed

#### Saves from plugins and from the document view take turns (#3957, PR #3958)

Writes that the server makes for plugins, for the ShapeScript exports and for a document saved on screen now go one at a time within a folder, and so do deletions by plugins, so none of them can slip in between another one's check and its write. A write is refused when its folder is replaced by another one meanwhile. Edits made any other way, such as in the Files editor or by Claude's own file tools, are not held back.

`@mulmoclaude/core@7.19.0`: `createByPathFileOps` takes an optional `inTurn`, with which a host makes these saves take turns with its other writers. Without it nothing takes turns, as before. A save now also checks its path again right before writing, and is refused when the file is gone or the path leads elsewhere. Declared ranges are swept to `^7.19.0`; the app needs this version for its document saves to take turns.

### Fixed

#### READMEs say what the bridges and shortcuts really do (PR #3956)

Which bridges show a reply as it is written and which take attachments, how a shortcut finds `PATH` on macOS and Windows, and how to reach the server from a bridge on another machine.

## [2.29.0] - 2026-12-31

**Answers start about three seconds sooner with a recent Claude Code, large Markdown documents render fast again, and spreadsheets and 3D scenes gain many functions.**

Ships `@mulmoclaude/accounting-plugin@6.2.1`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.4.0`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.18.0`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@9.1.0`, `@mulmoclaude/markdown-utils@4.3.1`, `@mulmoclaude/mulmoscript-plugin@8.2.0`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`, `@receptron/task-scheduler@2.0.0`.

This release publishes `@mulmoclaude/core@7.18.0`, `@mulmoclaude/markdown-utils@4.3.1` and `create-mulmoclaude-plugin@0.2.4`; the others are unchanged.

### Fixed

#### Large Markdown documents with the math extension render fast again (#3945, PR #3946)

`@mulmoclaude/markdown-utils@4.3.1`: `mathExtension` searched the whole rest of a document for `$$` again and again, even when the document had no math. The search now stops at the end of the paragraph, and the output stays the same. `findMathBlockStart` returns `undefined` when the next `$$` comes after a blank line; before, it returned that position. Patch: every consumer's `^4.3.0` range already reaches it. Declared ranges are swept to `^4.3.1`.

#### No three-second wait before each answer with a recent Claude Code (#3949, PR #3951)

Claude Code 2.1.358 asks an MCP server `server/discover` before `initialize`, and waits about three seconds when nothing comes back. The app's own MCP server ignored requests it did not know, so every turn started with that wait. It now answers them with `Method not found`.

### Changed

#### `presentSpreadsheet` is on `@gui-chat-plugin/spreadsheet` 6.3.0 (PR #3952)

A small `.xlsx` or `.ods` can no longer unpack to gigabytes when it is opened. New functions cover graph matching and flow, matrix square root and logarithm, statistical tests and small models, among others; the spreadsheet help lists them. The tool also takes a `data` argument that shows and lists datasets with a description; importing one needs a conditional write this app does not have yet, so an import is refused.

#### `presentShapeScript` is on `@gui-chat-plugin/shapescript` 8.106.0 (PR #3954)

Scenes can use volumetric clouds, fog and smoke, water with reflection and refraction, reusable materials and particle effects, toon shading, and sound effects, among others. See the package's changelog for the changes since 8.44.0.

#### Dependencies are updated (PR #3954)

Within the current major versions, among them `vue-i18n` 11.7, `marked` 18.4.5 and `@marp-team/marp-core` 4.4.1.

#### Everything here is on `gui-chat-protocol` 2.4.0 (PR #3950)

The app, the packages and the plugins declare `^2.4.0`. The release only adds optional parts, so nothing behaves differently yet. `@mulmoclaude/core@7.18.0` therefore asks its host for `gui-chat-protocol` 2.4.0 or later, where 7.17.0 accepted 2.3; a host that pins 2.3 has to raise it together with core. `create-mulmoclaude-plugin@0.2.4` scaffolds new plugins against it. The published plugins keep working: their `^2.3.0` range already accepts 2.4.0.

## [2.28.0] - 2026-12-27

**Saving a collection record keeps the other fields as they were changed elsewhere, a wiki checkbox no longer overwrites another page, and claude.ai connectors work in the Docker sandbox again.**

Ships `@mulmoclaude/accounting-plugin@6.2.1`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.4.0`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.17.0`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@9.1.0`, `@mulmoclaude/markdown-utils@4.3.0`, `@mulmoclaude/mulmoscript-plugin@8.2.0`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`, `@receptron/task-scheduler@2.0.0`.

This release publishes `@mulmoclaude/core@7.17.0`, `@mulmoclaude/accounting-plugin@6.2.1`, `@mulmoclaude/collection-plugin@7.4.0` and `create-mulmoclaude-plugin@0.2.3`.

### Fixed

#### Saving a collection record keeps what was changed in it elsewhere (#3932)

Saving the edit form wrote the whole record back as it was when the form was opened. A status or note changed meanwhile by an agent or in another tab was undone, a deleted record came back, and data the schema does not declare was dropped. A save now sends only the fields that were changed, and the rest of the record stays as it is stored. The checkboxes and choices in the table do the same. When the record has been deleted, the form says so and keeps what was typed. When both sides changed the same field, the later save wins.

For hosts: `CollectionUi` has a new optional `patchItem`, sent as `PATCH /api/collections/:slug/items/:itemId` with `{ set, unset, fill }`; the answer is 410 when the record is gone. `patchItem` in `@mulmoclaude/core/collection/server` applies it, through the new `CollectionStore.update`. A host that does not provide it keeps the old behaviour. A host with its own `FirestoreDocs` should add `update` (read, change and write in one transaction) before it provides `patchItem`: without it, a change of single fields in a shared collection is refused. A host that wraps the docs of `createFirestoreDocs` and does more on `set` has to do the same in `update`.

#### claude.ai connectors work in the Docker sandbox again (#3940)

Since 2.23.0 the sandbox gets the host login's access token in an environment variable instead of the login file. Claude Code takes such a token to be good for inference only, so Gmail, Calendar, Drive, Slack and every other claude.ai connector was missing from sandboxed chats and scheduled runs, with no error shown. The scopes the host login records are now passed beside the token. The login file and the refresh token still stay on the host.

#### Opening a document no longer changes how the rest of the app renders Markdown (#3935)

The document view added its own rules to the `marked` instance shared by the whole app. After a document had been opened, a chat reply or a wiki page with `$…$` in it lost the dollar signs and showed the formula's source as code, until the page was reloaded. The document view now has an instance of its own. An app that wants documents to follow its own rules, such as syntax colours, hands them over with `setDocumentMarkdownExtensions` from `@mulmoclaude/markdown-plugin/vue`. MulmoClaude does, so its documents look the same as before.

#### Formulas in diagram labels are drawn again (#3933)

Since the move to mermaid 13, a label holding `$$…$$` showed the TeX source instead of the formula, because mermaid 13 moved formulas into a plugin of its own. `@mulmoclaude/markdown-utils` now registers that plugin wherever it draws a diagram: documents, chat replies and the wiki. The typesetting code is loaded only for a diagram that has a formula.

#### Opening a document no longer copies it into the browser's storage in an app without a Chat button (#3934)

The document view keeps the text the agent last saw, so that the Chat button can send the difference. It also kept that copy, the document's full text, in `localStorage` in an app that shows no Chat button, where nothing ever used it. Such an app now stores nothing. Copies stored by an earlier version stay until the browser's site data is cleared.

#### Accounting keeps what is being typed when the book changes elsewhere (#3917)

An entry being edited in the journal went back to its saved text, and opening balances being typed were cleared, whenever another tab or an agent changed the same book. Changing the journal's account or date filter during an edit did the same. Both drafts now stay. The opening form says when the opening on file was changed elsewhere, and cannot be typed in or saved before that opening has been read. While an entry is being edited, Update is disabled once a refresh of the journal reports that the entry was voided elsewhere, and until that refresh has succeeded. Opening balances on an account that has been deactivated since are now shown and saved with the others; their rows used to disappear and saving dropped them.

#### A collection form stays put while its collection reloads (#3916)

A form opened while a feed's refresh, a calendar push or a record's deletion was still under way was taken down and put up again when that ended. The text stayed, but the field being typed in lost the keyboard. The reload now waits until the form is closed, as live updates already did, and so does the error of an operation that failed. A refresh that starts an agent stays on the page while a form is open and says that it has started. Cancelling a form during its save and opening another one no longer loses the second. A record or form opened while the linked records are still loading is no longer replaced by the one the page was about to open. When the view moves to another collection, the draft of the first is closed, and what arrives late for the first is ignored.

#### New book and Add feed close on Escape (#3918)

The New book dialog in Accounting did not answer Escape at all, and Add feed only while the keyboard was in the address field. In an app where Escape closes the screen, the key closed that instead. Both dialogs now cancel on Escape and are announced as dialogs. In New book, an Escape that ends an IME conversion leaves the dialog open. The page for creating the very first book is not a dialog and stays as it was.

#### A checkbox click in the wiki could overwrite another page (#3924)

After following a link in the wiki, the previous page stays on screen until the next one has loaded. Clicking a task checkbox in that time saved the previous page's text over the next page, and so did a click after the next page had failed to load. The same could happen right after restoring an old version, and when a page had been opened by a name that only roughly matches its file. A click now saves only to the file whose text is on screen. It is undone while another page is loading, and in a wiki page shown in a chat until the page's current text has been read. A click on a page that was changed elsewhere since it was loaded, for example by an agent or a restore, is refused and the current text is shown.

#### The wiki's History tab did not list versions saved since the page was opened (#3927)

After a checkbox click, or an edit by an agent, the new version was missing from the History tab until the page was opened again. The list is now loaded each time the tab is opened, and again when a save finishes while it is open.

#### The wiki's History tab could compare a version with another page (#3926)

While the next wiki page was loading, or after it had failed to load, the History tab compared an old version of that page with the page still on screen. The same happened when the address named a deleted page and a similar one was shown instead. The tab now says that the current version is not loaded and shows the whole saved version, and shows the difference once it is.

#### A task checkbox click could edit another line (#3920, PR #3922)

In a markdown document or wiki page, clicking a task checkbox could check a different line of the file, for example one inside an indented code block. The edit is now rendered and compared with the page before it is saved, and is refused unless the clicked checkbox is the only thing that changes. Checkboxes also work in documents with an empty `- [ ]`, a tab or wide space inside the brackets, or a task-shaped line in a code block before or after the tasks, which used to refuse every click. Needs `@mulmoclaude/markdown-utils@4.2.0` and `@mulmoclaude/markdown-plugin@9.0.3`.

## [2.27.0] - 2026-12-22

**PDF export no longer puts another folder's image into a document outside the workspace.**

Ships `@mulmoclaude/accounting-plugin@6.2.0`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.16.0`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@9.0.2`, `@mulmoclaude/markdown-utils@4.1.0`, `@mulmoclaude/mulmoscript-plugin@8.2.0`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`, `@receptron/task-scheduler@2.0.0`.

This release publishes `@mulmoclaude/markdown-plugin@9.0.2`.

### Fixed

#### PDF export no longer borrows the default folder for a document outside the workspace (#3908, PR #3909)

Exporting a markdown document outside the workspace to PDF resolved its relative images (`./a.png`) against the default documents folder (`artifacts/documents`), so a same-named file there could end up in the PDF. The server refuses such a folder, as before, and now leaves the document's relative images unresolved instead of borrowing another folder. Images written from the workspace root (`/artifacts/images/a.png`) still go in. A folder with a `..` segment is treated the same way. The markdown plugin's PDF button (`@mulmoclaude/markdown-plugin@9.0.2`) also sent no folder at all, so its PDF used the default folder for every document; it now sends the document's folder, the same one its preview resolves images against.

## [2.26.0] - 2026-12-22

**Relative images of a markdown document at the filesystem root resolve next to it.**

Ships `@mulmoclaude/accounting-plugin@6.2.0`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.16.0`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@9.0.1`, `@mulmoclaude/markdown-utils@4.1.0`, `@mulmoclaude/mulmoscript-plugin@8.2.0`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`, `@receptron/task-scheduler@2.0.0`.

This release publishes `@mulmoclaude/markdown-utils@4.1.0` and `@mulmoclaude/markdown-plugin@9.0.1`.

### Fixed

#### Relative images in a document at the filesystem root (#3898, PR #3906)

A markdown document directly under the filesystem root (`/page.md`) resolved its relative images (`./a.png`) against the workspace, so it showed the workspace's `a.png` instead of `/a.png`. The document's folder is now worked out by one shared helper, `documentDirOf` in `@mulmoclaude/markdown-utils@4.1.0`, which the markdown plugin's view (`@mulmoclaude/markdown-plugin@9.0.1`) and the host's file preview both use. The host preview also treats `\` as a folder separator now, as the plugin already did.

## [2.25.0] - 2026-12-22

**MulmoScript generation stays inside the workspace while the Docker sandbox is on.**

Ships `@mulmoclaude/accounting-plugin@6.2.0`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.16.0`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@9.0.0`, `@mulmoclaude/markdown-utils@4.0.2`, `@mulmoclaude/mulmoscript-plugin@8.2.0`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`, `@receptron/task-scheduler@2.0.0`.

This release publishes `@mulmoclaude/mulmoscript-plugin@8.2.0`.

### Changed

#### MulmoScript reads and writes inside the workspace while the sandbox is on (PR #3904)

With the Docker sandbox on, generating images, audio, a movie or a PDF is refused before anything is generated when the script's output folder leads outside the workspace or holds a link, or when the script, or the `mulmo.config.json` beside it, refers to a file (`kind: "path"`) outside the workspace. A stories folder that is a link out of the workspace is refused too. Beats mulmocast draws in a browser (HTML, chart, mermaid, markdown, slides) and the PDF render in mulmocast's strict network mode: the page may read files only from the script's folder and its output folders, and reach only the CDNs mulmocast's own templates load from. So while the sandbox is on, an HTML beat that loads an image from another site renders without it, and a `vision` beat cannot be rendered. With the sandbox off nothing changes. `@mulmoclaude/mulmoscript-plugin@8.2.0` adds the optional `refusesStory` and `confinesRenders` backend hooks for this; the launcher's range moves to `^8.2.0`.

## [2.24.0] - 2026-12-21

**Saving and deleting stay inside the workspace while the Docker sandbox is on.**

Ships `@mulmoclaude/accounting-plugin@6.2.0`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.16.0`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@9.0.0`, `@mulmoclaude/markdown-utils@4.0.2`, `@mulmoclaude/mulmoscript-plugin@8.1.0`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`, `@receptron/task-scheduler@2.0.0`.

This release publishes `@mulmoclaude/markdown-utils@4.0.0`, `4.0.1` and `4.0.2`, `@mulmoclaude/markdown-plugin@9.0.0`, `@mulmoclaude/core@7.15.0`, `7.15.1` and `7.16.0`, `@mulmobridge/chat-service@2.2.0` and `@mulmoclaude/accounting-plugin@6.2.0`.

### Changed

#### Mermaid diagrams render with mermaid 13 in its own look (#3890, PR #3891)

`@mulmoclaude/markdown-utils` and `@mulmoclaude/markdown-plugin` move to mermaid 13, and the appearance pin (`theme`, `layout`, `look`) is gone: diagrams now use mermaid 13's default style, including its stepped edge routing, which 13 no longer lets a host turn off, so the mermaid 12 look cannot be reproduced. Rendering is still `securityLevel: "strict"`.

**Major for markdown-utils and the markdown plugin because the peer moved**: `mermaid` is now `^13.0.0`, so a host on mermaid 12 is out of range. A host upgrades mermaid together with both packages. `@mulmoclaude/core@7.15.0` changes no code; it moves its `@mulmoclaude/markdown-utils` range to `^4.0.0`, so a host on the new packages does not also install markdown-utils 3 through core.

#### Saving and deleting stay inside the workspace while the sandbox is on

With the Docker sandbox on, the server refuses to write, append, copy or delete through a workspace folder that is a link to a place outside the workspace. Folder links between places inside it keep working, and so does every link when the sandbox is off, apart from the collection and feed rules below; a write or copy onto a file that is a link replaces the link, and an append follows it when it leads inside. On any host, collection import, delete and export refuse when a folder they replace or remove holds the archive, a skill or a place where a collection of the workspace keeps its records or data source, as far as the core ChangeLog lists; they also refuse a folder they replace, remove or copy that holds a link, wherever it leads. With the sandbox on, a collection delete or a feed removal also refuses, before removing anything, when a folder it would remove after another is reached through a folder link. `@mulmobridge/chat-service` takes an optional `writeStateFile`, so the host decides how chat state is written. Ships in `@mulmoclaude/core@7.16.0`; every declared range is updated to `^7.16.0`.

#### Spreadsheets use `@gui-chat-plugin/spreadsheet` 6.2.1 (PR #3901)

The spreadsheet moves from 6.0.0 to 6.2.1, whose engine is agentcalc 1.4.1. Formulas gain the functions agentcalc added since 1.0, and some statistical results are more accurate. The agent can also ask the tool for guidance on a topic or function (`help`); such a call makes no workbook and draws no card. The function list in `config/helps/spreadsheet.md` is regenerated to match.

`@mulmoclaude/core@7.15.1` ships that regenerated list (`assets/helps/spreadsheet.md`) and its `@mulmoclaude/markdown-utils` range of `^4.0.2`; it changes no code. Every declared `@mulmoclaude/core` range is updated to `^7.15.1`.

### Fixed

#### A document opened by absolute path keeps its relative images (#3894, PR #3895)

`@mulmoclaude/markdown-utils@4.0.1`: `rewriteMarkdownImageRefs` and `rewriteImgSrcAttrsInHtml` dropped the leading `/` of an absolute `basePath`, so `![](./images/a.png)` in `/Users/me/proj/docs/report.md` became a workspace-relative URL naming nothing. The `/` is now kept; workspace-relative bases and rooted refs (`/images/a.png`) behave as before. Patch: every consumer's `^4.0.0` range already reaches it. Declared ranges are swept to `^4.0.1`.

#### A rewritten image URL holding a quote no longer cuts the attribute short (#3897, PR #3899)

`@mulmoclaude/markdown-utils@4.0.2`: when `rewriteImgSrcAttrsInHtml` (and the PDF route's inliner, which shares the writer) put a rewritten URL back into `src`, `srcset` or `poster`, a quote in the path equal to the attribute's own quote ended the attribute early, so a document in `O'Brien/` with `<img src='a.png'>` lost its image. That quote is now written as an entity (`&#39;` / `&quot;`); `&` and the other quote are left as they were, so output is byte-identical whenever the path holds no such quote. Patch: every consumer's `^4.0.0` range already reaches it. Declared ranges are swept to `^4.0.2`.

## [2.23.0] - 2026-12-19

**The Docker sandbox runs on a Claude config of its own, and tools that open a file by path check the file it resolves to.**

Ships `@mulmoclaude/accounting-plugin@6.1.1`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.14.0`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@8.0.2`, `@mulmoclaude/markdown-utils@3.0.5`, `@mulmoclaude/mulmoscript-plugin@8.1.0`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`, `@receptron/task-scheduler@2.0.0`.

### Changed

#### The Docker sandbox has its own Claude config (#3865, #3875)

The container no longer gets the host's `~/.claude` writable. It uses `~/.mulmoclaude/sandbox-claude`, with the host's settings, `CLAUDE.md`, plugins, skills, commands, agents, hooks and output styles mounted read-only over it. The host renews its login before a turn and passes only the access token.

#### A `path` to an existing file is checked by the file it resolves to (#3888)

`presentDocument`, `presentHtml`, the ShapeScript tools, MulmoScript and the quiz tool check the extension of the resolved file, not only of the name they were given. With the Docker sandbox on, they also decline files the sandbox's mounts already keep from the agent.

### Fixed

#### Each launcher page is its own file (#3866, #3868)

Two desktop launches close together could replace each other's progress page before the browser read it.

#### A turn no longer waits forever when the CLI exits early (#3878, #3882)

A CLI that exited while attachments were still being converted left the turn waiting.

#### Fixing a Claude settings file is enough to renew the login again (#3877, #3881)

Settings that forbid the renewal counted as failed renewals, so after a few of them only a restart helped.

#### `CLAUDE_CONFIG_DIR` uses that profile's own login (#3876, #3883, #3884, #3885)

On macOS the server read the default profile's Keychain item whatever the profile. The sandbox's mount checks now cover both profiles' logins.

#### A blocked reference directory is refused in any letter case on macOS (#3886, #3887)

## [2.22.0] - 2026-12-17

**The Docker sandbox no longer holds the owner token, cannot rewrite `config/`, and cannot plant a `.env` the launcher would load; spreadsheets move to v6.**

Ships `@mulmoclaude/accounting-plugin@6.1.1`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.13.6`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@8.0.2`, `@mulmoclaude/markdown-utils@3.0.5`, `@mulmoclaude/mulmoscript-plugin@8.0.1`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`, `@receptron/task-scheduler@2.0.0`.

### Changed

#### Spreadsheets use `@gui-chat-plugin/spreadsheet` 6 (#3850, #3853)

MulmoTerminal already wrote v6 workbooks into the shared workspace, so MulmoClaude on 5.2 showed `#NAME?` for v6-only functions. The agent can now edit a workbook in place (`path` + `edits`, optional `baseVersion`); every file a call writes is announced, so an open spreadsheet view reloads.

#### Only a paired browser is signed in while the sandbox is on (#3855, #3858)

With Docker on, the page embeds the owner token only for a browser opened from the launcher's `?pair=…` link (or the desktop icon). Typing `localhost:3001` into another browser shows a page asking you to open the launcher link. Older desktop icons need `npx mulmoclaude@latest create-shortcut` once.

#### Dependency updates (#3849, #3859, #3860, #3861)

`@gui-chat-plugin/brep` ^0.2.0, `@gui-chat-plugin/shapescript` ^8.4.1, and the routine dependency refresh.

### Fixed

#### The sandbox no longer gets the owner token (#3855, #3858)

The agent in the sandbox could read the owner token from `<workspace>/.session-token`, from the broker's MCP config, or by loading `/` itself, and that token passes every `/api` route. The sandbox now gets its own per-startup token, admitted only on the routes in-container code calls; `MULMOCLAUDE_AUTH_TOKEN` can no longer be forwarded with `SANDBOX_ENV`.

#### The Docker sandbox can no longer rewrite `config/` (#3862)

The workspace was mounted writable into the sandbox, so the agent could edit `config/mcp.json` and add an MCP server that the host then launched outside the sandbox. `config/` is now mounted read-only, with `config/scheduler/` and `config/marp-themes/` mounted writable over it because the agent legitimately writes there. A write to anything else under `config/` fails with `EROFS`; the help page tells the agent to make that change through the app's settings instead.

#### A `.env` inside the workspace is no longer loaded at launch (#3864)

The launcher read `.env` from the directory it was started in. When that directory was the workspace, or inside it, the sandboxed agent could have written the file, and setting `DISABLE_SANDBOX` there turned the sandbox off at the next launch. Such a file is now ignored with a warning, whether the shell or the file itself sets the workspace path, and symlinked launch directories are resolved first. The Gemini key guidance no longer points at an ignored file.

## [2.21.0] - 2026-12-15

**Scheduled skills and tasks run once per window when MulmoClaude and MulmoTerminal share a workspace, and the scheduler no longer loses or rolls back run history.**

Ships `@mulmoclaude/accounting-plugin@6.1.1`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.13.5`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@8.0.2`, `@mulmoclaude/markdown-utils@3.0.5`, `@mulmoclaude/mulmoscript-plugin@8.0.1`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`, `@receptron/task-scheduler@2.0.0`.

### Changed

#### Skills run on their `schedule:` with one run per window across hosts (#3831)

The skill scheduler moved into `@mulmoclaude/core`, so MulmoClaude and MulmoTerminal on one workspace run a scheduled skill once per window rather than once each. A skill whose `agent:` names anything other than `claude` is no longer run by MulmoClaude.

### Fixed

#### Two feed refreshes of one collection that end together are both counted (#3851)

A hidden agent-ingest refresh records its outcome by reading the collection's feed state, changing it and writing it back. Two refreshes of one collection can be running at once, and when both ended together each read the same state: the failure count went up by one instead of two and two "refresh failed" bells were raised, of which a later success cleared only one. A new dispatch's `lastFetchedAt` stamp and an outcome landing together could also overwrite each other. Those updates now run one at a time per collection state file, in-process, through `withKeyedLock` (moved to `packages/core/src/utils/keyedLock.ts`; still exported from `@mulmoclaude/core/google`). The stamp records the launch time, not the moment it got its turn.

#### A scheduled skill's description and schedule come from the same read of its SKILL.md (#3834)

Discovery and the scheduler read each `SKILL.md` separately, so an edit between the two reads could register a skill with the old description and the new schedule. Both now come from one read, and a file that is no longer a valid skill on that read is left out. The log line for an `agent:` value that is not a known agent is now built only up to its display length, so a YAML alias tree that would expand to an enormous value no longer has to be expanded first.

#### A `tasks.json` task runs once per window when MulmoTerminal shares the workspace (#3836)

MulmoClaude and MulmoTerminal both register every `config/scheduler/tasks.json` entry, so on a shared workspace each window ran twice. A scheduled run now claims its window in the workspace first, as scheduled skills do, through `createWindowClaimer` in `@mulmoclaude/core/scheduler`. MulmoTerminal needs the same core release before the two stop duplicating each other. A manual run takes no claim.

#### Two hosts on one workspace no longer overwrite each other's scheduler run history (#3835)

The scheduler saved its whole in-memory state map after every run, so whichever of MulmoClaude and MulmoTerminal saved last dropped the other's latest records (last run, run count, last result). Each update now takes a lock on `config/scheduler/state.json`, reads the file again, and changes only its own task's entry, with counts added to what the file holds. A run finishing late no longer moves a task's last run back to an older window. A host on an older core still saves the whole map until it upgrades.

#### An unreadable scheduler state file is no longer replaced with an empty one (#3833)

`config/scheduler/state.json` that existed but could not be read (permission denied, an I/O error) or was not valid JSON used to load as an empty history, and the next run's save dropped every other task's record. Now only a missing file loads as empty. A file that cannot be read, is not a regular file, is not valid UTF-8, or holds anything but well-formed task entries is left as it is: the scheduler does not start at boot, so system tasks do not run, and the server logs why. Scheduled skills and user tasks keep running and logging, but no task's run history is saved until the file is fixed; system tasks start again only after a restart (see the scheduler section of `error-recovery.md`). `@receptron/task-scheduler` 2.0.0 carries the stricter `loadState`, and core 7.13.0 depends on it directly rather than as a peer.

#### A system task that has never run is caught up after a window it missed (#3842)

A built-in scheduled task with no recorded run was treated as just added on every start, so a window the app was never open for never counted as missed and the task never ran. Its first start now marks where counting begins, so the next start after a missed window runs it once (for tasks set to catch up).

#### A logs folder that cannot be created no longer stops scheduled system tasks (#3829)

If something other than a folder sat at `data/scheduler/logs`, the scheduler failed at boot before reading its run history: system tasks did not run and the task list showed no runs. Now only the run logs are lost (each run warns in the server log), and the history and the tasks carry on. A run recorded before the scheduler has started does not erase other tasks' history either: since the #3835 and #3833 fixes every save re-reads the file first, and a test now pins it.

#### A scheduler reload no longer runs a window that was just run (#3830)

When the scheduler reloaded its run history while a run was still being saved, it could read the history from before that run and run the same window again as catch-up. The reload now waits for saves already under way. Run history saved by the scheduler itself already merged across two hosts sharing a workspace (#3835), and nothing changes for it here.

## [2.20.5] - 2026-12-12

**The launcher picks up mulmocast 2.28.0: the `hollywood_presentation` template, a configurable headless-browser timeout, and escaping fixes in PDF / markdown output.**

Ships `@mulmoclaude/accounting-plugin@6.1.1`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.10.0`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@8.0.2`, `@mulmoclaude/markdown-utils@3.0.5`, `@mulmoclaude/mulmoscript-plugin@8.0.1`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`.

### Changed

#### mulmocast 2.28.0 (#3827)

`mulmocast` moves to `^2.28.0` (receptron/mulmocast-cli 2.28.0): a `hollywood_presentation` template with JingleScript sound design (#1686), `MULMO_PUPPETEER_PROTOCOL_TIMEOUT_MS` plus a retry when a screenshot times out (#1687), and HTML escaping of the PDF image `src`, `lang` and `title` and safe markdown image links (#1688).

## [2.20.4] - 2026-12-12

**The launcher picks up mulmocast 2.27.1 (dependency updates, including JingleScript 1.8).**

Ships `@mulmoclaude/accounting-plugin@6.1.1`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.10.0`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@8.0.2`, `@mulmoclaude/markdown-utils@3.0.5`, `@mulmoclaude/mulmoscript-plugin@8.0.1`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`.

### Changed

#### mulmocast 2.27.1 (#3825)

`mulmocast` moves to `^2.27.1`, a dependency-only release: `jinglescript` ^1.8.0, `@inquirer` 6, `@google/genai` ^3.9.0, `puppeteer` ^26.1.0 and other minor/patch updates (receptron/mulmocast-cli#1684).

## [2.20.3] - 2026-12-11

**Recurring records can repeat on a weekday of the month, such as the first and third Friday.**

Ships `@mulmoclaude/accounting-plugin@6.1.1`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.10.0`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@8.0.2`, `@mulmoclaude/markdown-utils@3.0.5`, `@mulmoclaude/mulmoscript-plugin@8.0.1`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`.

### Added

#### Repeat a collection record on a weekday of the month (#3819)

A recurring record can now repeat on "the first and third Friday" or "the last Friday": `spawn.every` takes `weekOfMonth` (`[1, 3]`, `[-1]`) and an optional `weekday`, taken from the record's date when omitted. Unlike "every two weeks", it does not drift a week when a month has five of that weekday; a month without the requested week is skipped.
Ships in `@mulmoclaude/core@7.10.0` (#3823).

### Fixed

#### Wiki page history checks containment before touching the disk (#3821, #3822)

The history directory for a wiki page's snapshots is now rebuilt from the path already checked to stay inside the
workspace, so nothing on disk is read before that check. A page slug that climbs out of the workspace is refused
when snapshots are written, listed, read or pruned. Found by code scanning.

### Changed

#### Dependency updates (#3820)

Development tooling to the latest minor and runtime dependencies to the latest patch.

## [2.20.2] - 2026-12-11

**The presentDocument card's save tracking is now covered by unit tests; nothing changes for users.**

Ships `@mulmoclaude/accounting-plugin@6.1.1`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.9.1`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@8.0.2`, `@mulmoclaude/markdown-utils@3.0.5`, `@mulmoclaude/mulmoscript-plugin@8.0.1`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`.

### Changed

#### The presentDocument card's save tracking is unit-tested (#3815, #3816)

`@mulmoclaude/markdown-plugin@8.0.2` moves the rules that tie the card's own saves and reads to the document they
started on into a module of their own, with tests. No change in behaviour.

## [2.20.1] - 2026-12-10

**The presentDocument card shows the agent's edit again after a lost save event.**

Ships `@mulmoclaude/accounting-plugin@6.1.1`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.9.1`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@8.0.1`, `@mulmoclaude/markdown-utils@3.0.5`, `@mulmoclaude/mulmoscript-plugin@8.0.1`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`.

### Fixed

#### The presentDocument card no longer misses the agent's edit after a lost save event (#3802, #3808)

`@mulmoclaude/markdown-plugin@8.0.1` recognises its own saves by the text on disk instead of by counting file-change
events. Before, a save whose event was lost (the socket has no replay) left the card treating the agent's next
write as its own, so the old text stayed on screen and **Reload from disk** stayed disabled.

## [2.20.0] - 2026-12-09

**Edit a document in the presentDocument card with a real editor, and hand your edits to Claude with one button.**

Ships `@mulmoclaude/accounting-plugin@6.1.1`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.9.1`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@8.0.0`, `@mulmoclaude/markdown-utils@3.0.5`, `@mulmoclaude/mulmoscript-plugin@8.0.1`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`.

### Added

#### Edit a presented document in place, and hand the edits to the agent (#3797, #3798)

`@mulmoclaude/markdown-plugin@8.0.0` replaces the presentDocument card's plain text box with a CodeMirror editor
that has undo/redo, search and replace, ⌘S and auto save, and sits beside or below the rendered view depending on
the pane's shape. A new **Chat** button puts what the user changed since the agent last saw the document into the
message box as a diff, or as the full text for a large rewrite. It is not sent, so the user can add a line first.
A major because the plugin now requires six `@codemirror/*` packages from its host as peers. MulmoClaude provides
them.

### Changed

#### MulmoScript moves to `@mulmocast/deck` 3 (#3792)

`@mulmoclaude/mulmoscript-plugin@8.0.0` requires `@mulmocast/deck` ^3.0.0, `@mulmocast/beat-editor` ^2.0.0 and
`@mulmocast/types` / `mulmocast` ^2.25.0 from the host — a major because a host still on deck 2 no longer satisfies
its peers. MulmoClaude moves to the same versions. Slides take deck 3's look: card rows in `columns` and
`comparison` are equal-height and centred, content text is a step larger, and the timeline axis runs through its
dots.

### Fixed

#### MulmoScript's Edit tab is readable on a dark theme (#3794)

`@mulmoclaude/mulmoscript-plugin@8.0.1` is built against `@mulmocast/beat-editor` 2.0.1. On a dark theme the
deck editor's fields and Inspector labels took the host's light text onto their white background and could hardly
be read; they now keep the editor's own dark text. The rule ships in the plugin's `style.css` and the class in
beat-editor 2.0.1, so a host needs both. The peer range stays `^2.0.0`. MulmoClaude moves to both.

## [2.19.0] - 2026-12-05

**A fresh workspace opens with a welcome, a setup check and sample data to try; the top bar gets a help menu.**

Ships `@mulmoclaude/accounting-plugin@6.1.1`, `@mulmoclaude/chart-plugin@6.0.3`, `@mulmoclaude/collection-plugin@7.3.1`, `@mulmoclaude/common@1.6.1`, `@mulmoclaude/core@7.9.1`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.3`, `@mulmoclaude/html-plugin@7.1.1`, `@mulmoclaude/markdown-plugin@7.1.1`, `@mulmoclaude/markdown-utils@3.0.5`, `@mulmoclaude/mulmoscript-plugin@7.1.1`, `@mulmoclaude/spotify-plugin@2.0.5`, `@mulmoclaude/x-plugin@1.0.6`.

### Added

#### A first-run welcome, once per workspace (#1037, #3785)

A fresh workspace opens with a welcome: what MulmoClaude is, every role with a line on what it is for, and what is
not set up yet. It offers **Get started**, **Read the help** and, when something is missing, **Open Settings**. It is
shown once per workspace (`welcomeShown` in `config/settings.json`) and can be reopened from the **?** menu.

#### Sample data and starter questions in the welcome (#1037, #3786)

**Add sample data** writes a few ordinary files to edit or delete: a **Sample todos** collection, a wiki page and a
document. It never overwrites an existing file and never writes outside the workspace; files already there are
reported as skipped. A **Try asking** row offers up to three of the current role's starter questions; one click
closes the welcome and asks it, starting a chat in that role when you are not on the chat page.

#### A setup check in the top bar (#1037, #3784)

A mark in the top bar shows whether anything is not set up: a green check, a warning or an error. Clicking it lists
each check — whether the workspace folder appears writable, which MCP servers are left out for a missing setting or
an unreadable `mcp.json`, whether a Gemini key is set — and offers **Open Settings**. Backed by `GET /api/preflight`.

#### A **?** menu opens the workspace help (#1037, #3782)

The top bar's **?** opens a small menu: **Welcome**, and **Help pages**, which opens `config/helps/index.md` in the
Files page.

#### Each role says what it is for (#1037, #3783)

Pointing at a role in the role list, or at the selector button, shows one line on what the role is for, also read
out to screen readers. Built-in roles have the line in all 8 locales; a custom role can carry its own
`description`, which the role forms and the `manageRoles` tool can set.

### Changed

#### Plugins no longer bundle what the host provides (#3275, #3787, #3788)

`@mulmoclaude/mulmoscript-plugin@7.1.1` leaves `@mulmocast/deck` to the host instead of bundling its own copy. The
loader plugins that bundle `zod` (bookmarks, debug, edgar, email, google, recipe-book, spotify) now declare it as an
optional peer, so npm no longer installs or warns about it for a host without one; the scaffold from
`create-mulmoclaude-plugin@0.2.1` does the same. A plugin build in this repo now fails if it bundles a required peer.

## [2.18.0] - 2026-12-03

**Build a plugin with the agent from Settings; open pages pick up installed plugins without a reload.**

Ships `@mulmoclaude/accounting-plugin@6.1.0`, `@mulmoclaude/chart-plugin@6.0.2`, `@mulmoclaude/collection-plugin@7.3.0`, `@mulmoclaude/common@1.6.0`, `@mulmoclaude/core@7.9.1`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.2`, `@mulmoclaude/html-plugin@7.1.0`, `@mulmoclaude/markdown-plugin@7.1.0`, `@mulmoclaude/markdown-utils@3.0.4`, `@mulmoclaude/mulmoscript-plugin@7.1.0`, `@mulmoclaude/spotify-plugin@2.0.4`, `@mulmoclaude/x-plugin@1.0.5`.

### Added

#### Make a plugin with the agent (#3729, #3760, #3763, #3777)

Settings → Installed plugins → **Make a plugin** starts the bundled `mc-mulmoclaude-plugin-create` skill
(`@mulmoclaude/core@7.9.1`). It asks what the tool is for one question at a time, scaffolds it with
`create-mulmoclaude-plugin` under the workspace's `plugins/src/<name>`, builds, packs, installs and tries it — again
after every change. It publishes only when asked, and `npm publish` stays the user's to run. When the agent runs on
the host it installs with the new `installWorkspacePlugin` MCP tool, which takes a `.tgz` inside the workspace; in the
Docker sandbox that tool is not offered (the plugin runs in the server), and the skill hands the user
`npx mulmoclaude plugin add <file> --yes` instead.

#### Open pages load, swap and drop installed plugins' cards without a reload (#3703, #3773)

After a plugin is installed, reinstalled or removed, an open page follows on its own: a new card loads, a changed one
is swapped, a removed one is dropped. If a replacement fails to load, the card already on the page keeps working, and the load is tried again at the next sync. View URLs carry the
package's content key, the same scheme MulmoTerminal uses.

#### `plugin add` takes a GitHub URL (#3769)

The URL a browser shows for a repository or one of its releases now installs that release:
`https://github.com/<owner>/<repo>` (the latest release) and `…/releases/tag/<tag>` mean the same as
`github:<owner>/<repo>` and `github:<owner>/<repo>#<tag>`, in `mulmoclaude plugin add`, Settings and every other
host of `@mulmoclaude/core/runtime-plugins` (`parseInstallSource`). Any other URL is refused with the shapes that are
accepted, instead of "not an npm package name". The ledger still records the `github:` form.

### Changed

#### `create-mulmoclaude-plugin@0.2.0` scaffolds against `gui-chat-protocol` 2.x (#3771, #3768)

Published to npm separately on 2026-12-03 (it is not a launcher dependency). A new plugin now declares
`gui-chat-protocol` `^2.3.0` (peer + dev) instead of `^1.2.0`, and its sample `View.vue` uses the 2.x
`dispatch(action, reader)` form with a Zod reader, replacing the 1.x `dispatch<T>()` form. The five in-tree plugins still
on `^2.1.0` (`bookmarks`, `debug`, `edgar`, `email`, `recipe-book`) moved to `^2.3.0`; that reaches npm with each one's
next release, and their published `^2.1.0` peers already accept 2.3.0. Also in this release since 0.1.0: the generated
`vite` and `@vitejs/plugin-vue` ranges match `bookmarks-plugin` (#3743, #3726), and the README uses the Mulmo App /
MulmoKit terms (#3734).

### Security

#### The sandbox can no longer plant a plugin for the server to run (#3766)

The server runs installed plugins' code outside the sandbox, but the sandbox had the workspace's `plugins/` writable.
`plugins/` is now mounted read-only into the sandbox, with `plugins/src/` writable on top of it for the plugin-create
skill's builds. A `--dev-plugin` inside the workspace is refused unless the sandbox is off (`--disable-sandbox`).

## [2.17.0] - 2026-12-03

**Install and remove runtime plugins from the launcher or Settings, without a restart; plugin views follow a host's theme.**

Ships `@mulmoclaude/accounting-plugin@6.1.0`, `@mulmoclaude/chart-plugin@6.0.2`, `@mulmoclaude/collection-plugin@7.3.0`, `@mulmoclaude/common@1.6.0`, `@mulmoclaude/core@7.8.1`, `@mulmoclaude/form-plugin@2.3.0`, `@mulmoclaude/google-plugin@6.0.2`, `@mulmoclaude/html-plugin@7.1.0`, `@mulmoclaude/markdown-plugin@7.1.0`, `@mulmoclaude/markdown-utils@3.0.4`, `@mulmoclaude/mulmoscript-plugin@7.1.0`, `@mulmoclaude/spotify-plugin@2.0.4`, `@mulmoclaude/x-plugin@1.0.5`.

### Added

#### `mulmoclaude plugin add / remove / list` (#3703, #3736)

`npx mulmoclaude plugin add <npm name[@version|@tag]> | github:<owner>/<repo>[#tag] | <path>.tgz` installs a
runtime plugin into the workspace's `plugins/plugins.json` after showing what it will install and asking first
(`--yes` skips the question); `remove` takes one out and `list` shows them. The install is
`@mulmoclaude/core/runtime-plugins`' own, so MulmoTerminal's `plugin` command prints the same lines for the same
workspace. Hand-editing `plugins.json` stays documented as the recovery path in
[`docs/plugin-runtime.md`](plugin-runtime.md).

#### Settings → Installed plugins (#3703, #3739)

The browser counterpart of `mulmoclaude plugin`: lists the ledger with the tool each entry offers, installs from an
npm name or a GitHub release in two steps (**Check** downloads and checks without writing; **Install** proceeds only
if the plan is still the one shown), and removes an entry (its files and data stay). The API paths, shapes and status
codes are the ones MulmoTerminal uses.

#### An installed or removed plugin is offered from the next message (#3703, #3749)

The server watches `plugins/` and reloads the ledger after a change, so a plugin installed by the command, by
Settings or by MulmoTerminal is offered from the next message, in every role, without restarting MulmoClaude. A turn
already running keeps the tools it started with. A plugin loaded once is not set up again on reload unless its
package file changed.

#### A stale sandbox image is rebuilt in the background (#3728, #3745)

When the sandbox image is older than 30 days and npm's latest Claude Code is newer than the one inside it, the
server starts on the current image and rebuilds it under the same tag in the background; the next turn uses the new
image. Offline, nothing is rebuilt and the stale warning still fires.

### Changed

#### The Markdown, HTML, Form, MulmoScript and collection views follow the host's theme (#3751, #3752, #3754, #3755, #3756, #3757)

Each colour these views draw reads a host theme variable (`--bg-panel`, `--text`, `--accent`, …) and falls back to
the colour it had, so MulmoClaude, which defines none of them, looks exactly as before. A host that does define
them (MulmoTerminal's light and dark themes) gets the views in its own colours. Pages, slides and custom views keep
their own backgrounds. The role table is [`plans/feat-plugin-views-follow-host-theme.md`](../plans/feat-plugin-views-follow-host-theme.md).

### Fixed

#### Two writers no longer undo each other's plugin installs (#3703, #3741)

Every edit of `plugins/plugins.json` — by the launcher command, Settings or MulmoTerminal — now holds a lock file and
re-reads the ledger under it, so a plugin installed or removed by another writer in between is no longer silently
reverted (`@mulmoclaude/core@7.8.0`).

## [2.16.0] - 2026-12-01

**`npx mulmoclaude` starts the server as JavaScript with plain node — no more transpiling on every start.**

Ships `@mulmoclaude/accounting-plugin@6.1.0`, `@mulmoclaude/chart-plugin@6.0.2`, `@mulmoclaude/collection-plugin@7.2.0`, `@mulmoclaude/common@1.6.0`, `@mulmoclaude/core@7.5.0`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@6.0.2`, `@mulmoclaude/html-plugin@7.0.2`, `@mulmoclaude/markdown-plugin@7.0.2`, `@mulmoclaude/markdown-utils@3.0.4`, `@mulmoclaude/mulmoscript-plugin@7.0.2`, `@mulmoclaude/spotify-plugin@2.0.4`, `@mulmoclaude/x-plugin@1.0.5`.

### Changed

#### `npx mulmoclaude` runs the server as JS with plain node (#3694, #3697, #3700, #3701)

The launcher used to ship `server/` and `src/` as TypeScript and start them through `tsx`, which transpiled the
server on every start. Packing now transpiles them to JS in place, and the launcher starts `server/index.js` (and
`mulmoclaude token`'s CLI) with plain `node`. The MCP broker bundle is rebuilt on every pack, since its source
fallback is no longer in the package.

A runtime plugin whose `dist/index.js` only loaded because `tsx` guessed an extension now fails to load under
`npx mulmoclaude`; [`docs/plugin-runtime.md`](plugin-runtime.md) states what plain `node` needs. If the server dies
from a signal, the launcher exits with `128` plus the signal number, as it did under `tsx`.

Packing fails on any relative import reachable from the launcher that plain node could not load: a missing file, a
wrong-case path, a JSON import, a target outside the package, or a relative specifier built at run time. Every module
reference is read from TypeScript's syntax tree, including those behind a lazy `import()`. `esbuild` is now a declared
devDependency.

### Added

#### Installing a runtime plugin is shared through `@mulmoclaude/core/runtime-plugins` (#3690)

`installRuntimePlugin` installs a plugin from npm (`<name>[@<exact version or dist-tag>]`, tarball checked against the
registry's integrity) or from a GitHub release (`github:<owner>/<repo>[#<tag>]`, its one `.tgz` asset) into the
workspace ledger, after the host's own confirmation; `uninstallRuntimePlugin` takes an entry out. Ledger entries gain an
optional `source`. No plugin code runs at install. MulmoClaude has no install command yet; MulmoTerminal's uses this.

#### The runtime-plugin ledger and loader are shared through `@mulmoclaude/core/runtime-plugins` (#3690)

Reading `plugins/plugins.json`, extracting each plugin's tgz and loading it now live in core, so MulmoTerminal,
which opens the same workspace, loads an installed plugin with the same code. Nothing changes for a MulmoClaude user.

#### A host can bind one card's collection or accounting requests to another server (#3688, #3689)

`provideCollectionUi(() => binding)` and `provideAccountingHost({ apiCall, subscribe, projectScope })` put a host's
own binding around one card's component tree, so its requests and subscriptions go to another server while every
other surface keeps the global ones. A card's own project scope is applied on top of that binding, and a card that
names no project never borrows the global host's. Nothing provided, nothing changes — MulmoClaude does not use them;
MulmoTerminal does, to show a remote machine's cards.

## [2.15.1] - 2026-11-27

**Windows finds a natively installed Claude Code; copying a code block no longer adds a blank line.**

Ships `@mulmoclaude/accounting-plugin@6.0.2`, `@mulmoclaude/chart-plugin@6.0.2`, `@mulmoclaude/collection-plugin@7.1.1`, `@mulmoclaude/common@1.6.0`, `@mulmoclaude/core@7.3.1`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@6.0.2`, `@mulmoclaude/html-plugin@7.0.2`, `@mulmoclaude/markdown-plugin@7.0.2`, `@mulmoclaude/markdown-utils@3.0.4`, `@mulmoclaude/mulmoscript-plugin@7.0.2`, `@mulmoclaude/spotify-plugin@2.0.4`, `@mulmoclaude/x-plugin@1.0.5`.

### Fixed

#### Windows: `claude.exe` from the native installer or WinGet (#3681, #3686)

The launcher's start-up check passed, but every chat then failed with `claude CLI binary not found`, because the
server only looked for `claude.exe` inside an npm / Yarn / pnpm global install. It now asks `where claude` and uses a
`claude.exe` found on PATH as-is, in the same PATH order the start-up check resolves, and falls back to the native
installer's `%USERPROFILE%\.local\bin\claude.exe`. With both a native and an npm install, whichever comes first on
PATH is used — the one `claude --version` runs — so such a host can switch to the native binary.

#### Code-block copy keeps the author's lines (#3682)

With `marked` 18.2.1 and later, a fenced block that ends in a blank line keeps that line's terminator, so the copy
button pasted a trailing newline nobody wrote. Both block styles now drop exactly one terminator.

## [2.15.0] - 2026-11-21

**Collections can hide the built-in Calendar and Kanban toggles.**

Ships `@mulmoclaude/accounting-plugin@6.0.1`, `@mulmoclaude/chart-plugin@6.0.1`, `@mulmoclaude/collection-plugin@7.1.0`, `@mulmoclaude/common@1.6.0`, `@mulmoclaude/core@7.3.0`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@6.0.1`, `@mulmoclaude/html-plugin@7.0.1`, `@mulmoclaude/markdown-plugin@7.0.1`, `@mulmoclaude/markdown-utils@3.0.3`, `@mulmoclaude/mulmoscript-plugin@7.0.1`, `@mulmoclaude/spotify-plugin@2.0.4`, `@mulmoclaude/x-plugin@1.0.5`.

### Added

#### Hide the built-in Calendar / Kanban toggles (#3677)

A collection's `schema.json` can set `"builtinViews": { "calendar": false, "kanban": false }` to withhold either
built-in view toggle — for collections read mainly through custom views. The `date` / `enum` fields keep their picker,
dropdown and validation; hiding Kanban keeps the calendar's enum colouring; a collection last opened in a hidden view
opens as the table. Leaving the key out changes nothing, and a misspelt key is rejected rather than ignored.

## [2.14.0] - 2026-11-18

**Solid models for parts that are made; extra flags for the local Whisper server; links and memory stay inside the
workspace.**

Ships `@mulmoclaude/accounting-plugin@6.0.1`, `@mulmoclaude/chart-plugin@6.0.1`, `@mulmoclaude/collection-plugin@7.0.1`, `@mulmoclaude/common@1.6.0`, `@mulmoclaude/core@7.2.1`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@6.0.1`, `@mulmoclaude/html-plugin@7.0.1`, `@mulmoclaude/markdown-plugin@7.0.1`, `@mulmoclaude/markdown-utils@3.0.3`, `@mulmoclaude/mulmoscript-plugin@7.0.1`, `@mulmoclaude/spotify-plugin@2.0.4`, `@mulmoclaude/x-plugin@1.0.5`.

### Added

#### Solid models with `presentBrep` (#3665)

The Artist role gains `presentBrep`, from `@gui-chat-plugin/brep`, beside `presentShapeScript`. The agent writes a
[replicad](https://replicad.xyz) script; the server builds it with the OpenCascade kernel, checks the result, and saves
the script, a STEP file, an STL and a sheet of line drawings under `artifacts/brep/`. The card shows the model in 3D
with the check report and a download button for each file. Because the script runs in the server's process, the tool
is offered only to an agent running unsandboxed on this machine, and `POST /api/brep` refuses client tokens.

#### Extra flags for the local Whisper server (#3671)

Voice input can insert phrases nobody said — 「ご視聴ありがとうございました」 and the like — which Whisper invents for
silent or noisy audio. Setting `WHISPER_SERVER_EXTRA_ARGS` passes extra flags to `whisper-server`, for example
`--vad --vad-model <path>` to turn on its own voice detection. Paths with spaces go in a JSON array. Flags MulmoClaude
sets itself (model, host, port and the other server options) cannot be overridden: a value naming one is ignored as a
whole, with a warning in the log. Leaving the variable unset changes nothing.

### Fixed

#### Memory is read only from inside the workspace (#3573)

The agent's system prompt lists memory from `conversations/memory/` on every turn, and it read whatever that folder, a
type folder or a memory file pointed to, so a symlink to something elsewhere on the computer handed its headings (or,
in the older per-entry layout, its whole text) to the agent — including a sandboxed one. Only regular files inside the
workspace are read now, and the startup migration of the older `conversations/memory.md` no longer copies one that
leads outside into memory, nor does the journal send it to the summariser; a link to a file inside the workspace keeps working. A named pipe in the memory folder no
longer hangs the turn.

#### Links inside the workspace are no longer refused for their letter case (#3573)

On a case-insensitive disk (macOS, Windows), a symlink inside the workspace whose target was written with different
letter case than the folder on disk — `repo/notes` for a folder named `Repo/notes` — was treated as leading outside, so
the file explorer refused files under it. A workspace at the root of a drive was refused the same way. The shared
containment check now compares the on-disk spelling as a second look; anything that really leads outside is still
refused. The same holds for collection data, preset skill sync, plugin and shape-export paths, which had their own
copy of the check.

## [2.13.0] - 2026-11-17

**Node.js 24.15+ or 26+ is required and firebase 13 is in; plugin results without a message reach the agent; the wiki
stays inside the workspace.**

Ships `@mulmoclaude/accounting-plugin@6.0.0`, `@mulmoclaude/chart-plugin@6.0.0`, `@mulmoclaude/collection-plugin@7.0.0`, `@mulmoclaude/common@1.6.0`, `@mulmoclaude/core@7.1.0`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@6.0.0`, `@mulmoclaude/html-plugin@7.0.0`, `@mulmoclaude/markdown-plugin@7.0.0`, `@mulmoclaude/markdown-utils@3.0.2`, `@mulmoclaude/mulmoscript-plugin@7.0.0`, `@mulmoclaude/spotify-plugin@2.0.3`, `@mulmoclaude/x-plugin@1.0.4`.

### Changed

#### Node.js 22 is no longer supported (#3650)

MulmoClaude now requires Node.js 24.15+ or 26+ (`engines`, the launcher preflight and CI all moved together).
firebase 13 requires Node.js 24.12 or later.

#### firebase 13 (#3649)

`firebase` 13 (was 12). `@mulmoclaude/core` 7.0.0 requires it, and the seven plugins that peer on core take a major
bump to accept core 7.

### Fixed

#### Google tool results reach the agent (#3660)

A plugin result with neither `message` nor `instructions` and no card `data` reached the agent as just `Done`, so the
Google tool's calendar events, mail and files never got to the LLM. Such a result is now passed on as JSON. Results
with a message, or with a card, are unchanged.

#### The agent's system prompt reads the wiki summary and memory file only from inside the workspace (#3573)

The wiki summary (`data/wiki/summary.md`) and the older single-file memory were read into the agent's system prompt
wherever `data/wiki` or those files pointed, so a symlink to a file elsewhere on the computer handed its contents to the
agent — including a sandboxed one. Only regular files inside the workspace are read now; a wiki that leads outside counts
as no wiki. A summary that is a folder or unreadable no longer breaks building the prompt.

#### The wiki view shows only what is inside the workspace (#3573)

The wiki view, graph and lint report read `data/wiki/index.md`, `log.md` and the pages wherever `data/wiki`,
`data/wiki/pages` or those files pointed, so replacing any of them with a symlink to something elsewhere on the computer
showed its `.md` files in the wiki. Anything that leads out of the workspace now reads as missing. A link to a folder or
file inside the workspace keeps working.

#### Wiki pages are saved only inside the workspace (#3573)

Saving a wiki page — from the editor, the file explorer, a restore from history, or the session backlinks — wrote
wherever `data/wiki` or `data/wiki/pages` pointed, so replacing either folder with a symlink to a folder elsewhere on
the computer wrote the page there. The save now checks that the file it writes sits inside the workspace, so a wiki
folder that leads outside makes the save fail with an error instead, as creating a new page already did. A link to a
folder inside the workspace keeps working.

#### Wiki edit history stays inside the workspace (#3573)

Recording, listing, reading and pruning a wiki page's edit history followed `data/wiki` or `data/wiki/.history` when
either was a symlink to a folder elsewhere on the computer: a save wrote its history there, the history view showed
files from there, and pruning old entries could delete files there. History that leads outside the workspace is now
refused when recording and shown as empty when reading. A link to a folder inside the workspace keeps working.

#### A wiki page that links out of the workspace is no longer copied into its history (#3573)

When the agent's write hook recorded a page's history, and when a save read the page it was about to replace, a page
file that was a symlink to a file elsewhere on the computer — or sat under a wiki folder linked elsewhere — was read
through the link: the hook stored that file's contents in the page's history, and a save carried its frontmatter into
the new page. Such a page now reads as missing in both places. A link to a file inside the workspace keeps working.

## [2.12.0] - 2026-11-07

**Client tokens can be narrowed to reads or to some collections and are listed in Settings; file writes need the bearer
token, and the owner token is no longer handed out through a tunnel; large collections load faster.**

Ships `@mulmoclaude/accounting-plugin@5.0.0`, `@mulmoclaude/chart-plugin@5.0.0`, `@mulmoclaude/collection-plugin@6.0.0`, `@mulmoclaude/common@1.6.0`, `@mulmoclaude/core@6.0.1`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@5.0.0`, `@mulmoclaude/html-plugin@6.0.0`, `@mulmoclaude/markdown-plugin@6.0.0`, `@mulmoclaude/markdown-utils@3.0.2`, `@mulmoclaude/mulmoscript-plugin@6.0.0`, `@mulmoclaude/spotify-plugin@2.0.3`, `@mulmoclaude/x-plugin@1.0.4`.

### Added

#### Client tokens in Settings (#3637)

**Settings → API tokens** lists the client tokens issued with `mulmoclaude token add`: their scopes, when each was
created and when it was last used, to the minute. A token can be revoked from there, with the same effect as
`mulmoclaude token revoke`. Issuing stays on the CLI, so a token's value never passes through the browser. Last-used
times are kept in `~/.mulmoclaude/client-tokens-usage.json`, written in batches rather than on every request.

#### Client tokens can be limited to reads, or to some collections (#3636)

`mulmoclaude token add <name> --scope read` issues a token that may only `GET` / `HEAD`; `--scope collection:<slug>`
(repeatable) limits it to those collections' API, with `GET /api/collections` listing only them. The two combine. A
`read` token is refused (403) on every write; a `collection:` token is refused on every path outside its collections,
the collection ontology included. Any scoped token cannot open `/ws/pubsub` or `/ws/chat`. Without `--scope` a token is `full`, as before. `GET /api/files/*` needs no token at all, so a scope does not
stop a file read. A server older than this one ignores a scoped token rather than granting it more.

### Changed

#### Large collections load faster (#3640)

Reading a whole collection (queries, item lists, every view's full load) used to read its record files one at a
time. It now reads them in parallel, a bounded number at once, in the same order and with the same checks: symlinked
records and files outside the workspace are still refused, and each skipped file is still logged. The shared helper
is `mapWithConcurrency` in `@mulmoclaude/common@1.6.0`; every declared `@mulmoclaude/common` range moves to `^1.6.0`.

#### ShapeScript 8.2.3 (#3643)

`@gui-chat-plugin/shapescript` moves to `^8.2.3`, which brings `three` 0.187.

### Fixed

#### `npx mulmoclaude` waits for a slow server instead of giving up silently (#3623, PR #3634)

The launcher used to poll the server for a fixed window and then stop without a word, so a boot that outlasted it
(typically Windows with the Docker sandbox building its image) showed no ready banner and opened no browser. It now
waits for as long as the server process lives, and after a while prints one notice naming the URL to open by hand.

#### Session-history rows are proper buttons (#3629, PR #3632)

A session row's open, bookmark and menu controls are now sibling buttons instead of controls nested inside a
`role="button"` card, so each is reachable by keyboard and announced correctly; the bookmark icon reports its state.
Clicking anywhere on the card still opens the session.

### Security

#### File writes need the bearer token (#3628)

`/api/files/*` was exempt from bearer auth so that `<img src="/api/files/raw?…">` works, but the exemption also covered
the routes that write workspace files or start an OS handler. `POST /api/files/create`, `POST /api/files/upload`,
`PUT /api/files/content`, `POST /api/files/open` and `POST /api/files/reveal` now need the token like every other
`/api/*` call; only `GET` / `HEAD` under `/api/files/` stays exempt. The web UI already sent the token. A script that
wrote files through these routes without one now gets 401.

#### The page no longer hands the owner token through a tunnel or proxy (#3627)

`GET /` embeds the API's owner token only when the page is loaded directly from `localhost` (or `127.0.0.1` / `[::1]`) on
this machine. A load through a tunnel or reverse proxy — a public `Host`, or any `X-Forwarded-*` / `Forwarded` /
`Via`-style header — gets a page without it, so putting MulmoClaude behind ngrok, cloudflared or similar no longer gives
the token to anyone who can reach that address. The web UI therefore does not work through such a proxy; use the remote
host for a phone. The dev server applies the same rule. A process on the same machine can still read the token.

## [2.11.0] - 2026-11-06

**Each bridge or script can hold its own named token, revocable on its own; host environment variables can reach the
Docker sandbox by name; custom views get a collection's enum choices; and a session's role icon toggles its bookmark.**

Ships `@mulmoclaude/accounting-plugin@5.0.0`, `@mulmoclaude/chart-plugin@5.0.0`, `@mulmoclaude/collection-plugin@6.0.0`, `@mulmoclaude/common@1.5.0`, `@mulmoclaude/core@6.0.0`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@5.0.0`, `@mulmoclaude/html-plugin@6.0.0`, `@mulmoclaude/markdown-plugin@6.0.0`, `@mulmoclaude/markdown-utils@3.0.2`, `@mulmoclaude/mulmoscript-plugin@6.0.0`, `@mulmoclaude/spotify-plugin@2.0.3`, `@mulmoclaude/x-plugin@1.0.4`.

### Added

#### Named client tokens (#3618)

`mulmoclaude token add <name>` issues a bearer token for one bridge or script, `token list` shows them and `token revoke <name>` revokes one without restarting the server or touching the others. Client tokens are accepted on `/api/*`, `/ws/pubsub` and `/ws/chat` (`/ws/chat` through `authorizeToken`, new in `@mulmobridge/chat-service@2.1.0`), refused on settings, secrets, agent-starting actions and other host-management APIs, and stored as hashes in `~/.mulmoclaude/client-tokens.json`. Open sockets using a revoked token are closed within seconds. Nothing changes unless a token is issued. Ships `@mulmobridge/chat-service@2.1.0`.

#### Environment variables for the Docker sandbox (#3617)

`SANDBOX_ENV=NAME1,NAME2` passes host environment variables into the sandbox by name, and `SANDBOX_ENV_FILE=<path>`
passes a docker-style env file. Values never appear in the docker command line; the file's checked lines reach docker
through a pipe, never a copy on disk (not supported on Windows hosts yet), and a file inside the workspace or any other directory the sandbox mounts is refused. The variables
the sandbox and its entrypoint use cannot be overridden. See `docs/sandbox-credentials.md`.

#### Custom views receive a collection's enum choices (#2169, PR #3625)

A custom view (`views/*.html`) now finds every top-level `enum` field of its collection in
`window.__MC_VIEW.fields` (`{ status: { type: "enum", values: [...] } }`), so a dropdown, filter or kanban column can
follow `schema.json` instead of a hard-coded list. It is always present (`{}` when there are none), and existing views
are unaffected. `ref` choices are not covered yet. Ships in `@mulmoclaude/core@6.0.0` and
`@mulmoclaude/collection-plugin@6.0.0`.

#### Clicking a session's role icon toggles its bookmark (#1685, PR #3624)

In the session history, clicking a row's role icon bookmarks or unbookmarks that session instead of opening it; the rest
of the row still opens it. Keyboard and screen-reader users keep the `…` menu item.

### Changed

#### `@mulmoclaude/core/remote-host` loads without `firebase` — breaking, core 6.0.0 (#3266)

`commandsCollection` and `hostDoc` are no longer exported from `@mulmoclaude/core/remote-host`; import them from
`@mulmoclaude/core/remote-host/server`. The `./remote-host` entry now loads with the optional `firebase` peer absent, as
a browser-safe entry should. Nothing in MulmoClaude or MulmoTerminal imported the two helpers from the old path.

The seven plugins that take core as a peer (`accounting`, `chart`, `collection`, `google`, `html`, `markdown`,
`mulmoscript`) move their peer range to `^6.0.0` and therefore take a major version each; their own APIs are unchanged.

## [2.10.0] - 2026-10-26

**A file the workspace has been made to point outside of is no longer read or written: the file explorer, artifact
pages, image and attachment stores, PDF export, HTML sharing and runtime-plugin files all use the file they checked.
And a `presentHtml` page written to hand decisions back can send them without the confirmation bar.**

### Added

#### A page written to hand decisions back can send without the confirmation bar (#3591, PR #3592)

`presentHtml` takes `submit: "direct"` for a page written with `html` (never one opened by `path`). Its posts then reach
the conversation without the confirmation bar, as long as each one carries the key the host puts in the page's own URL
(`#mulmo-submit-key=…`), and at most once every few seconds across all cards; anything else still goes to the bar. A
page the direct page navigates to — by a link, even one that posts while it loads — has no key, and a result pointing
outside `artifacts/html/` or loading a different URL is never direct. When the host cannot take the text, it now stays
in the bar with the reason instead of disappearing, on every page. Shipped in `@mulmoclaude/html-plugin@5.2.0`.
MulmoClaude runs `presentHtml` with its own executor, so its pages keep the confirmation bar.

### Fixed

#### A plugin file path starting with a drive letter is refused as absolute

A runtime plugin's file call with a Windows absolute path (`C:\…`, `c:file`) used to be taken as a folder named `C:`
under the plugin's scope; it is now refused like `/…` and `../…`. Nothing outside the scope was reachable before either.

#### Artifact images, HTML pages and SVGs are served only from inside the workspace (#3573)

`/artifacts/images`, `/artifacts/html` and `/artifacts/svg` took their own folder's real location as the boundary, so
replacing that folder — or `artifacts/` — with a symlink to a folder elsewhere on the computer served its images, pages
and SVGs. Each request now checks that the folder still sits inside the workspace and serves the file it opened, so a
folder or file swapped for a link mid-request is not followed either. A dotfile under `/artifacts/images` now answers
404 instead of 403. Video and audio seeking (Range requests) and browser caching keep working.

#### Image and attachment stores read and write only inside the workspace (#3573)

Generated, drawn and edited images (`artifacts/images/`) and chat attachments (`data/attachments/`) took their folder's
real location as the boundary, so replacing that folder — or the folder above it — with a symlink to a folder elsewhere
on the computer let image editing and chat attachments read files there, and let saves and uploads write into it. Each
read and write now checks that the folder still sits inside the workspace and goes through the file it verified; a
store folder that leads outside makes the upload or save fail with an error instead.

#### Photo location sidecars are read and written only inside the workspace (#3573)

The location record saved next to a photo's EXIF (`data/locations/`) was written wherever that folder pointed, so a
`data/locations` replaced by a symlink wrote it elsewhere on the computer, and the photo-locations list read whatever
records sat there. The capture now reads the photo through the attachment store and writes the record through the
same checked write as attachments; the list only reads records inside the workspace, and skips links out. A records
folder that leads outside is treated as empty.

#### PDF export, HTML sharing and phone thumbnails read only regular files inside the workspace (#3573)

Embedding images into a PDF or a shared markdown zip, packing an HTML page into a zip, and making thumbnails for the
phone's custom views now read the file they checked, so a file swapped for a link mid-read is not followed. A named
pipe given an image name is skipped. Before, it stopped the whole server during a PDF export and left an HTML share
waiting forever.

#### The file explorer reads only the file it checked (#3573)

Opening a file in the file explorer, and the raw view that plays media and shows images and PDFs, checked the path and
then opened it again by name, so a file or folder swapped for a link to somewhere else on the computer in between was
read from there. Both now read the file they checked, in the workspace and in reference directories. A file replaced
in that moment answers "not found".

#### Saving a file in the file explorer writes only inside the workspace (#3573)

Saving an edited file checked its path and then wrote it by name, so a folder on the path swapped for a link to
somewhere else on the computer in between had the save land there. The save now writes only into the folder it
checked, and fails if that folder was swapped. Wiki pages are not covered yet.

#### New files and dropped files get their content only inside the workspace (#3573)

Making a new file in the file explorer, and dropping a file onto it, checked the path and then created the file by
name, so a folder swapped for a link to somewhere else on the computer in between had the file created there. Both
now write the file's content only into the folder they checked, and fail if that folder was swapped; the swapped-in
folder can be left holding an empty file. This includes a new wiki page; saving over an existing wiki page is not
covered yet. Ships in `@mulmoclaude/core@5.14.0`.

#### Runtime plugins' files are served only from the plugin's own folder (#3573)

A plugin installed into the workspace keeps its files in `plugins/.cache/`. Replacing that folder with a symlink to a
folder elsewhere on the computer made MulmoClaude serve that folder's files under the plugin's address, which needs no
token. The plugin's folder must now sit inside the workspace, and each file is read from the one it checked. A folder
asked for as a file now answers 404 instead of 500.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.6.2`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.5.0`, `@mulmoclaude/core@5.14.0`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.2.0`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.2`, `@mulmoclaude/mulmoscript-plugin@5.5.0`, `@mulmoclaude/spotify-plugin@2.0.3`, `@mulmoclaude/x-plugin@1.0.4`.

## [2.9.0] - 2026-10-22

**Charts can be drawn from a spreadsheet range, a `presentHtml` page can hand the user's decisions back to the
conversation, and plugin file contents stay in their folder even when a path is swapped mid-request.**

### Fixed

#### A map drawn from a spreadsheet range is coloured by its values (#3576, PR #3577)

A map whose values come from a sheet range (`source`, as the `map of regions` recipe writes it) painted every region
with no row in the series colour, which on a value scale reads as the largest: regions with no data looked busiest and
the real values pale. The chart plugin now gives such a map its rows as region and value pairs, so regions with no data
stay empty, on the light and the dark theme. Only the row layout a sheet range produces is rewritten; any other dataset
is drawn by ECharts as before.

#### 3D charts' axis labels read on the dark theme (#3578, PR #3579)

On the dark theme, a 3D chart's tick labels, categories and axis names were drawn in dark grey and barely showed, while
its split lines stood out. The chart plugin now draws dark with a theme of its own — ECharts' dark theme plus light
colours for 3D axes — so they read, and colours the chart sets itself still win.

#### Word cloud words are coloured again (#3588, PR #3589)

Since word clouds have been drawn by `@modernized/echarts-wordcloud` (4.6.0), every word was one colour — light grey on
the dark theme. Each word takes the palette's next colour again, in the order it did before: the chart's own `color`
list if it sets one, ECharts' default palette otherwise. A colour the chart gives a word, or the whole word cloud, is
kept.

#### Plugin file contents stay inside their folder even when a path is swapped mid-request (#3573)

The symlink check added in 2.8.1 looked at a path and then used it, so a folder swapped for a link in between could
still be followed. Reading a plugin or artifact file now opens it first and then confirms the opened file is the one
inside the folder; writing confirms the staging file is inside the folder before any byte goes in, so a swap cannot steer
it outside unless the swapper could already write there. A scope folder that is itself
replaced by a symlink — `artifacts/`, or a plugin's data or config folder pointed elsewhere — is now refused instead of
being followed. Checking whether a file exists, listing a folder and deleting a file still check first and then
act — what each can still expose is listed in `plans/fix-3573-verified-open.md`.

### Added

#### Charts drawn from a spreadsheet range (#3512)

A `presentChart` chart can name a saved spreadsheet range (`source: { spreadsheet, range }`, or several in `sources`)
instead of carrying its numbers, as it already could in MulmoTerminal. The range is calculated by the spreadsheet's own
engine, so the chart shows what the sheet shows, formulas included, and an open chart redraws when the sheet is edited.
The workbook may be named by the path the spreadsheet tool reported, by its full path, or by its path inside the
sandbox. A path outside the workspace's spreadsheets is refused with the reason.

#### A `presentHtml` page can hand the user's decisions back to the conversation (#3581, PR #3583)

A page shown with `presentHtml` can post `{ type: "mulmo-html-submit", text }` to its parent — for example from a
"Send" button on a plan where the user picked between mockups. The text is not sent straight away: it appears in a
bar above the page, where the user can edit or discard it, and it becomes their next message only when they press
Send there, since a click inside an LLM-authored page cannot be told from a scripted one. Only the page's own frame is
heard, text over 20,000 characters is refused rather than cut, and reloading the page drops a decision that was waiting.
The tool's description tells the agent how to add such a button. Shipped in `@mulmoclaude/html-plugin@5.1.0`.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.6.2`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.5.0`, `@mulmoclaude/core@5.13.0`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.1.0`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.2`, `@mulmoclaude/mulmoscript-plugin@5.5.0`, `@mulmoclaude/spotify-plugin@2.0.3`, `@mulmoclaude/x-plugin@1.0.4`.

## [2.8.1] - 2026-10-22

**Plugin file access can no longer follow a symlink out of its folder, and LINE groups and rooms become one
conversation.**

### Added

#### LINE: groups and rooms are one conversation, answered when the bot is mentioned (#3567, PR #3569)

A LINE bot invited to a group or a multi-person room now keeps one session for the whole group and posts its replies
there; `/reset`, `/role` and the other commands apply to the group's session. By default it answers only messages that
mention it, and the mention is removed from the text it passes on; `LINE_BRIDGE_GROUP_REQUIRE_MENTION=0` answers every
message. One-on-one chats are unchanged. Before this, a group message was answered in the sender's one-on-one chat and
joined their personal session. Shipped in `@mulmobridge/line@1.3.0`; the bridge reaches users by upgrading it, not
through a `mulmoclaude` release.

### Fixed

#### Plugin file access cannot follow a symlink out of its folder (#3564, PR #3570)

The files that plugins and their host routes read and write — `artifacts/` (charts, HTML, ShapeScript, MulmoScript,
spreadsheets, runtime plugins' `files.artifacts`) and each runtime plugin's own data and config folders — were checked
against `..` only, so a symlink placed inside could read or write outside. Every one of them now checks the real
location: a read through such a link reads as a missing file, a write is refused, and deleting a link removes the link
rather than its target. A symlinked workspace folder itself keeps working.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.6.0`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.5.0`, `@mulmoclaude/core@5.12.1`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.2`, `@mulmoclaude/mulmoscript-plugin@5.5.0`, `@mulmoclaude/spotify-plugin@2.0.3`, `@mulmoclaude/x-plugin@1.0.4`.

## [2.8.0] - 2026-10-22

**The spreadsheet is the shared `@gui-chat-plugin/spreadsheet` package, word clouds are drawn by
`@modernized/echarts-wordcloud`, and Telegram no longer sends a streamed reply twice.**

### Changed

#### The spreadsheet is the shared `@gui-chat-plugin/spreadsheet` package (#3497, PR #3498)

The spreadsheet that was built into MulmoClaude is replaced by `@gui-chat-plugin/spreadsheet@^4.3.0`, the package
MulmoTerminal also uses. Workbooks are saved where and as before (`artifacts/spreadsheets/…json`), and existing ones open
unchanged. The agent's spreadsheet help now lists exactly the functions the package registers — including the dynamic
arrays, `LET` / `LAMBDA`, `GROUPBY` / `PIVOTBY`, regression, forecasting and statistics added since — and a test keeps
that list in step with the package. The help also says that a workbook may define its own functions.

#### Word clouds are drawn by `@modernized/echarts-wordcloud` (#3560, PR #3563)

The chart plugin no longer lays word clouds out itself: the browser loads `@modernized/echarts-wordcloud@^4.0.1` and
draws them with it, and the series accepts its `shape` (circle, cardioid, diamond, square, triangle, pentagon, star).
The server saves a word cloud after checking only its formats, without a trial draw, and a word cloud exports to PNG but
no longer to SVG. 4.0.1 of the extension stops a layout when its chart is disposed or redrawn
(modernized-js/echarts-wordcloud#24).

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.6.0`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.5.0`, `@mulmoclaude/core@5.12.1`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.2`, `@mulmoclaude/mulmoscript-plugin@5.5.0`, `@mulmoclaude/spotify-plugin@2.0.3`, `@mulmoclaude/x-plugin@1.0.4`.

### Fixed

#### Telegram: a streamed reply arrives once, and an error after it is shown (#3548, PR #3561, #3562)

A reply that streamed into Telegram could also arrive a second time as a new message, because the bridge did not wait
for its first send before deciding there was nothing to edit. If MulmoClaude failed after part of the reply had
streamed, the error was never shown; it now arrives as its own message under the partial text. A request that threw
also left its edit timer running. The bridge reaches users by upgrading it, not through a `mulmoclaude` release.

Ships `@mulmobridge/telegram@1.3.1`.

## [2.7.0] - 2026-10-21

**Charts read straight from a spreadsheet range and redraw when it changes, say why they could not be drawn, and gain
statistics, formats, maps, 3D, word clouds, a dark appearance and SVG / CSV export.**

### Highlights

#### Charts draw from a spreadsheet range (#3507, #3518, PR #3508, #3514, #3532)

A `presentChart` chart can point at a saved spreadsheet range (`source: { spreadsheet, range }`) instead of carrying
its numbers, and an open chart redraws when the sheet changes. A cross table (`layout: "matrix"`), a long table split
into one series per group (`groupBy`) and several ranges at once (`sources: [...]`) can be drawn as well.

#### Charts say why they could not be drawn (#3519, PR #3529)

`presentChart` draws every chart once on the server before saving. If one cannot be drawn, nothing is saved and the
reply names the chart and the reason, so the agent fixes the option and tries again. A chart that still fails in the
browser shows the reason on its card instead of a blank canvas.

#### Statistics, formats and recipes (#3516, #3517, #3523, PR #3525, #3527, #3530, #3531)

Fitted curves, histograms, k-means clustering that gives the same groups every time, and a boxplot per column are
computed from the sheet's rows and recompute when it changes. Numbers, percentages, currencies and dates are formatted
by a format object instead of a function. The tool description now carries recipes for the common analyst charts
(Pareto, waterfall, dual axis, heatmap, candlestick, sankey and more).

#### Maps, 3D and word clouds (#3522, #3549, PR #3535, #3555)

World and Japan maps (also with Japanese region names) and 3D charts load only when a chart needs them. A chart can be
`type: "wordCloud"`: each word is sized by its value, from `series.data` or from a sheet range. The chart plugin lays
the words out itself, so the cloud draws on the server's trial draw and exports to SVG like any other chart; words that
do not fit are left out, and words in Japanese, Chinese or Korean stay level.

#### Layout, dark appearance and exports (#3511, #3520, #3521, #3551, PR #3513, #3533, #3534, #3552)

A chart sets its own height, and `columns` lays cards side by side, with fewer per row in a narrow host. A chart redraws
when its card changes width. Cards follow a host's dark appearance, and each chart exports to SVG and CSV as well as
PNG.

#### Discord, LINE and Telegram show that the bot is working (#3536, #3541, PR #3538, #3544, #3545, #3547)

While the agent prepares a reply, the Discord bridge shows "typing…", the LINE bridge shows its loading animation
(one-on-one chats only; LINE refuses it in groups and rooms) and the Telegram bridge shows "typing…". The indicator is
refreshed until the reply is ready and is fully down before the reply is posted, so it does not reappear on an answered
message. A failed indicator request is logged as a warning and never holds the reply back. The lifecycle lives once in
`@mulmobridge/client` (`replyAfterProcessingIndicator`). The bridges are separate packages and reach users by upgrading
the bridge: `@mulmobridge/client@1.5.0`, `@mulmobridge/discord@1.4.1`, `@mulmobridge/line@1.2.0`,
`@mulmobridge/telegram@1.3.0`.

### Under the hood

#### Remote host: a host can tell its machines apart (PR #3506)

`@mulmoclaude/core/remote-host` lets a host write a `machineId` and a `label` into every presence beat (`HostRunnerOptions.machine`), and decide its channel id once signed in (`RemoteHostDeps.resolveHostId`, bounded by a timeout). MulmoTerminal uses this to connect several machines under one account (receptron/mulmoterminal#3092). MulmoClaude passes neither, so its presence and channel are unchanged.

#### Dependencies (PR #3510, #3515, #3539, #3540, #3543)

`kenteiscript` 0.2 (used by `manageKenteiScript`), the `@gui-chat-plugin/*` and `@mulmochat-plugin/quiz` 2.1 releases,
`hono` 4.13.13, `follow-redirects` 1.16.1, `markdown-it` 14.3.3, and `undici` 8 for the Slack bridge.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.5.0`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.5.0`, `@mulmoclaude/core@5.12.0`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.2`, `@mulmoclaude/mulmoscript-plugin@5.5.0`, `@mulmoclaude/spotify-plugin@2.0.3`, `@mulmoclaude/x-plugin@1.0.4`.

## [2.6.0] - 2026-10-18

**The Tutor role can quiz you with a KenteiScript test you answer in your own words, and the spreadsheet help lists every built-in function.**

### Highlights

#### Tutor quizzes with KenteiScript (PR #3494, PR #3495)

The Tutor role gains `manageKenteiScript`, the plugin from the [`kenteiscript`](https://www.npmjs.com/package/kenteiscript)
package: Claude writes a quiz as a small JSON script, you take it in the chat and answer in your own words, and each
answer is graded on the server by TypeSafe JEV, with the results coming back to Claude as your next message. The tool is
offered only when `TYPESAFE_API_KEY` is set; without the key, Tutor quizzes with its existing question flow instead.

### Fixes

#### Spreadsheet: every built-in function is listed in the help, and `LOG10` calculates (#3500, PR #3501)

The spreadsheet help listed only some of the functions the engine provides, so the agent did not know about `SUMIF`, `COUNTIF`, `IFERROR`, `XLOOKUP` and the rest. It now lists all of them by category, and a test fails if the list and the engine drift apart. `LOG10` was listed but evaluated to `#ERROR!` because function names with digits were not recognised; it now calculates. Text inside a string literal that looks like a call (`="x"&"SUM(1,2)"`) is no longer evaluated.

#### Sandbox help no longer names credential flags that do not exist (#3499, PR #3502)

The error-recovery and sandbox help pages told the agent to use sandbox credential CLI flags that the launcher does not
have. Those instructions are gone.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.5.0`, `@mulmoclaude/core@5.11.4`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.2`, `@mulmoclaude/mulmoscript-plugin@5.5.0`, `@mulmoclaude/spotify-plugin@2.0.3`, `@mulmoclaude/x-plugin@1.0.4`.

## [2.5.0] - 2026-10-15

**MulmoScript beats preview in the browser instead of waiting for a rendered PNG, and still beat images render without ffmpeg.**

### Highlights

#### MulmoScript beats preview in the browser (#3472, #3477, PR #3476, #3478, #3479, #3486, #3488)

The MulmoScript view now draws generated beats (`textSlide`, `markdown`, `chart`, `mermaid`, `slide` and plain
`html_tailwind`) in the browser with mulmocast's `beatToHtml`, so a preview no longer waits for a rendered PNG.
Chart and mermaid beats draw as `@mulmocast/deck` figure slides, and slide, chart and mermaid beats load Tailwind.
`html_tailwind` beats with `script` / `elements` / `animation`, and background images and slide branding given as a
URL or base64, also draw in the browser. Beats the browser cannot reproduce (images given as a local `path`, `http:`
URLs, chart / mermaid with a named style, `image` / `movie`) still show the PNG. `@mulmoclaude/mulmoscript-plugin`
5.5.0 needs `mulmocast` 2.22.1+ and `@mulmocast/deck` 2.1+ from the host.

#### Beat images render without ffmpeg (#3475, PR #3490)

Rendering a still beat image (the "generate" button, ↺, and the PDF path's per-beat images) no longer requires ffmpeg.
mulmocast 2.22.1 stopped probing still PNGs with ffprobe, and the plugin now refuses only beats that make or use a
movie (movie images, animated beats, `moviePrompt`, lip sync with `suppressSpeech`, named first/last frame images) when
ffmpeg is missing.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.5.0`, `@mulmoclaude/core@5.11.3`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.2`, `@mulmoclaude/mulmoscript-plugin@5.5.0`, `@mulmoclaude/spotify-plugin@2.0.3`, `@mulmoclaude/x-plugin@1.0.4`.

## [2.4.1] - 2026-10-12

**Memory no longer leaks out of the prompt during or after the format migration, sandbox users see their wiki again, and new workspaces start in the topic memory layout.**

### Highlights

#### Sandbox (Docker) users get their wiki and legacy memory in the prompt again (#3459, PR #3464)

Under the Docker sandbox the system prompt was assembled with the container path (`/home/node/mulmoclaude`) but
read on the host, so `data/wiki/index.md` never "existed": every turn said "No wiki exists yet" and left out the wiki
summary, and atomic-format workspaces lost their legacy `memory.md`. The prompt now reads those files from the host
workspace path and only shows the agent the container path.

#### New workspaces start in the topic memory layout (#3456, PR #3470)

A fresh workspace used to begin in the older atomic layout, so the agent got the atomic write rules while the base
prompt described topic files, and only reached the topic layout after writing entries, restarting and a successful
clustering call. A workspace with no memory to lose now starts directly in `conversations/memory/<type>/`; one that
has any (atomic entries, a real `memory.md`, a staged migration, or anything unreadable) goes through the migration
as before.

### Fixes

#### The daily pass stops writing a `memory.md` nobody reads (#3452, PR #3453)

In topic-format workspaces the journal's fact extractor kept appending to `conversations/memory.md`, which the
prompt no longer reads — and a grown file could re-trigger the old `memory.md` → atomic migration on the next start,
dropping stray `<type>_<slug>.md` files into the topic tree. Both are skipped in topic format now.

#### The journal waits for the start-up memory migrations (#3454, PR #3455)

A journal run (turn end or the hourly task) during the minutes-long start-up memory migrations could append to
`memory.md` mid-migration, so those facts landed in `.backup` or in a file the topic layout never reads. The journal
now waits for the migrations to finish.

#### A failed classification no longer archives `memory.md` (#3457, PR #3465)

The legacy `memory.md` → atomic migration moved the file to `memory.md.backup` even when every classifier call had
failed (usage limit, auth, timeout), so the facts left the prompt and the `.backup` marker blocked every retry. Any
classifier failure now leaves `memory.md` in place for the next start, and the batch stops at the first failure
instead of spending the remaining calls.

#### The atomic → topic switch never drops bullets (#3458, PR #3471)

The switch ran even when the clustered result had lost bullets, and a crash during the migration could leave an empty
or partial staging directory that the next start would swap in — emptying the live memory. A lossy or partially
written cluster is now never staged, and a leftover staging is swapped only when it is complete and accounts for
every entry. The docs and comments that described a manual review step now describe the automatic switch.

#### Leftover `memory.md` bullets move into the topic layout (#3460, PR #3473)

Bullets in a `memory.md` that the old migration will never handle (a short file, or one re-created next to
`memory.md.backup`) were read in the atomic layout but not carried into the topic layout, so they disappeared at the
switch. They are now folded into the topic migration (filed as `fact`).

#### Prompt and help pages describe the current workspace layout (#3461)

The system prompt no longer lists an unused `data/contacts/` address book or calls `data/scheduler/` the home of
scheduled tasks (they live in `config/scheduler/tasks.json`). The `config/helps/index.md` layout map replaces the
pre-#284 root `chat/` / `todos/` / `memory.md` tree, and `config/helps/wiki.md` points wiki distillation at a memory
topic file instead of the legacy `memory.md`. The file explorer now labels `conversations/memory.md` and
`data/scheduler/items.json` (calendar items the app no longer shows or runs, still reachable through `/api/scheduler`) as legacy files (`@mulmoclaude/core` 5.11.3).

#### Billing help pages no longer ask you to Unstar the retired `mc-*` skills (#3463)

Startup already removes copied `mc-*` billing preset skills through the generic retired-preset prune, so the separate
billing-migration step that was meant to remove them and show a one-time "Invoicing moved" notice found nothing to do
and has been deleted. `config/helps/billing-clients-worklog.md` and `config/helps/billing-invoice.md` now say the old
skills are removed at startup (`@mulmoclaude/core` 5.11.3).

### Docs

- The setup guide names its steps 「第N章「題名」」, shows prerequisites in a box (PR #3466), and adds chapter 4, building your own app (PR #3468).

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.5.0`, `@mulmoclaude/core@5.11.3`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.2`, `@mulmoclaude/mulmoscript-plugin@5.3.0`, `@mulmoclaude/spotify-plugin@2.0.3`, `@mulmoclaude/x-plugin@1.0.4`.

## [2.4.0] - 2026-10-11

**Every socket now checks the bearer token, an open page survives a server restart, and Node.js 22.22.2+ / 24.15+ / 26+ is the new minimum.**

### Highlights

#### Audio and video opened from `/api/files/raw` play again (#3437, PR #3440)

A sound or video file opened in its own tab, the way a collection's file link opens it, showed Chrome's player
but never played: the response carried the `sandbox` content-security policy, Chrome's media page re-requested
the file from the resulting `null` origin, and the request was blocked. Audio and video now join PDF outside
the sandbox, with `nosniff` kept; SVG, HTML, text, images and unknown types stay sandboxed.

#### The live-update socket requires the bearer token (#3433, PR #3435)

The `/ws/pubsub` socket.io handshake now presents the same per-startup token every `/api/*` call carries, and the
server refuses a handshake without it. Until now loopback binding was the only thing keeping another local process,
or anything relaying traffic to the port, from subscribing to a session's events as they stream.

#### An open page follows a server restart on its own (#3438, PR #3446)

The bearer token is regenerated at every server start, and a page that stayed open used to be left with the old one:
every send or save failed with a bare `unauthorized`, and only the live-update socket said anything, as a banner with a
Reload button. The page now fetches `index.html` again, which carries the current token, and goes on with it: a refused
call is retried once and the live-update socket reconnects. The banner remains as the last resort, for a page that
cannot fetch a usable token, and it now speaks for calls and live updates alike. The three status banners — backend
offline, remote host offline, and this one — share one component.

#### Spotify playback works for Premium accounts again, and summaries carry each item's URI (#3432, PR #3434, PR #3436)

Every playback control refused Premium accounts with `premium_required`. `/v1/me` stopped returning `product` for
these apps, and the plugin read the missing field as Free. A missing tier now counts as unknown: playback goes
through, and Spotify's own `PREMIUM_REQUIRED` refusal maps to the same message the plugin gave before. Profiles
cached with the fabricated Free are fetched again. The search and listening summaries the agent reads now end each
line with the item's `spotify:` URI, so a hit can be passed straight to `play`; a podcast episode gets none rather
than a wrong track URI (`@mulmoclaude/spotify-plugin` 2.0.3).

#### Node.js 22.22.2+ / 24.15+ / 26+ is the new minimum (PR #3447)

`mulmocast` 2.20 and `which` 7 require `^22.22.2 || ^24.15.0 || >=26.0.0`, so `engines.node` and the launcher's
start-up check now say the same; Node 23 and 25 are refused. The update also brings `jsdom` 30 to the root, which
lets the `jsdom` and `jinglescript` pins in `resolutions` go.

#### The bridge chat socket applies the same bearer rule (#3439, PR #3444)

The `/ws/chat` handshake every `@mulmobridge/*` bridge presents its token to now compares it in constant time,
answers every token refusal with the same generic `unauthorized` as `/api/*` and `/ws/pubsub`, and can no longer be
opened without a token provider. The rule lives once, in `@mulmoclaude/common/token-guard`, and the webhook and
Twilio bridges compare their secrets through the shared helpers too. A bridge on `@mulmobridge/client` 1.4.2
recognises the new message as a token refusal (`@mulmobridge/chat-service` 2.0.0, `@mulmoclaude/common` 1.5.0).

#### The code-copy button works inside a shadow root (#3448, PR #3449)

The copy button on code blocks rendered by `@mulmoclaude/markdown-utils` did nothing inside a Shadow DOM: the
document-level click listener looked the button up from `event.target`, which a shadow root retargets to its host. The
listener now finds the button through `composedPath()`, so a host that mounts views in a shadow root (MulmoTerminal's
canvas) can copy code again, and light-DOM behaviour is unchanged (`@mulmoclaude/markdown-utils` 3.0.2).

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.5.0`, `@mulmoclaude/core@5.11.2`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.2`, `@mulmoclaude/mulmoscript-plugin@5.3.0`, `@mulmoclaude/spotify-plugin@2.0.3`, `@mulmoclaude/x-plugin@1.0.4`.

## [2.3.0] - 2026-10-10

**A form can now show the passage it asks about, with the phrase in question highlighted and the answer fields right under it.**

### Highlights

#### Forms can show the passage they ask about, with the phrase highlighted (#3426, PR #3427)

`presentForm` gains a read-only `excerpt` field: a passage with highlighted phrases, placed right before the
questions about it. Answering review comments no longer means checking the passage on a canvas and answering in a
separate form — each comment's passage and its answer fields sit together, and Submit returns only the answers.
A highlight that does not appear in the passage is refused, so a passage is never shown without its mark
(`@mulmoclaude/form-plugin` 2.2.0).

#### Dependency updates (PR #3419, PR #3428, PR #3430)

`dotenv` 18 in the launcher (none of its removed features were in use), `mulmocast` / `@mulmocast/types` 2.19,
`express` 5.3, and minor / patch updates across the workspaces. `resolutions` now pin `mulmocast` and `jsdom` so
`yarn upgrade-interactive` no longer fails with an `Invariant Violation`.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.4.0`, `@mulmoclaude/core@5.11.2`, `@mulmoclaude/form-plugin@2.2.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.3.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [2.2.1] - 2026-10-09

**Journal summaries now link to chat sessions that exist: new summaries point at `conversations/chat/`, and links already written by earlier releases open the right session in the viewer.**

### Highlights

#### Journal session links resolve again (#3415, PR #3416)

The archivist prompt told the model to write `/chat/<id>.jsonl`, a path from before chat moved under `conversations/`, so every session link in `conversations/summaries/` resolved to a directory that does not exist, and clicking one in the viewer never switched to that session. The prompt now builds the path from the workspace layout, so it cannot drift from it again, and the viewer also recognises the old `chat/<id>.jsonl` form, so summaries written by earlier releases work in the app without being rewritten. The skill-save prompt and the `mc-manage-skills` preset skill, which carried the same stale path, are corrected too (`@mulmoclaude/core` 5.11.2).

Summaries on disk are not rewritten by the app, so in an external editor an old link stays dead. A repair script exists in the repository (`yarn journal:repair-links --workspace <dir>`, with `--dry-run` to preview; #3417, PR #3418), but it lives under `scripts/` and is not part of the npm package, so it is only available from a source checkout.

#### Dependency updates (PR #3414)

`@mulmocast/types` 2.17 and `js-yaml` 5.4.3, and the launcher now requires `@mulmoclaude/core` `^5.11.2`.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.4.0`, `@mulmoclaude/core@5.11.2`, `@mulmoclaude/form-plugin@2.1.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.3.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.4.0`, `@mulmoclaude/core@5.11.2`, `@mulmoclaude/form-plugin@2.1.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.3.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [2.2.0] - 2026-10-07

**Every turn sends a shorter system prompt — the Simple role now runs at about 9,300 characters — and Settings → Model can stop loading the Claude Code plugins whose skill lists dominate each request.**

### Highlights

#### Settings → Model can stop loading Claude Code's user settings and plugins (#3406, PR #3410)

A new checkbox, on by default, decides whether the agent reads `~/.claude` skills, plugins and hooks. Turning it off
passes `--setting-sources project,local`, so a user whose installed plugins carry so many skills that every request
gets heavy can drop them while keeping the workspace's own skills.

#### Settings → Model shows how many skills the last turn listed (#3406, PR #3412)

The CLI's start-up frame says how many skills it listed and which plugins they came from. MulmoClaude now keeps the
latest numbers, shows them under the new checkbox (with a hint when there are many), and logs a warning once when the
count is high.

#### A shorter custom-view section in the base prompt (#3402, PR #3405)

The base prompt's collection custom-view section now keeps only which help to read (desktop or phone) and the rule that
a phone view is a `target: "mobile"` view, never a standalone HTML file. The contract details were already in
`config/helps/custom-view.md` and `custom-view-remote.md`.

#### The Simple role drops `spawnBackgroundChat` (#3402, PR #3404)

A role can now opt out of an always-active tool with `excludedAlwaysActiveTools`. The Simple role uses it to drop
`spawnBackgroundChat`, which it has no use for, so its system prompt and tool list get smaller. `manageCollection`
stays. Every other role is unchanged.

#### Memory-writing guidance moves to help files (#3402, PR #3403) — `@mulmoclaude/core@5.11.1`

The memory section of every role's system prompt now keeps only the per-turn rules — save silently, where a memory file
lives and its four types, when to write or skip, and (for the topic layout) recall before answering. The file format and step-by-step write procedure moved to
`config/helps/memory-topic.md` and `memory-atomic.md`, which the agent reads before writing a memory entry.

#### The MCP child only dispatches the tools it publishes (#3407, PR #3408)

`tools/call` looked pure MCP tools up in the all-roles registry, so naming a tool the role does not carry still reached
it. The broker now refuses any name that is not on its `tools/list` surface. Claude Code already refused such names
before sending them, so nothing changes in normal use; this closes the gap on the server side too.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.4.0`, `@mulmoclaude/core@5.11.1`, `@mulmoclaude/form-plugin@2.1.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.3.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [2.1.0] - 2026-10-07

**MulmoScript's Remotion beats can now be written by the agent itself, so a scene can be refined in the conversation instead of being regenerated.**

### Highlights

#### MulmoScript: the agent can write a Remotion beat's component itself (#3396, PR #3398) — `@mulmoclaude/mulmoscript-plugin@5.3.0`

`presentMulmoScript` now describes mulmocast's `image: { type: "remotion", code }` form next to `prompt`: the agent writes
the finished component (a `.tsx` file beside the script, or inline text) and mulmocast renders it as is, so the user can
refine the scene in the conversation. The rules for that component — mulmocast's `REMOTION_COMPONENT_GUIDE` — ship as
the prompt file `remotion-component-guide.md`, read before writing `code`.

It needs mulmocast 2.15.0, the first release whose guide can be read without pulling Node-only code into the browser
bundle, so the launcher now requires `mulmocast` / `@mulmocast/types` `^2.15.0`.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.4.0`, `@mulmoclaude/core@5.11.0`, `@mulmoclaude/form-plugin@2.1.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.3.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [2.0.0] - 2026-10-07

**`manageCollection`'s guidance — part of every role's system prompt — shrinks to a short summary backed by a prompt file, completing the system-prompt diet that began in 1.27.0.**

### Highlights

#### `manageCollection` sends a short summary instead of its full guidance (#3369)

`manageCollection` is offered to every role, so its guidance was in every system prompt. The entry now keeps what decides
whether and how to call it — and the rule that a partial upsert erases omitted fields — and points the agent at
`config/helps/plugins/@mulmoclaude/core/manageCollection.md` before writing or deleting records. MulmoTerminal still
uses the full text.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.4.0`, `@mulmoclaude/core@5.11.0`, `@mulmoclaude/form-plugin@2.1.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.2.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.27.0] - 2026-10-06

**Bridge replies no longer carry the CLI's compaction summary or continuation prompt, the base and plugin prompts get much shorter, ShapeScript exports printable STL, MulmoScript learns Remotion beats, and a lighter Simple role arrives.**

### Highlights

#### Bridge replies and the transcript no longer include CLI-injected context (#3376, PR #3392)

In a long session the Claude CLI injects text of its own: the summary it writes after compacting the context ("This
session is being continued from a previous conversation…") and the instruction it sends when a reply hits the output
limit ("Output token limit hit. Resume directly…"). That text was treated as the assistant's reply, so it was posted to
Discord and other bridges ahead of the real answer, shown in the chat, saved to the transcript and quoted in the Web Push
notification. It is now kept out of all of them. The CLI still keeps it in its own session file.

#### ShapeScript comes from `@gui-chat-plugin/shapescript` 8.2.1, with a printable STL export

The ShapeScript plugin now lives in gui-chat-plugins, shared with MulmoTerminal, and MulmoClaude installs it from npm
instead of keeping its own copy (`packages/plugins/shapescript-plugin` is removed). Three things change for users:

- A new MCP tool, **`exportShapeScriptStl`**, writes a model as one watertight solid for a 3D printer: every top-level
  part merged, in millimetres (`unitScale`: mm per unit), Z up, resting on Z = 0. It answers the file's path and a
  printability report: size, parts merged and skipped, bodies, volume, non-manifold edges, and warnings for parts that
  only touch or have nothing to print. It is granted wherever `presentShapeScript` is.
- ShapeScript's CSG (`union`, `difference`, `intersection`, `xor`, `stencil`) runs through **manifold** in the server and
  the browser, so a model is built the same way wherever it is shown or exported. Results are watertight and keep each
  operand's colour, it is 2-3x faster on the shipped models, and a lattice inside a `union` now previews instead of
  hitting the time limit. The page loads manifold's WebAssembly (about 210 KB gzipped) without delaying first paint; a
  View built before it arrives, and every View if it fails to load, uses three-bvh-csg as before.
- `renderShapeScript` no longer fails with "Navigating frame was detached" on large models such as a 20 x 20 x 20
  lattice: the render page now receives the scene in parts.

#### `manageCollection.getItems` with `fields` skips linked collections it does not show (#3368, PR #3371)

A `getItems` call that asks only for stored fields (a list of dates, titles and statuses) no longer reads every
collection the schema links to. A `backlinks`, `rollup` or `embed` field reads only its own source, and a `derived` or
`flag` field still reads all of them. The values returned are unchanged.

#### A shorter base system prompt (#3369)

The attached-file, image-reference and task-scheduling sections of the base system prompt now carry only the rules the
agent must follow on every turn. The rest moved to `config/helps/attachments.md`, `image-references.md` and
`scheduling.md`, which the agent reads when the situation comes up. The base prompt drops from about 11,500 characters
to about 6,000.

#### Plugins can keep long instructions in reference files (#3369)

A plugin's tool definition may now declare `promptCompact` (injected into the system prompt) and `promptFiles`
(reference files written under `config/helps/plugins/<package>/` at startup, which the agent reads when it needs them).
`prompt` stays the full text, so plugins that don't declare the split, and hosts that don't support it, behave exactly as
before. No bundled plugin uses it yet.

#### A **Simple** role for light conversation (#3369)

A new built-in role with only the form and collection display tools (plus the tools every role gets), so each turn sends
a much smaller system prompt than General. For documents, slides, images or HTML it suggests switching to General.

#### MulmoScript: Remotion beats (#3379, PR #3382) — `@mulmoclaude/mulmoscript-plugin@5.1.0`, released 2026-10-06

`presentMulmoScript` now tells the agent about mulmocast 2.13.0's `image: { type: "remotion", prompt, fps? }` beat
(fps 1–60, default 30) and the script-level `remotionParams.brief`. It is opt-in: the agent uses it only when the user
asks for Remotion or has the optional remotion packages installed, since the host does not ship them and generation
fails without them. The View now shows a remotion beat's rendered clip, and a beat whose kind changed (for example from
`moviePrompt` to `remotion`) no longer shows the clip left over from its old kind. The plugin's peer floors rise to
`mulmocast` / `@mulmocast/types` `^2.13.0`, `@mulmoclaude/core` `^5.10.1`, `@mulmoclaude/common` `^1.4.0` and
`gui-chat-protocol` `^2.3.0`. Also in this release: same-file duplicates folded in the plugin's server code (PR #3361,
no behaviour change).

#### `presentMulmoScript` sends a short summary instead of its full reference (#3369)

The MulmoScript tool's system-prompt entry is now a few sentences that point the agent at
`config/helps/plugins/@mulmoclaude/mulmoscript-plugin/presentMulmoScript.md`, written at startup with the full reference
(structure, provider rules, beat types). The tool's MCP description is unchanged, so MulmoTerminal and a model loading
the tool see the full text as before.

#### `presentDocument` sends a short summary; the Marp details move to a prompt file (#3369)

The document tool's system-prompt entry now keeps only when to use it, `markdown` vs `path`, and the image-placeholder
format, and points the agent at `config/helps/plugins/@mulmoclaude/markdown-plugin/presentDocument.md` (the full guide,
including the Marp slide-deck rules). `prompt` itself is unchanged, so hosts that don't support the split behave as before.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.4.0`, `@mulmoclaude/core@5.10.1`, `@mulmoclaude/form-plugin@2.1.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.2.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.2.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.26.3] - 2026-10-02

**MCP servers no longer drop out after many turns, and accounting preview cards say what happened.**

### Highlights

#### stdio MCP servers stop leaking a port per turn (#3357, PR #3363)

A stdio MCP server runs behind a small stdio→HTTP shim. Closing it signalled only the `npx` wrapper, while the port is
held by a grandchild process, so one port could stay bound per turn until the probe range ran out and every turn
dropped the server. The shim now leads its own process group; closing it ends the whole group (SIGTERM, then SIGKILL
after a grace period), and every live shim group is ended when the server exits. Shims orphaned by an earlier version
are not reaped: restart once.

#### Accounting preview cards say what happened (#3228, PR #3351)

The preview cards for `upsertAccount`, `voidEntry` and `setOpeningBalances` read only `Accounting · <book>`. They now
show the account code and name, the reversing entry's date, or the opening balances' as-of date (and whether existing
ones were replaced), in all 8 languages.

#### Artifact path helpers come from `@gui-chat-plugin/common` and `gui-chat-protocol` 2.3.0

`@mulmoclaude/core/artifacts` re-exports its artifact path helpers instead of defining them: `ARTIFACTS_ROOT` from
`gui-chat-protocol` 2.3.0, and the slug, `YYYY/MM` partition, path builder and traversal guard from
`@gui-chat-plugin/common`. Plugins outside this repository can now share them without importing MulmoClaude. Nothing
changes for users or for code importing `@mulmoclaude/core/artifacts`. The launcher, `@mulmoclaude/core` and the plugins
that use `gui-chat-protocol` as a peer now declare `^2.3.0`.

Ships `@mulmoclaude/accounting-plugin@4.0.2`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.4.0`, `@mulmoclaude/core@5.8.1`, `@mulmoclaude/form-plugin@2.1.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.1.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.0.1`, `@mulmoclaude/shapescript-plugin@7.1.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.26.2] - 2026-09-28

**`getSchema` says when a collection's schema was changed but not applied, and the app moves to `gui-chat-protocol` 2.1.0.**

### Highlights

#### `getSchema` says when a collection's schema was changed but not applied (#3346, PR #3347)

A `schema.json` changed with Bash or a script is not copied to the place the server reads it from, so the collection kept
its old schema while `getSchema` showed the new one, with no hint that they differed. `getSchema` now says so and points
at `putSchema`, which applies it. The error-recovery guide covers the same case.

#### `gui-chat-protocol` 2.1.0

Every package that uses `gui-chat-protocol` — the launcher, `@mulmoclaude/core` and the plugins — now declares `^2.1.0`.

Ships `@mulmoclaude/accounting-plugin@4.0.1`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.3.0`, `@mulmoclaude/core@5.7.1`, `@mulmoclaude/form-plugin@2.1.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.1.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.0.1`, `@mulmoclaude/shapescript-plugin@7.1.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.26.1] - 2026-09-28

**A chat that failed to start no longer stays "running" until restart, and pinned collection shortcuts keep their colour across app starts.**

### Highlights

#### A chat that fails to start is released again (#3337, PR #3343)

If saving the user's message or reading the session failed right after a chat turn was accepted (for example a disk
write error), the chat stayed marked as running. Every later message to it was refused with "Session is already
running" in the web UI, and bridges waited out their reply limit, until the server was restarted. The turn is now
rolled back and answered with an error, so the next message runs normally.

#### Pinned collection shortcuts keep their accent colour (#3340, PR #3344)

A pinned collection shortcut lost its accent colour on every app start and got it back only after the Collections
index was opened. The startup refresh now keeps it.

Ships `@mulmoclaude/accounting-plugin@4.0.1`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.3.0`, `@mulmoclaude/core@5.7.0`, `@mulmoclaude/form-plugin@2.1.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.1.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.0.1`, `@mulmoclaude/shapescript-plugin@7.1.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.26.0] - 2026-09-27

**`npx mulmoclaude` installs on npm 12 again, a queued bridge message waits for the agent instead of being dropped, and a Google Calendar mirror can hold all-day events properly.**

### Highlights

#### `npx mulmoclaude` installs on npm 12 (#3316, PR #3317)

npm 12 refuses a dependency declared as a remote tarball URL, and the launcher declared SheetJS (`xlsx`) that way,
because SheetJS publishes its fixed versions only on its own CDN. So on npm 12 a fresh `npx mulmoclaude` failed with
`EALLOWREMOTE` before anything ran. SheetJS CE 0.20.3 is now vendored under `server/vendor/sheetjs/` (byte-identical to
the CDN file, with its Apache-2.0 license), and the launcher no longer declares `xlsx`, so npm 12 installs it with its
default settings. `.xlsx` attachments are still read the same way, and the install no longer downloads the 2.4 MB SheetJS package.

#### A bridge message sent while the agent is still busy waits instead of being dropped (#3320)

When a bridge turn was cut off at its reply limit, its agent kept running, and the next message in that chat was refused
with "A previous message is still being processed. Please wait." — it never reached the agent. The next message now
waits for that run to finish, within its own reply limit, and then runs. If the run outlasts the limit, it is answered
"timed out before the agent could start" and is not run. The same applies while the session is busy from the web UI.
Released as `@mulmobridge/chat-service@1.3.2`; reaches `npx mulmoclaude` users with the next `mulmoclaude` release.

#### A queued bridge message no longer outlives the bridge's wait (#3312)

A bridge message's reply limit is now counted from when the server received it, not from when its turn came up. Before,
a message queued behind a long one in the same chat could still be running on the server after the bridge had given up
(`timeout: no ack`), so its reply went nowhere. It now gets what is left of its limit; one whose limit runs out while
queued is answered with "timed out before the agent could start" and is not run; a chat command still runs. Released as
`@mulmobridge/chat-service@1.3.1`; reaches `npx mulmoclaude` users with the next `mulmoclaude` release.

#### Credential renewal no longer spends Claude sessions in a loop (#3309)

On macOS with the Docker sandbox, an expired login is renewed by launching the `claude` CLI, and each launch is a real
Claude session. A Keychain item that no renewal can fix (no refresh token, as in an empty item) was renewed anyway, on every
turn and at every server start; under `yarn dev` the failing start restarted forever. Such credentials are now reported
with a `claude /login` hint and never renewed, a failing renewal waits before the next try and stops after a few in a row,
and a server that cannot start without the user's action exits with a code `yarn dev` does not restart. When the Keychain
holds more than one `Claude Code-credentials` item, the one under the user's login name is read as well and the usable
one wins, instead of whichever a lookup by service name happens to return (`yarn sandbox:login` now uses the same selection).
A renewal now counts as done when the Keychain holds a valid token, instead of when the CLI's reply matched an English
greeting, so it works whatever language Claude answers in and stops the CLI as soon as the token is in. `yarn dev` also
stops restarting a backend that crashed 10 times in 10 minutes, however long each run lasted.

#### A Google Calendar mirror's all-day event no longer spills onto the next day (#3323)

Google's all-day `end` is exclusive (a one-day event on the 17th ends on the 18th), but the calendar drew a record through
its end date inclusively, so a mirrored or locally created all-day event also covered the next day. In a collection with a
`googleCalendar` block, the field mapped to `end` is now read as exclusive at a day boundary: an end that is a bare date or
exactly `00:00` stops the span on the day before, running to 24:00 when it carries a clock. Plain collections keep an
inclusive end date, and no stored value changes. Released as `@mulmoclaude/core@5.7.0` / `@mulmoclaude/collection-plugin@5.5.0`.

#### An All day checkbox for datetime fields (#3324)

The record form now has an **All day** checkbox beside each `datetime` field. Checking it drops the clock (`2026-09-28`,
pushed to Google as an all-day event); unchecking starts the day at `00:00`. A new record can be ticked before a date is
picked, so an all-day event can be created from the calendar's Add button. A value that is not a real date cannot be
switched. Released as `@mulmoclaude/collection-plugin@5.5.0`.

Ships `@mulmoclaude/accounting-plugin@4.0.1`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.5.0`, `@mulmoclaude/common@1.3.0`, `@mulmoclaude/core@5.7.0`, `@mulmoclaude/form-plugin@2.1.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.1.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.0.1`, `@mulmoclaude/shapescript-plugin@7.1.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.25.0] - 2026-09-27

**A bridge turn can run longer than five minutes: one setting moves the server's reply limit and the bridge's wait together.**

### Highlights

#### Configurable bridge reply timeout (#3305, PR #3310)

A bridge turn used to be cut off after a fixed 5 minutes: the chat-service replied with whatever text had streamed so far
and dropped the rest. One bridge option now sets that limit, in milliseconds: `BRIDGE_REPLY_TIMEOUT_MS` for every bridge,
`<TRANSPORT>_BRIDGE_REPLY_TIMEOUT_MS` for one, and `RELAY_REPLY_TIMEOUT_MS` / `RELAY_<PLATFORM>_REPLY_TIMEOUT_MS` on the
relay path. It travels in the handshake, so the chat-service and `@mulmobridge/client` (which waits one minute longer for
the ack) always use the same value. Unset keeps 5 minutes; an unusable value falls back with a warning; a value past the
timer ceiling is clamped. The rule lives in `@mulmobridge/protocol` (`resolveReplyTimeoutMs`, `ackTimeoutMsFor`). Upgrade
the bridge together with the server — an older client still gives up after 6 minutes.

Ships with `@mulmobridge/protocol@1.1.0`, `@mulmobridge/client@1.4.0` and `@mulmobridge/chat-service@1.3.0` (PR #3315).

Ships `@mulmoclaude/accounting-plugin@4.0.1`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.4.0`, `@mulmoclaude/common@1.3.0`, `@mulmoclaude/core@5.6.0`, `@mulmoclaude/form-plugin@2.1.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.1.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.0.1`, `@mulmoclaude/shapescript-plugin@7.1.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.24.0] - 2026-09-26

**A `datetime` field can hold an all-day date, so a calendar that mixes timed and all-day events can create both from a collection.**

### Highlights

#### All-day values in a `datetime` field (#3304, PR #3308)

A collection that mirrors a Google calendar with `start` / `end` on `datetime` columns could not create an all-day event
from a record: `…T00:00` is pushed as a real midnight appointment, and a bare date was reported as a data problem. A
bare date (`start: "2026-09-28"`, `end: "2026-09-29"`) is now a valid `datetime` value meaning **all day**. The push sends
it as Google's all-day `start.date` / `end.date`. The record form edits it with a date picker instead of a blank date+time
field, at the top level, inside a table row and in an action's parameter form. The list sort places it at local midnight
(it used to land at 09:00 in UTC+9). The agent's collection guidance says the same and tells it not to rewrite a bare date
to `…T00:00`. Events pulled from Google are still stored as `…T00:00`, and keep their all-day kind as before.

Ships `@mulmoclaude/accounting-plugin@4.0.1`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.4.0`, `@mulmoclaude/common@1.3.0`, `@mulmoclaude/core@5.6.0`, `@mulmoclaude/form-plugin@2.1.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.1.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.0.1`, `@mulmoclaude/shapescript-plugin@7.1.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.23.0] - 2026-09-26

**Any file can be attached, an expired `claude` login now says how to fix it, errors survive a reload, and reconnecting no longer loses the selection or a card's time.**

### Highlights

#### Attach any file type (#3299, PR #3301)

The chat input used to refuse anything outside images, PDF, Office documents and text — a Microsoft Project `.mpp` (#3297) showed "File type not supported" and could not even reach the workspace. Now any file attaches. Types whose content the model can read behave as before; any other type is stored under `data/attachments/` and handed to the agent by path, and its chip says the content can't be read. The stored name always ends in `.bin` (`<id>.mpp.bin`), so no workspace route that decides by extension — the HTML preview above all — ever treats an uploaded file as something its type never claimed. A stored attachment's type now comes from its saved extension only, never from a type the request declares.

#### An expired `claude` login says what to do (#3284, PR #3286)

When the spawned `claude` CLI cannot authenticate, the chat shows one error that ends with the fix — run `claude /login` in a terminal on this machine, then resend — instead of the CLI's text as an ordinary reply followed by a bare `claude exited with code 1`. The agent's own recovery notes (`@mulmoclaude/core@5.5.1`) gained the same section, including when a `CLAUDE_CODE_OAUTH_TOKEN` in the server's environment overrides a fresh login.

#### Errors stay in the session history (#3288, #3291, PR #3289)

A failed turn's `[Error] …` card is now saved with the session and comes back after a reload, identical to the live one. A failing text flush no longer swallows the error it was about to report.

#### Reconnecting keeps the selection, the timestamps and the text still streaming (#3292, #3294, #3295, PRs #3293 / #3296)

Catch-up after a reconnect adopts the server's transcript, and every parse gave text cards fresh ids — so the selected card was lost and every text card lost its time. Cards are now matched to the ones already on screen. Catch-up also adopts only a snapshot that is complete and current: not while a run is streaming (the server's copy does not have that text yet), and not if the transcript changed while it was being fetched.

#### Image results are checked before they are drawn (#3287, PR #3290)

`generateImage` and `editImages` now validate the image route's response before the view draws it, so a malformed reply shows a reason instead of an empty image.

### Fixed

- **A form's `defaultValue` was never checked** (`@mulmoclaude/form-plugin@2.1.0`, #3298, refs #3287) — this plugin was copied from
  `@mulmochat-plugin/form` and lost the whole `defaultValue` family on the way, plus the unknown-type check. Seven definitions it
  ACCEPTED are refused upstream, and each of them renders a form the user can neither complete nor fix: a default that is not one
  of the choices, a default of the wrong type, a default outside the range the same field declares (length, min/max, the date
  window, the selection counts), and a field type the view cannot render, which arrived as an empty row. A form arrives from the
  model, so this validation is the only thing between a bad definition and a form that looks filled in and submits a value its own
  definition forbids. The rules are the upstream ones with one deliberate difference: a choice here may be `{ label, value? }`, so
  membership is tested against the RESOLVED value — porting upstream's `choices.includes()` verbatim would have refused a correct
  default. Three more holes came out of review: the view matches a choice by its value OR its label and takes the first hit, so a
  default matching one choice's label while another owns it as a value opened the form on a selection submitting something else; a
  date or time the input cannot parse (`2026-02-30`, `25:90`) is blanked by the browser, so the form opened empty while still
  claiming a default; and a repeated checkbox default ticked one box while the count rules saw two and the submission emitted the
  choice twice. `minDate` / `maxDate` are held to the same date rule. The upstream copy gained the one rule it lacked in
  receptron/MulmoChatPluginForm#33, so both sides now validate the same set.

Ships `@mulmoclaude/accounting-plugin@4.0.1`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.3.0`, `@mulmoclaude/common@1.3.0`, `@mulmoclaude/core@5.5.1`, `@mulmoclaude/form-plugin@2.1.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.1.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.0.1`, `@mulmoclaude/shapescript-plugin@7.1.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.22.0] - 2026-09-23

**Plugins stop shipping private copies of three and mermaid, a custom view can no longer pick the role its chat runs in, and a refused Google deletion no longer hides a successful push.**

### Highlights

#### One copy of three and of mermaid (#3274, PRs #3276 / #3279 / #3281)

`@mulmoclaude/shapescript-plugin` bundled three, and `@mulmoclaude/markdown-plugin` bundled `@mulmoclaude/markdown-utils` with mermaid, MathJax, KaTeX and cytoscape inside it. A host that also draws with three or renders markdown got a second copy of each — mulmoserver warned `Multiple instances of Three.js being imported`, and MulmoClaude's own client build carried every mermaid chunk twice. Both plugins now leave those libraries to the consumer (they stay `dependencies`, so npm still installs them): the markdown plugin shrinks from ~16 MB to ~190 KB, shapescript from ~2.5 MB to ~1.2 MB, and the client build loses about a quarter of its size. Models, exports, diagrams and math render as before. A build-time test in each plugin goes red if the library is bundled again.

#### A custom view cannot choose the role its chat runs in (#3267, PR #3270)

`__MC_VIEW.startChat(prompt, role)` passed the view's `role` straight to the new session on the send path, so a view declaring `allowSendChat` could start a turn in a role the selector hides — `debug` included. Both entry points now apply the host's rule (the role must exist and must not be a debug role), and an unusable role falls back to that entry point's default.

### Fixed

- **A custom view's `startChat` role was honoured unchecked on the send path** (mulmoclaude, #3270, closes #3267) — the send path took the view-supplied `role` as-is (`??` falls back only when it is absent), while the draft path checked it only for existence, so the `debug` role passed both. Both now use `resolveRequestedRoleId`, the same rule the remote-host `startChat` handler applies.

- **The markdown plugin no longer ships its own mermaid and MathJax** (`@mulmoclaude/markdown-plugin`, `@mulmoclaude/markdown-utils`, refs #3274) — the plugin bundled `@mulmoclaude/markdown-utils`, and with it mermaid, MathJax, KaTeX and cytoscape, while the host renders markdown through its own markdown-utils; the host build carried two copies of each. markdown-utils is now external to the plugin, so one copy is shared, and the plugin's dist drops from ~16 MB to ~400 KB. Doing so exposed four relative imports in markdown-utils without a `.js` extension, which fail with `ERR_MODULE_NOT_FOUND` when loaded in plain Node ESM (bundlers and tsx resolve them); they name their file now, and a test requires it of every relative import.

- **ShapeScript no longer ships its own copy of three** (`@mulmoclaude/shapescript-plugin`, refs #3274) — the plugin bundled three into its dist, so a host that also draws with three got two copies: mulmoserver's shape page warned `Multiple instances of Three.js being imported`, and its scene, OrbitControls and exporters were handed objects built from the other copy. `three` is now external and resolved from the consumer (the plugin still declares it as a dependency, so npm installs it). The `three/examples` modules and the CSG helpers stay bundled and import that same `three`, which keeps Node on one copy too. Models and the GLB / STL exports are byte-identical. A USDZ export differs only in the numbers inside its prim names (`Object_N`, `Geometry_N`, `Material_N`), which come from three's global id counters and now start later; renumbered by first appearance, its content is identical. The package is smaller.
- **A deletion Google refused no longer reads as a failed push** — with `propagateDeletes` on, one refused
  deletion made the view show only the failure and drop the counts of everything the push did write. The
  refusal now travels in its own list (`keptInGoogle`) and is reported beside the counts, on both the
  success and the problem path (#3272, `@mulmoclaude/core` + `@mulmoclaude/collection-plugin`).

- **The help the agent reads when it writes a phone view still said the phone always sends** (`@mulmoclaude/core`, closes #3268) — `custom-view-remote.md` and `custom-view.md` told the agent that a `target: "mobile"` view's `startChat` runs the prompt whether or not it declares `allowSendChat`. Since #3249 / receptron/mulmoserver#273 the phone follows the declaration like every other surface, so a view written from that help left the flag off and drafted on the phone — the symptom #3249 reported, reproduced once per new view. Both helps now say undeclared drafts and declared sends, and the remote help shows the declaration. Reaches npm users with the next `@mulmoclaude/core` release (the helps ship in `assets/`).

- **A push that really deleted events said they were "not applied"** (`@mulmoclaude/collection-plugin`, #3261, closes #3260) — `propagateDeletes` shipped with the count, the response field and `pushWroteSomething` all correct, and the sentence on screen still built from the four numbers it had before. `localDeletes` counts records that went away HERE, whether or not the deletion carried, so calling it "local deletions not applied" was true only while the push never deleted: a user who opted in deleted three records, watched three events disappear from Google, and was told three local deletions were not applied. The number that means "still standing in Google" is `localDeletes - deletedInGoogle`, and the message now says both. A collection that never opted in reads exactly as it did — the remainder equals the old count there, and the wording with the delete clause appears only once something was actually deleted, so nobody is shown "0 deleted in Google" forever. Found by the mulmoterminal upgrade (receptron/mulmoterminal#2209), which noticed the view formatted only the four original counts.

- **`@mulmoclaude/core/collection/server` loads without `firebase` again** (`@mulmoclaude/core`, #3264, closes #3263) — core declares `firebase` as an OPTIONAL peer, and several entries made it required: a top-level `import { Timestamp } from "firebase/firestore"` in `collection/server/firestoreStore.ts` was linked eagerly by everything whose graph reached it — `store.ts` names that module in its storage-backend registry, and the entry re-exports `./store` — so a consumer without `firebase` installed failed at import with `ERR_MODULE_NOT_FOUND: Cannot find package 'firebase'`. The file already carried the invariant in a comment a few lines above the line that broke it. That had been true since before 5.0.0; 5.3.0 shipped it too.

  The entries that could not load, and now can: `./google`, `./collection/server`, `./collection/registry/server`, `./feeds/server`, `./collection-watchers`. The ones that still need `firebase` are the ones whose NAME says so — `./collection/firestore`, `./remote-host`, `./remote-host/server` — under `import` and `require` alike. The exported names of every entry are unchanged, and no runtime behaviour changed.

  **This is a breaking change for TypeScript consumers, and it shipped as a minor.** `FirestoreDocs` is an exported interface and gained one required member, so a host that constructs the seam BY HAND stops compiling:

  ```
  error TS2741: Property 'timestamp' is missing in type '{ list: ...; get: ...; set: ...; create: ...;
  delete: ...; watch: ...; }' but required in type 'FirestoreDocs'.
  ```

  **Migration.** If you build the seam with `createFirestoreDocs` from `@mulmoclaude/core/collection/firestore` — which is what both hosts do in production — there is nothing to do; the adapter supplies the member. If you wrote an implementation by hand, which in practice means a test fake, add it:

  ```ts
  const FAKE_DOCS = {
    list: () => Promise.resolve([]),
    get: () => Promise.resolve(null),
    set: () => Promise.resolve(),
    create: () => Promise.resolve(true),
    delete: () => Promise.resolve(true),
    watch: () => () => {},
    // NEW in 5.4.0. `{ seconds, nanoseconds }` is the structured-clone shape of a Firestore
    // `Timestamp`, which is what the server-time codec duck-types on — a fake does not need
    // the SDK class. The real adapter returns `new Timestamp(seconds, nanoseconds)`.
    timestamp: (seconds: number, nanoseconds: number) => ({ seconds, nanoseconds }),
  };
  ```

  The member exists so the collection store can obtain Firestore's own instant without importing the SDK — that import is what made the optional peer mandatory. It is required rather than optional deliberately: a fallback would have to write a plain object where a `Timestamp` belongs, and the deployed security rules freeze that field, so the record would become permanently unupdatable, silently. A compile error is the better failure. (`receptron/mulmoterminal#2209` carries the one-line fake fix on the consuming side.)

  Precedent note for whoever cuts the next release: the comparable change in `@mulmoclaude/core@5.0.0` — `CalendarEventSummary` gaining required properties — took a MAJOR bump for exactly this reason. This one did not, on the grounds that the only thing that breaks is a hand-written implementation of an interface whose supported construction path is `createFirestoreDocs`. If that trade looks wrong later, the fix is a major, not a re-publish.

  **How to check the fix is present** in a version you are resolving, without installing `firebase`:

  ```bash
  node --input-type=module -e 'await import("@mulmoclaude/core/collection/server")'   # must not throw
  ```

Ships `@mulmoclaude/accounting-plugin@4.0.1`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.3.0`, `@mulmoclaude/common@1.3.0`, `@mulmoclaude/core@5.5.0`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.1.0`, `@mulmoclaude/markdown-utils@3.0.1`, `@mulmoclaude/mulmoscript-plugin@5.0.1`, `@mulmoclaude/shapescript-plugin@7.1.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.21.0] - 2026-09-22

**A mirrored calendar finishes the round trip: deleting a record can delete the event, the mirror can carry your RSVP and the meeting link, and the `google` tool's all-day support reaches npm.**

### Highlights

#### Deleting a record can delete the event (#3234, PR #3247)

The push has always reported a locally deleted record and left the Google event standing, because
`events.delete` removes it for everyone it was sent to and cannot be undone from this side. That is
right for a calendar Google owns and wrong for one where the collection is the primary copy: the
deletion never carried, the next pull brought the record back, and you deleted it again.

Ask for it and the collection opts in (`"propagateDeletes": true`). Its absence means exactly what it
always did, so nothing changes for a collection that does not ask.

Even when it is on, the push **refuses an event that carries attendees** and reports it instead — any
attendee entry refuses, the organiser's included, because telling "only me" apart means deciding
which entry is you from a payload that may not say, and being wrong there withdraws a real
invitation. The delete is conditional on the version the check was made against, so an attendee added
while the push is running makes Google refuse it rather than letting a moment-old decision stand.

No copy of a deleted event is kept. Google Calendar's own Trash is the recovery path.

#### A mirror can carry your RSVP and the meeting link (#3233, PR #3244)

`attendees` and `conferenceData` were the last two fields a schema could not name, because Google
answers them as arrays while a collection field holds one value. Two derived columns now fold them:
`selfResponseStatus` (your own response) and `conferenceVideoUri` (the join URL for the conferences
`hangoutLink` does not reach — Zoom, Teams).

One behaviour is worth knowing before mapping the first: `selfResponseStatus` is empty whenever
Google reported no status, and that is the majority case rather than an edge one, because an event
with no attendees has no entry to mark as you. It reads as "nothing said", never as "not going", so
filter it with `!= "declined"` — `== "accepted"` hides every solo event as well.

#### The `google` tool can write an all-day event (#3240, PR #3242)

The host half of this shipped in 1.20.0; the `google` tool half is here, because it lives in
`@mulmoclaude/google-plugin` and that package needed its own release. `calendarCreateEvent` and
`calendarUpdateEvent` now take a bare date on both ends. An all-day `end` is **exclusive** — the day
after the last day — which is Google's own convention and the value it reports back, so it is passed
through rather than "corrected".

#### Two push failures the agent can now diagnose (PR #3243)

The agent reads `error-recovery.md` before asking you a clarifying question on a tool failure, and
neither of these was in it. A record whose id cannot be a Google event id (Google wants lower-case
base32hex, so `team-standup` fails on the hyphen), and a stale push baseline — a write that does not
change Google's stored value never comes back through the pull, so the same record is sent every
cycle and it looks exactly like a real repeated edit.

#### Fixes

- **Windows CI had been red for half a day** (#3251, PR #3252) — the secret store's test asserted a
  POSIX file mode, which Windows cannot carry: it maps only the read-only bit, so a `0600` write
  reads back as `0666`. The mode assertion is now POSIX-only, a second test pins what holds
  everywhere (the secret lives under your own profile directory, whose ACL it inherits), and
  `server/system` / `test/system` joined the Windows PR gate so the next one is caught before merge.
- **The remote-view chat policy said the phone always sends** (PR #3250) — it does not; every surface
  follows the view's `allowSendChat` declaration. Comments only.

Ships `@mulmoclaude/accounting-plugin@4.0.1`, `@mulmoclaude/chart-plugin@4.0.1`, `@mulmoclaude/collection-plugin@5.2.0`, `@mulmoclaude/common@1.3.0`, `@mulmoclaude/core@5.3.0`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.1`, `@mulmoclaude/markdown-plugin@5.0.1`, `@mulmoclaude/markdown-utils@3.0.0`, `@mulmoclaude/mulmoscript-plugin@5.0.1`, `@mulmoclaude/shapescript-plugin@7.0.1`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.20.0] - 2026-09-21

**Google Calendar gains the fields and the all-day handling a real two-way mirror needs, the Gemini key moves into Settings, and no workspace file is stranded behind a preview the server cannot open.**

### Highlights

#### The Gemini key is entered in the app, not hunted for on disk (#871, #2626 — PRs #3238, #3231)

Paste the key into **Settings → Gemini**. It takes effect immediately, with no restart and no file to locate, and it wins over a stale value in the shell or a `.env`. The old routes still work, but which `.env` is read depends on how the app was started — from the icon there is no launch directory, so macOS starts the app in `/` and it reads `~/.env`, and a shell `export` never reaches it at all. The Settings tab now names the exact path this launch reads, and the agent's own help files lead with the Settings route.

#### Any workspace file can be downloaded (#3213)

The Files view previews text and renders known media; everything else — binaries, and anything too large to preview — now offers a direct download of the bytes. Previously the only escape was "Open in OS", which spawns a handler on the **server's** desktop: under Docker, WSL2 or a remote host there is none, so those files were unreachable from the UI. The download goes through `fetch` + blob rather than an `<a download>` so a refusal arrives as an error instead of being saved to disk under the file's own name.

#### Google Calendar: all-day events, and the fields a mirror needs (#2620, #3240 — PRs #3242, #3229)

An all-day event can now be created and edited through every write surface, with one shared implementation of the span rules (`@mulmoclaude/core/google`'s `eventSpanInput`) so the hosts and the Google plugin agree on what all-day means. Separately, a `googleCalendar` collection can map more event fields — `recurringEventId` and `originalStartTime` (which make an expanded recurring series legible, and a dragged occurrence read as a move rather than a delete plus an insert), plus `updated`, `transparency`, `eventType` and `hangoutLink`. The six are pull-only in this sync, and nothing changes for an existing collection until a field is added to its `map`.

#### Discord threads (#3217)

A thread is admitted by its **parent** channel, so `DISCORD_ALLOWED_CHANNELS` and threads finally work together, and `DISCORD_SESSION_GRANULARITY` chooses whether a thread is its own conversation or folds into its parent's. Check the bot has `Send Messages in Threads` — Discord treats it as separate from `Send Messages`.

#### Fixes

- **Windows**: an ESM import that resolved on macOS but not on Windows (#3236, PR #3237), and the docker-mount tests now run under the host's own platform (#3218).
- Record chat no longer closes the detail view (#3220, PR #3225).
- Preview props corrected for the accounting (#2716) and spotify (#3226) plugins.

### Package detail

- **The agent's Gemini help stops sending people to hunt for a `.env`** (`@mulmoclaude/core`, #3231 then #3238) — two rounds landed on the same two help files. #3231 (closes #2626) first made the instructions honest: the `.env` they described only exists when the app is started from a terminal, because an icon launch has no launch directory — macOS starts apps in `/`, so the app starts from home and reads `~/.env`, and a shell `export` never reaches it since the launcher takes PATH from the login shell and nothing else. #3238 then made the question moot by letting the key be entered in **Settings → Gemini**, and both `gemini.md` and `error-recovery.md` now lead with that: it applies immediately, needs no restart and no file to locate, and wins over a stale value in the shell or a `.env`. `error-recovery.md` also spells out what the agent should do when a render fails for a missing key — including that a render started before the key was saved keeps the environment it was spawned with, so it must be re-run rather than resumed.

- **An all-day event can be created and edited through every write surface** (`@mulmoclaude/core`, `@mulmoclaude/google-plugin`, the launcher, #3242, from #2620) — the engine's `CalendarEventTime` has carried Google's `{ date }` spelling since the Push to Google work, but both write surfaces validated `start` / `end` with `isIsoDateTimeWithOffset`, which exists to REFUSE a date-only value. So the `google` tool and the remote-host channel could read an all-day event and never write one, and a calendar whose entries are all-day had to be kept by hand. A new pure module now owns the rule once for both: each end is an RFC3339 instant with an offset or a bare `YYYY-MM-DD`, the two must agree, and an all-day `end` must fall after its start. That end stays **exclusive** — the day AFTER the last day — because the pull reports Google's own value and the push sends it straight back, so converting an inclusive end on the way in would shorten the event by a day on every read-modify-write; an `end` that is not after its start is refused here, with the rule in the message, rather than becoming an opaque 400. The collection push already creates an all-day event when the mapped column keeps a bare date (a `date` or `string` column, not a `datetime` one, whose `…T00:00` is indistinguishable from a real midnight appointment), so that route is pinned by tests and written into the help docs instead of being changed.

- **Every plugin now requires `@mulmoclaude/core@^5.0.0`, so the launcher can move to it** (all eight `@mulmoclaude/*-plugin`, #3235) — core 5.0.0 was a major, and a caret range does not cross a major, so the plugins published against `@mulmoclaude/core@^4.9.4` cannot be installed beside it. This is not a theoretical tidiness problem: resolving `@mulmoclaude/core@^5.0.0` together with a published plugin answers `ERESOLVE … peer @mulmoclaude/core@"^4.9.4" from @mulmoclaude/chart-plugin@3.0.2`. Nothing is broken for anyone today, because the published launcher still declares core `^4.10.0` and so resolves a 4.x that every plugin's peer accepts — the breakage would have arrived the moment the launcher was published against core 5, which is exactly why the plugins go first. Each plugin takes a **major** bump: moving a peer dependency across a major means the package no longer installs beside the host it used to, and the version number should say so. Two of them also carry code that had not shipped yet — `accounting-plugin` (preview props and the router, #3227) and `collection-plugin` (the day view, the collection view, and the chat composable).

- **A mirrored Google Calendar can read the fields a two-way sync needs to stay legible** (`@mulmoclaude/core`, #3229) — a `googleCalendar` collection could map six event fields; it can now map fourteen. The six additions are **pull-only in this sync** — the pull fills them and the push never sends them (`transparency` is writable in Google, and `eventType` is writable at creation, but this sync deliberately sends neither): `recurringEventId` and `originalStartTime` (the series an expanded instance came from, and the slot it held before anyone moved it), `updated` (Google's own last-modified time), `transparency`, `eventType` and `hangoutLink`. The first two are what make a recurring series legible — the sync asks Google to expand recurrences, so a weekly meeting arrives as one event per occurrence, and with no key pointing back at the series one calendar edit was indistinguishable from a large batch of unrelated changes; `originalStartTime` additionally makes a dragged occurrence read as a move rather than a deletion plus a new event. Nothing changes for an existing collection until a field is added to its `map`, and the push baseline (`.push-state.json`) is untouched, so there is no state migration. **This is a breaking change for TypeScript consumers**: `CalendarEventSummary` is an exported interface and gained six required properties, so any code constructing one as a literal must add them (they are plain strings, `""` when Google omits the value) — hence the major bump rather than a minor one. `PUSHABLE_SOURCE_FIELDS` now carries a `satisfies` constraint against the pullable set, so a field that is writable but not readable fails the build instead of shipping a baseline that can never be rebuilt from a pull.

  **Migration.** Nothing is required of code that only READS a `CalendarEventSummary`; the six additions are extra properties on a value core hands you. What breaks is code that CONSTRUCTS one as a literal — in practice a test fixture or a mapper:

  ```
  error TS2739: Type '{ id: string; summary: string; ... }' is missing the following properties from
  type 'CalendarEventSummary': recurringEventId, originalStartTime, updated, transparency, and 2 more.
  ```

  All six are plain `string`, and `""` is the value core itself uses when Google omits the field, so an empty string is the correct filler rather than a placeholder:

  ```ts
  const event: CalendarEventSummary = {
    id,
    summary,
    start,
    end,
    htmlLink,
    status,
    colorId,
    description,
    location,
    // NEW in 5.0.0 — pull-only. "" is what core writes when Google omits the field.
    recurringEventId: "", // the series an expanded instance came from
    originalStartTime: "", // where that instance sat before anyone moved it
    updated: "", // Google's own last-modified time (RFC3339)
    transparency: "", // "transparent" when the event does not consume time; "" reads as opaque
    eventType: "", // which KIND of entry this is
    hangoutLink: "", // the meeting link, when there is one
  };
  ```

  There is no DATA migration: an existing collection is untouched until a field is added to its `map`, and the push baseline (`.push-state.json`) keeps its shape, so a sync that was working keeps working without a re-pull.

- **Discord threads work with the allowlist, and can hold their own session** (`@mulmobridge/discord`, #3217) — a thread is a channel of its own on Discord, with an id minted the moment someone opens it, so `DISCORD_ALLOWED_CHANNELS` and threads could not be used together: you pasted each new thread id into `.env` and restarted, or left the list empty and answered everywhere. A thread is now admitted by its **parent** channel, and listing a thread's own id still works. The new `DISCORD_SESSION_GRANULARITY` chooses what a thread maps to — `thread` (default, and what the bridge already did for any thread that reached it) gives each thread its own conversation; `channel` folds every thread into its parent channel's. It defaults differently from `SLACK_SESSION_GRANULARITY` on purpose, because a Slack thread is a facet of a channel while a Discord thread is a channel. Folding is refused in two cases, both the same invariant — a session is only ever keyed to a channel the bot may actually talk in. A post in a **forum** channel never folds, because Discord does not allow posting into a forum channel itself, so a session keyed by the forum id would have nowhere to deliver a server-initiated reply. And a thread never folds onto a parent the allowlist does not cover, so allowing a thread by its own id cannot aim replies at a channel that was deliberately left out. **Operators should check the bot has `Send Messages in Threads`** — Discord treats it as separate from `Send Messages`, and now that threads reach the bridge by default, a bot missing it receives thread messages and silently fails to reply.

### Fixed

- **The Spotify sidebar card showed an error panel instead of a summary** (`@mulmoclaude/spotify-plugin`, #3230, closes #3226) — the preview declared `selectedResult`, the prop name the **view** slot takes (`App.vue`: `:selected-result`), while the sidebar passes `result`. So it arrived `undefined` and the computed read `result.ok` off it with no guard. Rendering the built component the way the host renders it throws `TypeError: Cannot read properties of undefined (reading 'ok')`; the runtime loader wraps plugin components in `PluginScopedRoot`, whose `onErrorCaptured` caught it, so every `manageSpotify` call that rendered at all showed the red plugin-error panel. The same class as #2716, which is why the census added there held spotify out by name until the question it raised was answered. That question was **where `ok` / `error` actually arrive**: they do arrive, because the MCP bridge spreads the plugin's whole return value into the posted tool result and the session store keeps it verbatim — they are missing from the `ToolResult` _type_, not from the object. But `ok: false` can never reach this card, since the bridge posts only when `data` is present and every failure return in the plugin's dispatch omits `data`; that branch is therefore gone, and a failed call renders no card rather than an error one. The summary logic moved to a pure module the test runner can reach, which is the part that had been impossible: `tsx --test` cannot load an SFC, so the card's decisions had never been under test. Driving them found two defects in the code being replaced — a now-playing track matched the search-result guard, because `NormalisedTrack` carries an `artists` array of its own and the guard tested key presence, and a category that is not an array was counted by its string length. `getDevices` also read as a track count; it has its own branch now, reusing the existing `devices` label. The census was strengthened in the same change: it read named `*Preview` exports, but the host's runtime loader reads `plugin.previewComponent` — a different property, and the one spotify actually ships, since it exports no `Preview` at all. It now checks both for every packaged plugin, and its held-out list is empty.

Ships `@mulmoclaude/accounting-plugin@4.0.0`, `@mulmoclaude/chart-plugin@4.0.0`, `@mulmoclaude/collection-plugin@5.1.0`, `@mulmoclaude/common@1.3.0`, `@mulmoclaude/core@5.3.0`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@4.1.0`, `@mulmoclaude/html-plugin@5.0.0`, `@mulmoclaude/markdown-plugin@5.0.0`, `@mulmoclaude/markdown-utils@3.0.0`, `@mulmoclaude/mulmoscript-plugin@5.0.0`, `@mulmoclaude/shapescript-plugin@7.0.0`, `@mulmoclaude/spotify-plugin@2.0.2`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.19.0] - 2026-09-18

**A custom collection view's button can start the work, not just draft it — and the last exact dependency pin in either manifest is gone.**

### Highlights

#### A custom view's button runs the chat (#3062, #3208)

`__MC_VIEW.startChat(prompt)` has always put its text in the composer for you to read and send.
That gate was real in this app and only here: MulmoTerminal collapses the draft to a single line
before pasting it into the TUI, and the phone runtimes of both hosts have always sent the prompt
outright, because a phone has no Enter key to press.

A `views[]` entry may now declare `allowSendChat: true`, and that view's buttons run the turn on
press. Absent — as in every view shipped so far — the prompt is still a draft, so upgrading changes
nothing about what an existing view does. The host reads the declaration from the schema, never
from the message the sandboxed iframe posts up: the view's code composes the prompt, and letting it
also decide whether that prompt runs unreviewed would put both halves of the decision inside the
sandbox.

Two things came out of reviewing it that are worth naming on their own. **A view that navigates
its frame away no longer keeps the view's privileges** — nothing in the sandbox or the CSP stops a
view setting `location`, and the replacement document kept the frame's `contentWindow`, so a
foreign page could start an agent turn. Reproduced, then closed by counting the documents the frame
has loaded. **A view now reloads when its declaration changes**, not merely when its id does, so an
in-place schema edit cannot govern the previously-built document with the new policy.

One case remains open and is stated in the code: a redirect that runs while the view is still
PARSING is not caught, because that document's own load never fires. Closing it needs the action
message to prove which document sent it, which spans the three bootstrap copies and a protocol
bump. Both navigation cases require the view's own document to perform the redirect, and a view
that declares `allowSendChat` can call `startChat` directly, so this is containment after the frame
stops being the view rather than a boundary the declaration did not already cross.

#### The `firebase` pin from the sign-in regression is lifted (#2835, #3207)

`firebase` was pinned to an exact version, caret deliberately removed, because `@firebase/auth`
1.13.4 made `IndexedDBLocalPersistence` treat a hidden document as page teardown — the sign-in
popup backgrounds the opener, so the credential write on return threw with no retry path. Upstream
published the fix, and `firebase` had already moved to that line during a routine dependency sweep,
so the range is what changes. It was the last caret-less pin in either manifest.

Against the committed lockfile nothing moves. What the caret admits is an install that regenerates
the lockfile — and a fresh `npm install mulmoclaude`, which has no lockfile at all — taking
whichever 12.x satisfies the range. That third case is the substance: from the next `firebase`
release on, npm users receive it without it passing through a PR here.

#### Dependency refresh and steadier end-to-end tests (#3205)

Application, plugin, tooling and Cloudflare dev dependencies were refreshed across the workspace.
Alongside it, several browser tests stopped depending on network-idle timing: route checks now fail
promptly when an error banner appears, the Settings tests synchronise on the configuration response
rather than racing the modal, and the phase-C verification script navigates on `load` for pages
that never reach idle.

#### Published manifests caught up with their sources

`@mulmoclaude/core@4.10.0` and `@mulmoclaude/collection-plugin@4.8.0` carry the feature above.
`@mulmobridge/email@1.1.2` and `@mulmoclaude/email-plugin@2.0.3` are manifest-only patches: their
`imapflow` / `mailparser` / `nodemailer` ranges had moved in a dependency sweep without either
package being republished, so npm still advertised the old ones.

Note for anyone reading version history: the root `package.json` was left at 1.17.0 when 1.18.0
shipped. Both are 1.19.0 here, which is the lockstep the release flow expects.

Ships `@mulmoclaude/accounting-plugin@3.0.2`, `@mulmoclaude/chart-plugin@3.0.2`, `@mulmoclaude/collection-plugin@4.8.0`, `@mulmoclaude/common@1.3.0`, `@mulmoclaude/core@4.10.0`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@3.0.2`, `@mulmoclaude/html-plugin@4.0.2`, `@mulmoclaude/markdown-plugin@4.2.0`, `@mulmoclaude/markdown-utils@3.0.0`, `@mulmoclaude/mulmoscript-plugin@4.8.2`, `@mulmoclaude/shapescript-plugin@6.2.0`, `@mulmoclaude/spotify-plugin@2.0.1`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.18.0] - 2026-09-17

**Claude Code plugins work in the sandbox at last — their skills are discovered and addressable — and the five ways the sandbox mishandled host paths are closed.**

### Highlights

#### Skills shipped by an installed plugin are discovered (#3175, #3184)

Claude Code installs skills two ways: loose directories under `~/.claude/skills/`, and a
marketplace plugin whose tree carries its own `skills/`. Only the first was ever scanned.
Plugin skills now appear as a third scope, named `<plugin>:<skill>` exactly the way the CLI
addresses them — not cosmetic, because the manageSkills **Run** button dispatches
`/${skill.name}`, so a differently-named row would be clickable and dead.

Precedence is **project > user > claude-plugin**, so a plugin can never shadow a skill you
wrote, and the sidebar lists plugin skills after your own so the selection does not jump the
moment one is installed. A plugin set to `false` in `settings.json` contributes nothing. The
two by-name lookups skip the plugin scan unless the name is namespaced, which is what keeps a
user-skill invocation from paying the scan mid-turn.

#### The sandbox stopped mishandling host paths — in five different ways (#3186, #3191, #3194, #3198, #3200)

`#3184` could not confirm why `Skill` invocations were zero under Docker. `#3186` is the
answer, and it was worse than skills: **every** installed plugin was inert in the sandbox —
skills, slash commands, MCP servers and hooks — with no error and no warning. The CLI's two
ledgers record host absolute paths, which do not exist under the container's `HOME`.

The other four are the same mistake in different places, each one a rule applied to a path's
_spelling_ rather than to what the path actually is:

- a workspace path containing a backslash mounted an empty directory, and the agent's writes
  went to a phantom host directory (**#3191**);
- the system prompt told the agent it could read reference directories that were never
  mounted (**#3194**);
- a plugin registered from outside the config dir worked on the host and was inert in the
  sandbox, because no mount carried its tree (**#3198**);
- **a reference directory could be a symlink to a blocked location** — `~/notes -> ~/.ssh` was
  mounted into the container and served through `@ref/notes/…`, because the blocklist is
  lexical while Docker and the file API both follow the link (**#3200**).

Every Docker claim behind these was measured against the daemon rather than reasoned about.
The blocklist now lives in one place, `server/utils/sensitiveMountPaths.ts`, shared by plugin
trees and reference directories, and its contract states that it is **lexical** — so a future
caller that mounts a user-supplied path knows it must resolve first.

### Added

#### `@mulmoclaude/shapescript-plugin@6.0.0` — `manageShapeScript` asks for the gallery's CC BY 4.0 agreement

A public model in the gallery on mulmoserver is now licensed under CC BY 4.0
(receptron/mulmoserver#269), and its editor asks the owner to agree before publishing. The tool
asks the same way: `publish` of a public post, an `update` that makes a draft public, or an edit
of a public post that has no license yet, needs `acceptLicense: true` — the user's explicit
agreement, which the tool's prompt tells the model to ask for and never to pass on its own — and
is refused with `LICENSE_REQUIRED_MESSAGE`, before any upload, without it. A draft needs none.
The post document carries `license` (`"CC-BY-4.0"` or `null`), the host stamps
`licenseAcceptedAt` as a server time beside a grant, and `get` / `getList` answer both. Exported:
`SHAPE_LICENSE`, `SHAPE_LICENSE_LABEL`, `SHAPE_LICENSE_URL`, `licenseFor`,
`LICENSE_REQUIRED_MESSAGE`, and the `ShapeLicense` type.

**Breaking for hosts:** the `ShapeGalleryWriter` contract now requires `createPost` / `updatePost`
to stamp `licenseAcceptedAt` as `serverTimestamp()` beside a `license` (and to drop both when the
stored post is licensed already). A 5.x adapter would send the grant without its stamp and have
every public write refused by the gallery's rules — hence the major. The MulmoClaude adapter is
updated here; MulmoTerminal stays on 5.x until its adapter is.

#### `@mulmoclaude/shapescript-plugin@5.1.0` — Download GLB and STL; Copy moves to the source bar

The `presentShapeScript` view could save a model only as USDZ. Two more formats now sit beside
it in the header, built the same way in the browser from the APPLIED script and disabled by the
same rule while the editor holds unsaved edits:

- **Download GLB** — binary glTF, for the web, game engines and most 3D tools. Vertex-coloured
  meshes (`mesh { polygon { color … } }`, a `minkowski` result) keep their colours as `COLOR_0`;
  no material splitting is needed as it is for USDZ.
- **Download STL** — binary STL for slicers. Geometry only: hidden subtrees are pruned as they
  are on screen, and every vertex is baked into world space (a posed skinned mesh included) so a `position` / `orient` in the
  script lands where the viewport shows it.

The **Copy** button leaves the header for the right end of the **Edit ShapeScript Source** bar,
next to the text it copies; clicking it no longer toggles the editor open or closed.

Exported for hosts: `shapeScriptToGlb` / `sceneToGlb` / `GLB_MIME_TYPE` / `GLB_EXTENSION`,
`shapeScriptToStl` / `sceneToStl` / `STL_MIME_TYPE` / `STL_EXTENSION`, and `exportShapeScript`,
the shared parse → build → serialise → dispose step the USDZ exporter now runs through too. New
labels in all 8 locales.

#### `@mulmoclaude/shapescript-plugin@5.0.0` — `manageShapeScript` replaces `publishShapeScript`: one gallery tool with `publish`, `update`, `delete`, `get`, `getList`

The gallery had a way to post a model and, since 4.0.0, to update one — and no way to read one
back or to see what the user has posted. Rather than a third and fourth tool, the gallery is now
ONE tool with an `action`, the shape `manageCollection` has, and `publishShapeScript` is gone:

- `publish` — what `publishShapeScript` did without `id`: a new post, its URL answered.
- `update` — what it did with `id`, now explicit: the user's own post rewritten in place, only
  the fields given sent, the same conditional field-level patch as 4.0.0.
- `delete` — the user's own post removed: the document first, so it is gone from the gallery at
  once — conditional on the object ids the read saw, as an update is, so an edit that landed
  meanwhile is refused rather than deleted with its new objects left behind — then the script,
  the thumbnail and any reference photos of the document AS DELETED (`deletePost` answers it),
  so a photo the web editor swapped in meanwhile goes too; an object that will not go is a
  warning, since nothing links to it any more.
- `get` — one post's readable fields (title, description, keywords, prompt, aiModel, published,
  source, forkedFrom, authorName, the two server stamps as ISO strings, its URL — never the
  object ids) plus its ShapeScript source, downloaded from under the post's owner. Anyone's
  published post, or the user's own draft; another account's draft reads as absent, as the
  gallery shows it. `save: true` also writes the source as a new `.shape` under
  `artifacts/shapes/`, where `presentShapeScript` opens it, so a model can be fetched, edited
  and `update`d — or forked — in a round trip.
- `getList` — the user's own posts, drafts included, newest first, at most `limit` (default 20,
  up to 100): the gallery's own "My models" query, which the rules admit and the index serves.

`action` is the one required argument; what each action needs beyond it (`title` and a source for
`publish`, `id` for `update` / `delete` / `get`) the tool checks, since JSON Schema cannot. The
reads answer JSON (`{ post, script, savedPath }` and `{ count, posts }`); the writes answer a
sentence. Nothing runs without a Remote Host session, reads included, since the host reaches the
gallery only through it.

Major because the tool is renamed (`TOOL_NAMES.manageShapeScript`; a role granting
`publishShapeScript` grants nothing) and `ShapeGalleryWriter` gains three required members —
`deletePost(id, expect)`, `listPosts(uid, limit)` and `readScript(ownerUid, id, scriptId)` — with `readPost`
now required to answer `null` for a document the rules hide rather than throw. Every `PUBLISH_*`
export is `MANAGE_*` (`MANAGE_TOOL_TIMEOUT_MS` on `./render`), `executePublishShapeScript` is
`executeManageShapeScript`, and its result is a union by `action`. MulmoClaude's host adapter
supplies the three (a transactional delete, the `where("uid") + orderBy("createdAt", "desc") + limit`
query, and a Storage `getBytes` under the owner's path) and maps `permission-denied` on a read to
`null`; MulmoTerminal's `server/infra/shapescript-publish-tool.ts` needs the same before it takes
5.0.0.

#### `@mulmoclaude/shapescript-plugin@4.0.0` — `publishShapeScript` updates a published model by `id`

A new optional `id` argument — the tail of a post's gallery URL, or the id an earlier call
returned — rewrites that post in place under the same URL instead of publishing a second copy.
Only the account that published it can update it. The tool reads the post first and refuses one
whose `uid` is not the session's, naming the reason, where the gallery's rules would only say
"permission denied". With `id` every other argument is optional — a field given replaces the
post's (an explicit `""` clears `description` / `prompt` / `aiModel`), one omitted keeps it — so
`{ id, script }` swaps the model and `{ id, title }` renames it. The write is a field-level
patch of exactly what the call changes, never the whole document from the read, and it is
conditional: it applies only while the post still carries the owner and object ids the read
saw, so two edits racing on one post cannot put back or orphan each other's script object —
the loser is refused with `POST_CHANGED_MESSAGE` and its uploads are taken back out. A new
`script` / `path` uploads a new script object and thumbnail and removes the replaced ones once
the document carries the new ids; a refused rewrite takes the new ones back out and leaves the
post as it was. `title` and the source stay required for a NEW post, checked by the
tool since JSON Schema cannot say "required unless `id`" (`PUBLISH_SCHEMA.required` is now `[]`).

Major because `ShapeGalleryWriter` gains two required members, `readPost(id)` and
`updatePost(id, patch, expect)`; a host built against 3.x fails every update with `readPost is
not a function`. MulmoClaude's host adapter supplies both (a `getDoc`, and a `runTransaction`
that re-reads the post, refuses it unless it still matches `expect`, and applies the patch
field-level with a server `updatedAt` and no `createdAt`, which the rules freeze — never a
`setDoc`); MulmoTerminal's
`server/infra/shapescript-publish-tool.ts` needs the same two lines before it takes 4.0.0.

#### `@mulmoclaude/shapescript-plugin@3.1.0` — `publishShapeScript` records which AI model wrote the script

An optional `aiModel` argument — the model id the agent is running as, e.g. `claude-opus-5` —
lands on the post as its `aiModel` field (up to 80 characters), which the gallery's model page
shows as "Made with …". The tool's prompt asks the agent to pass it when it knows it. The gallery's
rules accept the key from receptron/mulmoserver#268 on; a host on this plugin against older rules
has its post refused, so deploy that first.

### Changed

#### `@mulmoclaude/shapescript-plugin@6.1.0` — the view's header stacks, and the three Download buttons become one menu

In a narrow pane the `presentShapeScript` header put the title and six buttons on one line: a
CJK title, which has no break opportunity, was squeezed into a one-glyph column, and the
buttons ran off the right edge. The title now sits on its own line (one line, ellipsised) with
the toolbar under it, sized to the chrome-row standard in `docs/ui-controls.md` (32px controls,
8px gaps) and wrapping rather than overflowing. **Download USDZ / GLB / STL** collapse into one
**Download** menu whose items carry a hint of what each format is for (AR Quick Look, web and
game engines, 3D printing). It is a disclosure rather than an ARIA `menu` (the items are plain
buttons next in tab order); Escape closes it and returns focus to the trigger, an outside click
closes it — tested with `composedPath()`, so it works inside MulmoTerminal's shadow-root
PluginFrame — and it closes itself when the export is withdrawn (an unsaved edit or a parse
error). The formats' `data-testid`s are unchanged;
they now live under `shapescript-download-menu`. `download` is a new message key in all eight
locales; the three `download*` keys now hold the hints.

#### `@mulmoclaude/shapescript-plugin@3.0.0` — `publishShapeScript` uploads the script as a Storage object

The gallery moved a post's ShapeScript source out of its Firestore document into a Storage
object beside the thumbnail (receptron/mulmoserver#266): the document carries `scriptId`, never
the text, and the rules there refuse a `script` field. The tool now uploads the script as
`text/plain` through a new `ShapeGalleryWriter.uploadScript` — required, hence the major: a
writer built against 2.x fails every publish with `uploadScript is not a function` — then the
thumbnail, then the document with its id, and takes both objects back out if the document is
refused. A host's transport budget for the tool is `PUBLISH_TOOL_TIMEOUT_MS` (on `./render`),
the render's plus a minute for the uploads. The cap moves from 900,000 bytes to
the Storage rule's 10 MiB, still measured in UTF-8 bytes. Both hosts stamp every object they
upload `Cache-Control: public, max-age=31536000, immutable`, as the gallery's own editor does.

**A host on the previous plugin cannot publish once the gallery's new rules are deployed** — the
write is refused, not lost — so update the plugin before, or with, that deploy.

### Fixed

#### Docker サンドボックス — ホストパスの扱い5件（#3186 #3191 #3194 #3198 #3200）

サンドボックスがホストのパスを「綴りのまま」扱っていたことに起因する一連の不具合。どれも
`server/` の変更なので、**npm 利用者には launcher の publish 経由でしか届かない**。

| #     | 症状                                                                                                                                | 原因                                                                                                                                                              |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #3186 | サンドボックスで**すべての**プラグインが無効 — skill・コマンド・MCP・hook が警告もなく全滅                                          | CLI の 2 つの台帳がホスト絶対パスを持ち、コンテナの `HOME` では ENOENT になる。台帳をコンテナ表記に翻訳して read-only で被せる                                    |
| #3191 | ワークスペースのパスにバックスラッシュがあると、agent の書き込みがホスト上の幻のディレクトリへ                                      | 全マウントが `\` を無条件に畳み、`:` で分割していた。`-v` と `--mount` は**相補的**（前者は `,` `"` を運べるが `:` を運べず、後者はその逆）なので、パスごとに選ぶ |
| #3194 | 参照ディレクトリがマウントされていないのに、システムプロンプトが agent に「読める」と告げていた                                     | マウント引数とプロンプトが同じ入力から別々に導出されていた。判定を 1 箇所に集約                                                                                   |
| #3198 | `plugin marketplace add <ローカルパス>` で入れたプラグインが、ホストでは動くのにサンドボックスで無効                                | 設定ディレクトリ外のツリーはどのマウントにも載っていなかった。`/mnt/plugin-src` に read-only で載せ、台帳をそこへ翻訳                                             |
| #3200 | **参照ディレクトリの symlink で遮断対象をマウント・閲覧できた** — `~/notes -> ~/.ssh` がコンテナに渡り、`@ref/notes/…` からも読めた | ブロックリストは字面判定（contract 上 lexical）なのに、Docker もファイル API も symlink を辿る。解決後のパスで判定し、解決後のパスを bind する                    |

#3200 と #3198 は同じ形の不具合で、いずれも実機の daemon で再現を確認したうえで修正している
（`-v <symlink>:/mnt/…:ro` がリンク先の中身をコンテナに出すことを計測）。ブロックリストは
`server/utils/sensitiveMountPaths.ts` に集約され、プラグインツリーと参照ディレクトリの両方が
同じ規則を使う。この helper は **lexical** であることを contract として明記してあるので、
今後マウントする呼び出し側は必ず自分で解決してから問い合わせること。

#### `@mulmoclaude/shapescript-plugin@6.2.0` — the render page's navigation no longer inherits Puppeteer's default (#3201)

`renderShapeScriptSheet` gave the browser launch and the rasterisation each an explicit budget and
left the render page's NAVIGATION on Puppeteer's 30 s default — the one number
`LAUNCH_TIMEOUT_MS`'s own comment says the others are explicit in order not to inherit. On a loaded
CI runner that page load does not always finish inside it: five of the last twelve Windows daily
runs downstream, and a required pull-request check, failing only as `TimeoutError: Navigation
timeout of 30000 ms exceeded` with nothing naming this package (receptron/mulmoterminal#2095).

It is not a network wait. `serveRenderAssets` answers every request from disk through interception,
so what the page load waits for is Chromium parsing and evaluating three.js under software GL —
about a second on a developer machine.

`NAVIGATION_TIMEOUT_MS` is now passed to `page.goto` and exported, and `RENDER_BUDGET_MS` becomes
launch + navigation + render. That second half is part of the fix rather than bookkeeping: a phase
missing from the sum is a host transport sized to less than the work it waits for, which is what
the constant exists to prevent. `RENDER_TOOL_TIMEOUT_MS` and `MANAGE_TOOL_TIMEOUT_MS` derive from
it and move with it.

A host could not work around this — `RenderShapeScriptOptions` carries no timeout, so MulmoTerminal's
only lever was retrying the whole render (receptron/mulmoterminal#2096, a bridge until this ships).

#### `@mulmoclaude/collection-plugin@4.7.0` — a Canvas card could not keep a custom collection view (#3061)

Picking a custom view on a `presentCollection` card held until the card next mounted —
reselecting the session put it back on the table. The card's restore state
(`viewState.view`, kept on the tool result) was narrowed to the three built-in modes on the
way out, so `custom:<id>` was written as `"table"`. The reading half had accepted a custom
mode all along; only the writing half dropped it.

It was a degree worse than "not saved". `loading` is a dependency of the persist watch, so
the card wrote `view: "table"` of its own accord once the collection resolved — and a card's
`initialView` outranks the slug's stored preference, so a custom view chosen on the standalone
`/collections/:slug` page was overwritten by the card too.

`viewState.view` is now the full `CollectionViewMode`, and both restore paths — the slug's
localStorage preference and the card's own state — share one guard, `isCollectionViewMode`,
instead of each deciding separately what a mode may be. A `custom:<id>` the schema no longer
declares still collapses to the table at render time (`resolveActiveViewMode`), so a stale
value is safe to carry. `builtInViewOrTable` had no caller left and is gone.

Fixed in #3141; the app carries it from that merge on. The minor rather than a patch is the
emit: `CollectionView`'s `viewStateChange` payload widens from `BuiltInViewMode` to
`CollectionViewMode`, and that component is exported. Nothing outside the plugin listens to it
today — a host that mounts `CollectionView` standalone never sees the event at all, it is
emitted only in embedded mode — so no consumer has to change.

#### `@mulmoclaude/shapescript-plugin@2.7.1` — `publishShapeScript` allows a script of 900k bytes

The tool refused a generated model of 234,796 characters with "the gallery allows 100000". The
gallery's cap is now 900,000 UTF-8 bytes (receptron/mulmoserver#264) — bytes because Firestore's
1 MiB document cap is in bytes and a script with Japanese comments is up to three bytes per
character —
and the plugin's mirrored limit, the one that lets the tool say why before a write that would fail
as a bare permission error, moves with it and measures the same way.

### Package releases

Ships `@mulmoclaude/accounting-plugin@3.0.2`, `@mulmoclaude/chart-plugin@3.0.2`, `@mulmoclaude/collection-plugin@4.7.1`, `@mulmoclaude/common@1.3.0`, `@mulmoclaude/core@4.9.4`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@3.0.2`, `@mulmoclaude/html-plugin@4.0.2`, `@mulmoclaude/markdown-plugin@4.2.0`, `@mulmoclaude/markdown-utils@3.0.0`, `@mulmoclaude/mulmoscript-plugin@4.8.2`, `@mulmoclaude/shapescript-plugin@6.2.0`, `@mulmoclaude/spotify-plugin@2.0.1`, `@mulmoclaude/x-plugin@1.0.4`.

#### `@mulmoclaude/*` 12 本 + `@mulmobridge/relay` — 公開 manifest が source とずれていた分を上げる

コード変更は無く、**npm に公開される manifest のフィールド**（`dependencies` /
`peerDependencies`）だけが tag からずれていた 13 本。どれも patch。

| 種類                  | パッケージ                                                                                                                               | 中身                                                                                                                                                                |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **peer 移動 + range** | `accounting-plugin@3.0.1` `html-plugin@4.0.1` `markdown-plugin@4.1.1` `mulmoscript-plugin@4.8.1` `spotify-plugin@2.0.1` `x-plugin@1.0.4` | #3117 で `@mulmoclaude/common` を `dependencies` から `peer` + `dev` へ移した分。npm 上の 6 本は今も `dependencies` 版なので、**この publish で初めて利用者に届く** |
| range のみ            | `chart-plugin@3.0.1` `collection-plugin@4.6.1` `google-plugin@3.0.1` `shapescript-plugin@2.7.1`                                          | `@mulmoclaude/core` のレンジ（`^4.1.0` → `^4.9.2` など）                                                                                                            |
| range のみ            | `markdown-utils@2.2.1`                                                                                                                   | `common` `^1.2.0` → `^1.3.0`、`dompurify` `marked`                                                                                                                  |
| range のみ            | `email-plugin@2.0.1`                                                                                                                     | `mailparser` `nodemailer` `zod`                                                                                                                                     |
| range のみ            | `relay@1.0.6`                                                                                                                            | `client` `^1.0.2` → `^1.2.0`、`common` `^1.2.0` → `^1.3.0`                                                                                                          |

**上げていないもの**: `devDependencies` しか動いていない package（npm は publish しない）と、
`src/` が動いていて別途上げた bridge 25 本（別 PR）。launcher 自身の `version` は
`chore(release)` では触らない規則どおり据え置きで、**レンジだけ**を sweep した。

`markdown-utils` に伴い `@mulmoclaude/core` と `markdown-plugin` のレンジも上げた
（最終的な値は下の 3.0.0 の項を参照）。その後 4.9.3 が公開されたので、core は
4.9.4 を別途出す（下の項）。

#### `@mulmoclaude/markdown-utils@3.0.0` — コピーボタン / 表示のなりすまし対策 / mermaid 12 (#3125, #3151, #3164, #3166)

**major の理由は peer の変更**。`mermaid` の `peerDependencies` が `^11.16.1` → `^12.0.0`
になり、公開済みの 2.2.1 がサポートしていた mermaid 11 が範囲から外れる。
`peerDependenciesMeta` は無い hard peer なので、11 を入れたまま上げると解決できない。
番号は #3125 の時点で 2.3.0（新規 export → minor）と決めていたが、その後に #3166 が
peer を動かしたので major に改めた。npm 上でこのパッケージを宣言しているのは
`@mulmoclaude/core` / `markdown-plugin` / launcher の 3 本だけで、どれも既に
mermaid `^12.0.0` を宣言している。

中身は 4 本:

- **#3125 — コードブロックのコピーボタン**: `codeCopyExtension`（marked の `code`
  renderer。fence にコピーボタンごと描画する）と `codeCopyClipboard`（document ごとに
  1 つの委譲クリックリスナ）を新規 export。
- **#3151 — 著者の raw HTML が描画結果に重なれない**: `rawHtmlPolicy` を新規 export。
  markdown 側が書いた生 HTML から `class` / `style` を落とし、CSS で本文の上に別の内容を
  重ねてコピーボタンに隠れたテキストを掴ませる経路を塞ぐ。HTML の tokenizer と同じ
  読み方（タグ名の終端、属性の区切り、bogus comment、`<!-->` / `--!>`、`<?…>`）で
  タグを走査する。
- **#3164 — `[[wiki-link]]` を marked 拡張に**: 文字列置換をやめたことで #3151 が入れた
  nonce 機構（`APP_MARKUP_ATTR` ほか）が不要になり、`rawHtmlPolicy` から 114 行削除。
- **#3166 — mermaid 12**: `mermaid.initialize` に `layout: "dagre"` と `look: "classic"`
  を足して 12 以前の見た目を固定した（ピンを外すと 8 種中 5 種の図が色・レイアウトごと
  引き直される）。

レンジは `@mulmoclaude/core` / `markdown-plugin` / launcher の 3 箇所すべてを `^3.0.0` に
sweep 済み。

#### 依存レンジが npm に反映されていなかった 37 本を出す

publish 済みの manifest が、その後に動いた依存レンジを反映しないまま止まっていたもの一式。
**コード変更は無く、公開される `dependencies` / `peerDependencies` だけが tag からずれていた**
ので、どれも patch（既に版が先行していた 3 本はその版のまま）。

判定は `audit:releases` に任せた（変更ファイルが実際に tarball に入るかを知っているのは
これだけで、`protocol` と `webhook-runtime` は変更が `eslint.config.mjs` / `tsconfig.json`
だけなので clean のまま据え置き）。適用は `scripts/packages/bump-pending-releases.mjs`、
公開は `scripts/packages/publish-pending.mjs` が依存順に回す。

| 種類                     | パッケージ                                                                                                                                                                                                                                                     | 中身                                                                                                                                                                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 版が先行済み             | `client@1.3.0` `chat-service@1.2.0` `telegram@1.2.0`                                                                                                                                                                                                           | src が動いていて版だけ上がっていた。**`client` が未公開のまま 28 ブリッジが `^1.3.0` を宣言していた**ので、これを先頭に出す                                                                                                     |
| patch（ブリッジ 26 本）  | `bluesky` `chatwork` `discord` `email` `google-chat` `irc` `line` `line-works` `mastodon` `matrix` `mattermost` `messenger` `nostr` `rocketchat` `signal` `slack` `teams` `twilio-sms` `viber` `webhook` `whatsapp` `xmpp` `zulip` `cli` `mock-server` `relay` | `@mulmobridge/client` のレンジ `^1.2.0` → `^1.3.0`。`email` は `imapflow` `nodemailer` の major も、`mock-server` は README も反映                                                                                              |
| patch（プラグイン 8 本） | `accounting@3.0.2` `chart@3.0.2` `collection@4.7.1` `email@2.0.2` `google@3.0.2` `html@4.0.2` `mulmoscript@4.8.2` `shapescript@5.1.1`                                                                                                                          | `@mulmoclaude/core` のレンジ（`^4.9.2` / `^4.9.3` → `^4.9.4`）。`collection` は `zod`、`email-plugin` は imapflow 2 への型追従と、日付が壊れていても list が落ちない `envelopeDateIso`（公開 entry からは出ていないので patch） |

launcher (`mulmoclaude`) の `version` は `chore(release)` では触らない規則どおり据え置き。
アプリ本体（`server/` / `src/`）が npm 利用者に届くのは `/publish-mulmoclaude` 経由なので、
そちらは別途。

#### `@mulmoclaude/markdown-plugin@4.2.0` — コピーボタンとなりすまし対策をプラグイン側で配線する (#3125, #3151)

`markdown-utils@3.0.0` が出した拡張を、markdown ビューの `marked` に登録する側の変更。
新機能なので minor。

- `View.vue` が `rawHtmlPolicyExtension` → `codeCopyExtension` → `mermaidExtension` の順に
  登録する。mermaid を最も外側に残すのが要点で、`mermaid` fence はコピーボタンを拾わずに
  プレースホルダへ届き、それ以外の fence が mermaid から下へ落ちてくる。
- ボタンの文言は `setCodeCopyLabelProvider` でホストの i18n に繋ぐ。`useT` は `inject` 経由
  なので setup スコープでしか配線できず、モジュール直下の `marked.use` の隣には置けない。
- `installCodeCopyHandler(document)` はホストが既に同じ document にリスナを入れていれば no-op。
  ガードがモジュール状態ではなく document 側にあるので、このパッケージが 2 つバンドルされても
  効く。
- i18n キー `codeCopyLabel` / `codeCopiedLabel` を 8 ロケールすべてに追加。
- `style.css` にボタンのスタイルを追加。

レンジは launcher の 1 箇所を `^4.2.0` に sweep 済み（このパッケージを宣言しているのは
launcher だけ）。

#### `@mulmoclaude/core@4.9.4` — npm の core が markdown-utils 2.x を掴んだままだった

コード変更は無い。公開済みの `core@4.9.3` は
`"@mulmoclaude/markdown-utils": "^2.2.1"` を宣言していて、caret は major をまたがない
ので、**npm 経由の利用者は 3.0.0 を受け取れない**。core を出さない限り #3125 / #3151 /
#3164 / #3166 が届かないので、manifest だけの patch を出す。

- `@mulmoclaude/markdown-utils` `^2.2.1` → `^3.0.0`
- あわせて `@duckdb/node-api` `js-yaml` `zod` `@types/node` のレンジも tag からずれていた分を反映

`src/wiki/render.ts` の `extraAttrs` 引数も削除した。#3151 が「アプリが出した markup だと
証明する」ために足したものだが、#3164 で `[[wiki-link]]` が marked 拡張になり、
nonce 機構ごと不要になっていた。呼び出し側は 0 件（MulmoTerminal も 1 引数呼び出し）で、
削除後のファイルは **4.9.3 が公開した内容とバイト一致**する。

レンジは 8 プラグイン（peer + dev）と launcher の 17 箇所すべてを `^4.9.4` に sweep 済み。

#### `@mulmobridge/*` — 25 ブリッジが #3084 の常駐プロセス堅牢化を受け取る

`installProcessGuards` を入れた 24 ブリッジを **minor**、出力の責務が `createBridgeClient` に
移った `@mulmobridge/cli` を **patch** で上げる。どれも利用者から見える挙動が変わる:

- **SIGINT / SIGTERM** で `[<transport>] SIGTERM — shutting down` を出して exit 0。従来は
  SIGTERM で**無言で即死**していた（Windows には catchable な SIGTERM が無いので対象外）
- **unhandledRejection / uncaughtException** をログに出してから終了する
- 受信型 9 ブリッジ（`google-chat` / `line` / `line-works` / `messenger` / `teams` /
  `twilio-sms` / `viber` / `webhook` / `whatsapp`）は `listenWebhook` 経由になり、**ポートを
  打ち間違えると警告して exit(1)**、bind 失敗時に「listening」と嘘をつかない

上げる 25 本:

| bump  | パッケージ                                                                                                                                                                                                                                                       |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| minor | `bluesky` `chatwork` `email` `google-chat` `irc` `line` `line-works` `matrix` `mattermost` `messenger` `nostr` `rocketchat` `signal` `slack` `teams` `telegram` `twilio-sms` `viber` `webhook` `whatsapp` `xmpp` `zulip` を 1.1.0、`discord` `mastodon` を 1.2.0 |
| patch | `cli` を 1.0.2                                                                                                                                                                                                                                                   |

ブリッジは他のどの workspace からも宣言されていない（利用者が直接 install する末端バイナリ）ので、
range の sweep は発生しない。依存する `@mulmoclaude/common@1.3.0` と
`@mulmobridge/webhook-runtime@1.2.0` は公開済み、`@mulmobridge/client@1.2.0` は**未公開**なので、
**client を先に publish する**こと。

### Added

#### `@mulmoclaude/shapescript-plugin@2.8.0` — Copy button in the `presentShapeScript` view

The view's header gains a **Copy** button, between Grid and Download USDZ, that puts the
ShapeScript source on the clipboard and reads "Copied" for a moment. It copies the text as shown
in the source editor — unapplied edits included — since that is what the user is looking at. The
feedback timer is cleared on unmount, and a clipboard write still pending at unmount is ignored.
Localised across all 8 locales.

#### 設定しておけばサーバと一緒にブリッジも起動する (#3080)

`yarn telegram` はサーバを立て直すたびに手で立て直しになる。`config/bridges.json` で
有効にしておけば、**サーバのプロセス内で**ブリッジが起動するようにした。まず `telegram`
1 本で、残り 24 本は後続 PR。

```jsonc
// <workspace>/config/bridges.json — オン/オフだけ。認証情報は .env のまま
{ "bridges": { "telegram": { "enabled": true } } }
```

**新しいコアは足していない。** `packages/chat-service/src/relay.ts` は自身を
「HTTP (router) と socket.io の両 transport が呼ぶ共有コア」と書いていて実際そうなので、
プロセス内経路はその `RelayFn` の **3 つ目の呼び出し元**になるだけ。副産物として
**ポートもトークンも要らない** — HTTP を 1 往復しないので、#3078（ブリッジがサーバの
ポート／トークンを見失う）がこの経路では構造的に起きない。

- `createInProcessBridgeClient`（`@mulmobridge/client`）が既存の `BridgeClient` を満たす。
  実装すべき面が小さいことは測ってある: 25 本が使うのは `send`（25）/ `onPush`（25）/
  `onTextChunk`（2）/ `close`（1）だけで、`socket` エスケープハッチの利用は **0 本**。
  その `socket` は null ではなく **throw** する — 誰も触っていない以上、最初に触る人は
  成り立たない前提で書いているので、無関係な TypeError で気づくより良い
- `chatService.registerInProcessBridge` が server → bridge の push を配る。プロセス内
  ブリッジは常に live なので queue には積まない
- **起動失敗はサーバを止めない**（Relay の既存挙動に合わせた）。トークン欠落・未変換の
  transport・壊れた設定エントリ・**読めない設定ファイル**（EACCES 等、`loadJsonFile` が
  ENOENT 以外を rethrow する経路）はそれぞれログに出て、他のブリッジとサーバは動き続ける。
  **push ハンドラの同期 throw も封じ込める** — `pushToBridge` はルートハンドラやスケジューラの
  スタック上で走るので、ブリッジのバグがそこへ抜けるとサーバが落ちる
- ブリッジ本体は `packages/bridges/telegram/src/start.ts` に移した。`env` を読まず
  `process.exit` も呼ばず、**throw する**。CLI 側はそれを受けて今までどおりのメッセージと
  exit code を出す。**CLI の挙動は変えていない**: 起動失敗 5 経路を変更前後で実行して
  出力と exit code が 1 バイト差も無いことを確認した

公開面が変わった 3 本を上げた: `@mulmobridge/client@1.3.0`（`createInProcessBridgeClient`）、
`@mulmobridge/telegram@1.2.0`（`./start` subpath）、`@mulmobridge/chat-service@1.2.0`
（`registerInProcessBridge`）。前 2 つは **#3116 で直したドリフトゲートが自分の PR で捕まえた**。
3 つ目はゲートには見えない — module の export 名ではなく**返り値オブジェクトのメソッド**が
増えたケースで、これは今のゲートの測り方の外側にある。

bridge パッケージは launcher の **`optionalDependencies`** に置いた。`server/` は launcher
経由で配布されるので、そこから動的 import するパッケージは launcher が宣言していなければ
npm ユーザーに届かない（smoke の `deps` ステージが指摘した）。`deps.mjs` 自身が
「optionalDependencies satisfies a dynamic import with try/catch」と書いている形に合わせている。

使い方は [`docs/in-process-bridges.md`](in-process-bridges.md)、詰まったときの診断は
`error-recovery.md` に追加した節にある。

#### `@mulmoclaude/shapescript-plugin@2.7.0` — `publishShapeScript` posts a model to the gallery

A new tool, `publishShapeScript`, posts a ShapeScript model to the public gallery on mulmoserver
(server.mulmocast.com/shapes) under the user's own Google account and answers the model's URL. It
takes the same source as `presentShapeScript` (inline `script` or `path`), a title, an optional
description, keywords and the prompt the model was made from, and `published: false` for a draft.
The post is a Firestore write over the remote-host session — the server already signs into
mulmoserver's Firebase as the user for the phone remote — so no new endpoint or credential exists;
with Remote Host disconnected the tool says how to connect it. A thumbnail is rendered with the
same headless Chromium `renderShapeScript` uses and attached when the host has one; without it the
post lands without a picture, and a refused write takes an uploaded thumbnail back out. The post
document's shape, its key set and the keyword normalisation are the plugin's and pinned by test,
since mulmoserver's rules refuse any other shape. The tool's prompt tells the agent to publish only when
asked: a post is public under the user's name.

#### Settings → Model でチャットのモデルを選べる (#2923)

MulmoClaude は `claude` を `--model` なしで spawn していたため、モデルは常に
`~/.claude/settings.json` から解決されていた。このファイルは VS Code / Cursor の Claude Code
拡張が `/model` の選択を保存する先でもあるので、**そちらで切り替えると MulmoClaude のモデルも
一緒に変わり**、画面には何も出なかった。意図しない価格帯のモデルで動き続ける、あるいは調査主体の
ロールが最上位モデルの週次枠を食い潰す、という形で表面化する。

`AppSettings.chatModel` を設定すると、その値だけが `--model <alias>` として渡る。受け付けるのは
ファミリーエイリアス `opus` / `sonnet` / `haiku` のみで、`claude-opus-4-8` のような固定 ID は
400 で弾く — 保存した選択が新しい世代へ自動追随してほしいため。**未設定は現状どおりフラグ省略**
（共有ファイルに追従）なので、既定の挙動は変わらない。既存の `effortLevel` (#1323) と同じ経路・
同じ null センチネル方式に載っている。

`config/settings.json` の `chatModel` が live な値で、`bug-report-faq.md` の
「MulmoClaude is answering with a different model than I expected」がそこを指す。

### Changed

#### Node 22 が下限になって解けた依存 — `matrix-js-sdk@42` / `google-auth-library@11`

`engines` が `>=22.19` になったので取り込めるようになった 2 本。上げなかったものと、その理由も
残しておく（どれも「上げる利得が無い」であって「危なくて上げられない」ではない）。

- **`matrix-js-sdk` 41.9.0 → 42.3.0** — 実コードの変わる唯一の更新。42 の破壊的変更は
  Matrix v1.18 OAuth2 API 対応と `getContentUri` 削除だが、`packages/bridges/matrix/src/index.ts`
  は `accessToken` 認証で、どちらの経路にも乗っていない。使用 API 面
  (`createClient` / `RoomEvent.Timeline` / `MatrixEvent.getType|getSender|getContent` /
  `Room.roomId` / `startClient` / `sendTextMessage`) を 42.3.0 の実物に対し strict で型チェックし、
  通ることを確認済み。**このブリッジにはテストが無い** (`"test": "echo no tests yet"`) ので、
  実挙動の担保は型のみ。
- **`google-auth-library` 10.9.1 → 11.0.2** — v11 系列の `build/` は 10.9.1 と**全バイト同一**
  (92 ファイル、ハッシュ一致)。major の中身は `engines` を `>=18` から `>=22` に上げたことだけで、
  API 差分は無い。上げる意味は将来側で、10.x は 10.9.1 で打ち止め、以後の修正は 11.x に乗る。
  **代償として `packages/core/node_modules` に 1.8MB のネスト**が生まれる — `@google/genai`
  (`^10.3.0`) と `google-gax` (`^10.1.0`) が 10.x に上限を掛けているため。`GoogleGenAI` は
  `apiKey` だけで生成され core の `OAuth2Client` は外に出ないので、2 つのコピーが `instanceof` や
  モジュール状態で干渉することはない。`@google/genai` が `^11` に移れば重複は自然に解消する。

上げなかったもの:

- **`undici` 8** — この repo は undici を import しておらず root の `resolutions` ピン専用。
  advisory は 0 件でピンの目的は 7.29.x で達成済みな一方、8 を強制すると `discord.js` /
  `@discordjs/rest` (`^6.27.0`)、`@slack/socket-mode` (`^7.0.0`)、`jsdom` (`^7.25.0`) を宣言範囲を
  越えて引っ張り、`miniflare` の exact ピン `7.29.0` まで上書きする。8 の破壊的変更
  ("remove legacy handler wrappers" / "enable h2 by default") はまさにそれらが触る内部。
- **`which` 7** — 7.0.0 の中身はサポート Node 範囲を狭めたことそのもので機能差分が無く、
  範囲 `^22.22.2 || ^24.15.0 || >=26.0.0` が Node 23.x / 24.0–24.14 / 25.x を除外するため、
  下限をどこに置いても宣言上の穴が残る。用途は `server/system/optionalDeps.ts` の PATH 探索 1 箇所。
- **`mermaid` 12** — 既定レイアウトが同梱 ELK、テーマ/look が redux-color/neo に変わり、既存の図が
  引き直されて色が変わる。目視確認の要る独立した作業。

#### Node.js の下限を 20.12 → 22.19 に引き上げ

`google-auth-library@11` と `matrix-js-sdk@42` が Node >= 22 を要求するようになり、20.x のままでは
取り込めない。取り込む 2 本の要求は `>=22` なので **`>=22.19` は厳密な必要値ではなく判断**で、根拠は
(1) `node:sqlite` (>= 22.5) を内包し sqlite storage が「条件付きで動く機能」から「常にある機能」に
なる、(2) `mermaid@12` (>= 22.12.0) の道を開けておき engines をもう一度動かさずに済む、
(3) `which@7` が `^22.22.2` を要求するようにエコシステムの要求はもっと上にある、
(4) 22.19.0 自体が約 1 年前 (2025-08-28) のリリースで、22.x を常識的に追っていれば既に満たす線。

- `engines.node` を root と `packages/mulmoclaude` の両方で `>=22.19` に。
- 起動をハードにブロックする launcher の `REQUIRED_NODE` も同じ値へ。両者のズレは
  `test/utils/launcher/test_preflight.ts` の drift テストが落として教える。
- `which@7` は**上げない**。7.0.0 の変更内容はサポート Node 範囲を狭めたことそのもので機能差分が無く、
  範囲 `^22.22.2 || ^24.15.0 || >=26.0.0` が Node 23.x / 24.0–24.14 / 25.x を除外するため、
  下限をどこに置いても宣言上の穴が残る。用途は `server/system/optionalDeps.ts` の PATH 探索 1 箇所。
- 副作用として **`node:sqlite` (Node >= 22.5) が下限に含まれた**。lazy import と degradation は
  「そのモジュール抜きでビルドされた Node」向けの防御として残すが、`sqliteStore.ts` /
  `backendAvailability.ts` / `docs/shared-utils.md` / `assets/helps/error-recovery.md` の
  「app の floor は 20.12」という記述はすべて事実と合わなくなったので直した。

#### `@mulmoclaude/core@4.9.2`

`assets/helps/error-recovery.md` の sqlite セクションが上の下限変更で事実と食い違うため。export も
挙動も変わらない（エージェントはツール失敗時にこのファイルを読むので、記述は npm 経由で届く必要がある）。
宣言 range を **17 / 9 ファイル** sweep — launcher の `dependencies` と 8 プラグインの
`devDependencies` + `peerDependencies`。launcher 自身の `version` は不変。

### Fixed

#### `yarn dev --<flag>` did nothing at all, for every flag (#3113)

All six toggles in the CLI-flag registry were silent no-ops on `yarn dev`, while
`docs/developer.md` and the bundled `helps/sandbox.md` said they worked — since #1089.
`dev` was a compound `a && b && c` script in package.json, and yarn appends a script's
trailing args to its LAST command only, so the flag landed on `concurrently`, which
drops what it does not recognise. Both halves measured rather than reasoned:

```
$ yarn chain --allow-multiple-instances     # "node show.js A && node show.js B"
A argv=[]
B argv=["--allow-multiple-instances"]

$ concurrently -n a -k "node -e '…print argv…'" --allow-multiple-instances
[a] child argv= []
```

`yarn dev` now runs through `scripts/dev.mjs`, which translates the flags to env
before the first step, so every step of the chain inherits them. The step commands
are the same strings package.json held, run by the same shell, so the no-flag path
is unchanged. `dev:debug` and `dev:full-build` go the same way.

An unrecognised flag is now **refused** with the list of valid ones, rather than
ignored — ignoring it is the same bug one typo removed.

#### The publish-drift gate was scanning 4 packages and counting the wrong thing (#3116)

`scripts/mulmoclaude/drift.mjs` exists to refuse one specific state: a new runtime export shipped
at an unchanged version, so npm keeps serving a tarball without it and consumers crash at runtime
with "does not provide an export named …". It did catch that for `@mulmobridge/client` in #3110.
It could not have caught it for the other two packages in the same change, and three separate
reasons were measured rather than guessed:

**Which packages.** It read the launcher's `dependencies` and kept the `@mulmobridge/*` ones —
four packages: `chat-service`, `client`, `protocol`, `web-push`. That leaves out
`@mulmoclaude/common` (declared by 32 other workspaces), `@mulmobridge/webhook-runtime` (9),
`@mulmoclaude/core` (8), `@mulmoclaude/markdown-utils` (2) and `@receptron/task-scheduler` (1).
#3109 added `asInt` / `PORT_RANGE` to common and `listenWebhook` to webhook-runtime at unchanged
versions, and the gate passed. The set is now every publishable workspace another workspace
declares — 20 today — discovered from the `workspaces` globs, so a bridge under
`packages/bridges/<name>` or a package whose directory does not match its name
(`@receptron/task-scheduler` lives in `packages/scheduler`) is no longer unreachable.

**What to compare.** It compared the local `src/index.ts` against the published `dist`, which only
holds when dist mirrors src one-to-one — a tsc build. For a vite-bundled package it is nonsense:
`@mulmoclaude/x-plugin`'s src has 6 export lines and its dist has 1, so the old metric called it
**drifted** while it was byte-identical to what npm serves, and `@mulmoclaude/core` came out 229
against 30. The comparison is now local **built** dist against published dist, the same relative
path on both sides, so the build system cannot skew it. The smoke workflow already runs
`yarn build:packages && yarn build` first; a missing local dist is reported as `skipped`, never as
clean.

**What to count.** Lines cannot see a bundle's surface. `x-plugin`'s entire public API is one line —
`export { extractTweetId, formatTweet, readUrlArg, readXPost, searchX, tweetBody };` — so a seventh
name added there leaves the count at 1 and the gate passes. The unit is now the set of exported
**names**, per `exports` subpath, which is also what lets the gate say WHICH export is new instead of
"the count went up by one". An `export * from` barrel is followed into the files it re-exports, on
both sides, so a bundle that puts its whole surface behind one barrel is still compared by name; the
line-count fallback is left for the case where a re-exported file cannot be read at all. A wildcard
subpath (`"./*": "./dist/*.js"`) is skipped with a reason, and so is a CommonJS entry — `exports.x =`
has no `export` statement to read, and zero names on both sides is not a match.

Measured on this tree: 20 packages, 16 `ok`, 4 `pending-publish` (`common`, `webhook-runtime`,
`client`, `core` — the four genuinely awaiting publish), 0 `drifted`. The three false positives the old
metric produced are gone, and `client`'s report now names `resolvePublishedApiUrl` — a third
unpublished export that #3115's review had to find by hand.

The workflow trigger moved with it. `mulmoclaude_smoke.yaml` only ran for
`packages/{mulmoclaude,protocol,client,chat-service}`, so a PR touching `@mulmoclaude/common` never
started the job at all: widening the scan set does nothing while the trigger stays narrow.

Fourteen more holes came out of the cross-review, each reproduced before it was fixed, and they share a
shape: **a wrong or empty answer that reads as clean**. The parser now enumerates what it CAN model —
a brace list without comments, `default`, a declaration, `type`/`interface` — and marks every other
`export` statement opaque, because three consecutive findings were each "it silently drops one more
shape" and a ban-list has no last case. Concretely:

- **A published subpath that 404s is drift, not a skip.** Adding `{ "./new": "./dist/new.js" }` at an
  unchanged version is a consumer-visible addition — `import "pkg/new"` fails after a plain install —
  and the old code skipped that entry, so the package reported `ok` as long as `.` compared cleanly.
  Transport failures (5xx, 429, timeouts) still skip: they say nothing about the package.
- **A non-JS `exports` target no longer counts as a comparison.** Eight of the twenty scanned
  packages export a `./style.css`, so an unbuilt package had its JS entry skipped, its stylesheet
  "compared", and the whole package reported `ok`.
- **The parser never guesses a name it cannot read exactly.** `export { a as "string name" }` (ES2022
  arbitrary module namespace names) reported `a`, and `export { café }` reported `caf` under an
  ASCII-only pattern — a name the package does not export is worse than a coarse comparison.
- **An opaque entry still compares the names it could read.** The fallback used to replace the name
  comparison with a line count, so `export * from "./x.js";export { newThing };` was clean against
  `export * from "./x.js";` — one line on each side, the added name discarded.
- **A subpath whose `exports` conditions resolve to no file is reported, not substituted.** A nested
  `{ node: { import: … } }` block was dropped entirely, and a types-only entry fell back to the
  package's `main` — comparing a different file's export surface.
- **A CommonJS entry was "compared" as zero names against zero names.** A `require`-only subpath has
  no `export` statement at all, so the metric read an empty set on each side and called it a match.
  It is skipped with a reason now; a dual package is still compared through its `import` condition,
  which `resolveConditionTarget` prefers.
- **A `;` inside a string literal invented a statement.** Splitting a minified line on every `;`
  turned `export const a = "x;export const b = 1"` into two statements and registered `b` — a name
  the module does not have — as a local-only export, i.e. drift. One string-aware scanner now backs
  the `;` split, the `,` check and the bracket tracking.
- **An unreachable file inside the barrel walk read as a missing export.** Only the entry fetch told
  a 404 from a 5xx, so a registry hiccup on a re-exported chunk reported the local tree as
  **drifted** — a red gate no code change can fix. Absence still degrades to the coarse comparison;
  a transport failure skips.
- **The `require` branch was invisible, so a partial verdict read as a whole one.** `exports`
  conditions resolve to ONE target and `import` wins, and 48 of the scanned subpaths publish a
  distinct `.cjs` — an unmentioned surface. Each verdict line now names them
  (`31 require branch(es) NOT compared`). They are reported rather than parsed on purpose: a CJS
  reader's failure mode is an EMPTY name set, which is "0 names on both sides is a match" — the bug
  this whole round removed. Measured before deciding: an 8-line reader over the real tree read 0
  names for 10 of 48 subpaths, because rollup comma-chains its `exports.x =` assignments. The gate
  is ESM-only by design, and now says so where the verdict is read. The version bump a real ESM
  drift forces republishes both formats anyway, since one build emits both from one entry.

- **A bump with no API change was not a release blocker, and it is.** `pending-publish` was only
  assigned when the export set had grown, so a patch release reported `ok` and `--release` let it
  through — while every consumer already declares `^<local>`, a version npm does not serve, which is
  the ETARGET failure release mode exists to stop. It was live: `@mulmoclaude/core@4.9.1` printed a
  clean line. The status now follows the version alone, non-fatal on a PR and fatal under
  `--release`, which is why the count above reads 4 rather than 3.
- **A new `exports` subpath pointing at an already-published file read as clean.** The gate
  enumerates the LOCAL map, so `{"./new": "./dist/index.js"}` at an unchanged version compared the
  same file twice, matched, and reported `ok` — while `import "pkg/new"` still fails after a plain
  install, because the PUBLISHED `package.json` has no such key. The published manifest's subpath
  keys are now compared too; an unreadable manifest says nothing rather than inventing a finding.
- **"Readable but no `exports` map" was answering "cannot say".** The first version of that check
  returned the same "unknown" for a manifest it could not read and for one that simply has no
  `exports` map — so a package migrating from `main` to `exports` could add subpaths at an unchanged
  version and still report clean. The second case is determinate: such a package serves `.` through
  `main` and no named subpath at all. Only an unreadable manifest declines to judge now.
- **Two barrels providing the same name were unioned.** ESM does not expose such a name — it is
  ambiguous, and `import { x }` from that barrel is an error — so the union both reported a name
  consumers cannot import and called it clean when a build removed the collision and made it
  importable. A name from more than one barrel is now left out unless the barrel re-exports it
  explicitly.
- **The `require` report missed nested conditions.** `{ node: { import, require } }` resolves to the
  ESM file, so a top-level lookup said nothing while that CJS branch stayed uncompared.
- **A whole-file brace counter swallowed a real export line, on two real entries.** Statements were
  joined by counting braces from the top of the file, which is wrong the moment one brace sits
  inside a string: `@mulmoclaude/core`'s `./plugin-vue` dist has exactly ONE column-0 export line,
  listing ten names, and it was being merged into the line above — **0 names on both sides, which
  reads as a match**. The join is anchored at the `export` line now. The fix is visible in the
  totals: `core` went 676 → 686 names and `shapescript-plugin` 47 → 62.

`test/scripts/mulmoclaude/test_drift.ts` pins all of it: 83 cases, including the near-misses that
must come back opaque rather than empty. Every guard above was mutation-checked — reverted one at a
time, with the corresponding case going red each time (11 for 11).

**The parser is checked against an external authority, not against itself.**
`scripts/mulmoclaude/drift-groundtruth.mjs` imports every local dist entry in the scan set and
compares `Object.keys(namespace)` — what Node actually exposes — against what the parser reports:
**67 entries, 67 exact, nothing missed and nothing invented**. That is what found the `plugin-vue`
hole, which no amount of reading the parser had. It is deliberately not in `yarn test` (importing
built code runs side effects) — run it by hand after touching the parser.

One limitation stays, measured rather than assumed: a line at column 0 beginning with `export`
INSIDE a multi-line template literal is read as a statement, so its name is invented. Every guard
that closes it — dropping such a line when an odd number of backticks precedes it — cost **6 real
entries and several hundred real names** falling out of the name comparison, to close a case the
67-entry measurement shows does not occur. The invented name is also identical on both sides unless
the sample itself changes, so it can cost a false `drifted`, never a false `ok`.

#### 保存中に変えた選択が、失敗時に取り残される (#2923)

Settings → Model の select は `@change` で自動保存する。PUT が飛んでいる間に選択を変えると、その
change は「保存中」ガードに弾かれて送られない。送り直しは成功パスにしか無かったため、**リクエスト
が失敗するとその選択は画面に出たままサーバに届かない**状態で固定される。同じ項目を選び直しても
change イベントは出ないので、ユーザーには復帰手段が無かった。`effortLevel` にも #1323 以来あった
欠陥で、2 つの select で保存処理を共通化したことで両方に効くようになった。

#### `@mulmoclaude/common@1.3.0`, `@mulmobridge/webhook-runtime@1.2.0`, `@mulmoclaude/core@4.9.1` — the versions catch up with #3084

#3084 left shared packages carrying new exports at unchanged versions. That is the state
`scripts/mulmoclaude/drift.mjs` exists to refuse: npm keeps serving the old tarball, so a consumer
resolving `^1.2.0` gets a `@mulmoclaude/common` with no `asInt` and one resolving `^1.1.0` gets a
`@mulmobridge/webhook-runtime` with no `listenWebhook` — a runtime "does not provide an export
named …", invisible to lint, typecheck and local dev because a yarn-workspace symlink always points
at the freshly built local dist.

Every number below is one a command produces, next to the thing it counts — three rounds of this
PR's review went to prose that miscounted its own sweep, so the counts now sit in the table instead
of in sentences:

| package                        | version           | bump  | what npm does not serve yet                                                                                                                                                                                                                                                      | ranges swept (declarations / files)                                                                                                            |
| ------------------------------ | ----------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `@mulmoclaude/common`          | 1.2.0 → **1.3.0** | minor | `asInt`, `PORT_RANGE`, type `IntRange`, moved from `server/utils/envCoerce.ts`; `PORT_RANGE` typed `Required<IntRange>` so a caller compares against its bounds without a non-null assertion                                                                                     | **34** / 33 — 33 `dependencies` + one plugin's `devDependencies`                                                                               |
| `@mulmobridge/webhook-runtime` | 1.1.0 → **1.2.0** | minor | `listenWebhook` — the single bind path for the nine webhook bridges: resolves the port, refuses an unusable value with the env var named, explains `EADDRINUSE` / `EACCES`, reports the port actually bound                                                                      | **9** / 9 — all `dependencies`                                                                                                                 |
| `@mulmoclaude/core`            | 4.9.0 → **4.9.1** | patch | no export and no behaviour change: the new `assets/helps/error-recovery.md` sections (which reach npm users only through a core publish, since the agent reads that file before asking the user anything on a tool failure) and #3106's comment-only edits under `src/notifier/` | **17** / 9 — the launcher's `dependencies` plus eight plugins' `devDependencies` AND `peerDependencies`; the same 17 the `4.9.0` release swept |
| `@mulmobridge/client`          | already 1.2.0     | —     | **two** things, not one: `installProcessGuards` + `SHUTDOWN_GRACE_MS` (from #3110, which bumped it — nothing to do here) **and `resolvePublishedApiUrl`**, another PR's unpublished work (`18b8c5ea3`) that rides along in 1.2.0                                                 | —                                                                                                                                              |

Why sweep at all, when these are `1.x` lines? **Not** to unpin anyone: `^1.2.0` does admit 1.3.0
(`semver.satisfies("1.3.0", "^1.2.0")` is `true`), and `docs/package-releases.md` says so — a caret
floats across minors at or above 1.0. The `0.x` case in CLAUDE.md's rationale is the one where a stale
range pins a consumer (`^0.23.0` excludes 0.24.0), and none of these three are on a `0.x` line. What a
stale range costs here is the **floor**: `^1.2.0` permits a resolver to land on 1.2.x — an existing
lockfile, `npm ci`, `--prefer-offline`, another constraint in the tree — and that copy has no `asInt`, so
the failure arrives at runtime. `^1.3.0` turns it into an install-time resolution error. The sweep is
also a hard gate for the launcher specifically: `check:launcher-sync` requires its declared lower bound
to equal the workspace version. This is the same reading the `2026-07-25` entry in this file already
took ("a caret on a `1.x` package floats, so the published `^1.2.x` ranges already resolved core
1.3.0 … the bump only makes each declared floor match what the source actually requires").

**The launcher's OWN `version` is untouched** (still 1.16.0); that field belongs to
`/publish-mulmoclaude`.

The drift gate caught one of the four and could not have caught the others: it scans the
`@mulmobridge/*` packages the launcher depends on, so `@mulmobridge/client` failed the check while
`@mulmobridge/webhook-runtime` (not a launcher dependency) and `@mulmoclaude/common` (wrong scope)
passed. `yarn audit:releases --code-only` names them, and widening the gate is #3116.

Publish order is bottom-up, and which edges are STRICT matters, because a strict edge published
backwards ships code calling an export npm does not serve yet:

| edge                                            | strict? | what forces it                                                                                                                                                   |
| ----------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `common@1.3.0` → `webhook-runtime@1.2.0`        | **yes** | `webhook-runtime/src/port.ts` imports `asInt` and `PORT_RANGE`; published `common@1.2.0` has neither                                                             |
| `webhook-runtime@1.2.0` → the 9 webhook bridges | **yes** | all nine call `listenWebhook`                                                                                                                                    |
| `client@1.2.0` → all 24 resident bridges        | **yes** | all 24 call `installProcessGuards`                                                                                                                               |
| `common` → `client@1.2.0`                       | no      | `client` takes only `isRecord`, `scanEnvOptions` and `errorMessage` from common — all present in the published **`common@1.2.0`** (the two 1.2.0s are unrelated) |
| anything → `core@4.9.1`                         | no      | it uses none of common's new exports; its range moves for consistency                                                                                            |

One trap for anyone re-deriving this with `git diff <name>@<version>..HEAD`: the
`@mulmobridge/client@1.1.0` **tag lags its own publish**. The published tarball exports
`resolveApiUrl` — checked directly against
`https://unpkg.com/@mulmobridge/client@1.1.0/dist/index.js` — and the tag does not, which is why
`drift.mjs` measures one line of drift against the tarball while the tag diff shows two added export
lines. The tarball is the authority for "what a consumer has"; a tag is only as good as the
discipline that wrote it, which is why this repo requires one on every publish.

#### `yarn dev` no longer starts a second server against a workspace that already has one (#3079)

Only the icon launcher ever checked. `yarn dev`, `yarn server` and `npx mulmoclaude` walked
forward off a busy port — 3001 → 3002 — and started a SECOND server, announcing it in one
`log.info` line. Nobody meant to run two, and two over one workspace overwrite each other's
`.session-token`: after that a stateless plugin dispatch authenticates cleanly against the wrong
server while the session-scoped `/api/internal/tool-result` push lands where the session does not
exist and is dropped, so plugin views simply stop rendering on one of them and nothing errors.

All three paths now refuse that launch. The question is asked of `<workspace>/.server-port` rather
than of the port, because the harm is a shared WORKSPACE: a second instance with its own
`MULMOCLAUDE_WORKSPACE_PATH` needs no flag on any port, and one sharing this workspace is refused
even on a port nobody wanted — which `PORT=3100 yarn dev`, previously the documented escape hatch,
now is. A stale sidecar left by a killed instance does not stop anything: the port it names is
probed, and only a MulmoClaude-shaped answer counts. A busy port held by some other program still
walks forward exactly as before.

`MULMOCLAUDE_ALLOW_MULTIPLE_INSTANCES=1` opts back in, with the token stomping that implies, and
`--allow-multiple-instances` is the equivalent flag everywhere — including `yarn dev`, which drops
trailing args until the fix above lands in the same release.

#### A bridge that crashed said nothing about which bridge it was, and Ctrl-C dropped work in flight (#3084)

Counting all 25 packages under `packages/bridges/`: none had an `unhandledRejection` handler, none
had `uncaughtException`, and only `telegram` and `nostr` handled `SIGINT` / `SIGTERM`. A bridge is a
process a user starts in a terminal and leaves running, so both gaps show up as the same report —
"the bot just stopped answering". Node 15+ terminates on an unhandled rejection, so ONE missed
`await` anywhere took the bot down leaving a stack trace that named no transport; and Ctrl-C killed
the other 23 mid-flight, dropping a webhook that was being handled or updates already fetched.

`installProcessGuards({ name, onShutdown })` in `@mulmobridge/client` — which all 25 already
depend on — is now called once from each of the 24 resident bridges. A crash prints
`[<transport>] unhandled rejection — exiting: <reason>` and then the stack, and still exits 1:
installing a handler SUPPRESSES Node's own exit, so it re-exits explicitly. The aim is a legible
message, not a survivable error. A signal prints `[<transport>] SIGINT — shutting down`, runs the
bridge's shutdown work, and exits 0; a second signal skips the wait and exits 1, because someone
pressing Ctrl-C twice means it. A shutdown task that hangs is capped at 5s.

`telegram` and `nostr` were the two that already did this correctly, so their work was folded in
rather than replaced: telegram's `AbortController` + socket close and nostr's debounced-cursor
flush are now the `onShutdown` they pass, and telegram gains `SIGTERM`, which it did not handle.
`cli` is deliberately out of scope — it is an interactive readline REPL, not a resident process,
and Ctrl-C there belongs to readline.

`@mulmobridge/client` goes to 1.2.0 with the new export, and all 28 declared ranges on it are swept
to `^1.2.0`. That is not tidiness: `scripts/mulmoclaude/drift.mjs` (the `smoke` job's drift stage)
counts value-export lines in `src/index.ts` against the published tarball's, and a new export at an
unchanged version is exactly the failure it exists to catch — npm still ships the old dist, so a
consumer would crash with "does not provide an export named installProcessGuards". A bumped version
reads as `pending-publish` instead, which is the honest state until the cascade publish lands.

No restart logic: a supervisor belongs to whatever started the bridge (#3080), and two would fight.
Verified on a running bridge process — `SIGINT` and `SIGTERM` each print their line and exit 0, and
a stray rejection prints the transport-named line where Node alone printed an anonymous stack.

#### A webhook bridge read its port with `Number(env) || N`, and a busy port killed it unexplained (#3084)

The nine bridges that receive events over an inbound webhook (`line`, `line-works`, `google-chat`,
`messenger`, `teams`, `twilio-sms`, `viber`, `webhook`, `whatsapp`) each resolved their listen port
as `Number(process.env.X) || <default>` and then called a bare `app.listen`. Three consequences, all
silent: a typo (`302a` → `NaN` → falsy) started the bridge **on the default without a word**, so it
answered somewhere other than where it was told to; `X=0` was impossible for the same falsy reason,
even though that is the documented way to ask the OS for a free port and the server itself supports
it; and a busy port arrived as an unhandled `EADDRINUSE` naming no env var — which is routine rather
than rare, since the server's walk-forward band (3002-3021) covers the whole bridge band
(3002-3013).

The bind now goes through one `listenWebhook` in `@mulmobridge/webhook-runtime`, where six of the
nine already got their Express setup — `teams`, `twilio-sms` and `webhook` hand-rolled theirs and
declare the dependency as part of this change. Each bridge names its env var once, and the rule has
a single home. An unusable value stops the bridge with the value, the range and the env var
in the message, instead of quietly taking the default (issue decision D-3). `EADDRINUSE` and `EACCES`
each say which env var to change. The coercion itself is the server's own `asInt` / `PORT_RANGE`,
moved from `server/utils/envCoerce.ts` into `@mulmoclaude/common` so there is still exactly one copy —
`server/utils/envCoerce.ts` stays as the door `vite.config.ts` reaches it through, and `DEFAULT_PORT`
(the host's own 3001) stays behind. The move was verified against a verbatim copy of the pre-move
function over 620k generated (value, fallback, range) triples: 0 differences.

Two behaviours needed guarding rather than describing. `PORT=0` only helps if you can find out what
you got, so the startup banner now names the port actually bound — and the banner is printed only
when `server.address()` confirms a bind, because **Express 5 runs `app.listen`'s callback even when
the bind failed** (verified on express@5.1: `address()` is `null`, `listening` is `false`, and the
`error` event lands on the next tick). Without that check a collided bridge printed
`Webhook listening on http://localhost:3002/webhook` and then the error — the same silence, one step
later. `packages/webhook-runtime/test/test_port.ts` pins both, including a real `EADDRINUSE` against
an occupied port.

The matching operator-facing section — both messages, why "already in use" is usually the server, and
the `=0` way out — is in `packages/core/assets/helps/error-recovery.md`, which the agent reads before
asking the user anything on a tool failure. It reaches npm users with the next `@mulmoclaude/core`.

Out of scope, deliberately: `email` (`EMAIL_IMAP_PORT`, `EMAIL_SMTP_PORT`) and `irc` (`IRC_PORT`) use
the same expression, but those are outbound ports where `PORT_RANGE`'s `min: 0` has no meaning. The
process-level gaps the issue's comment counts (no `unhandledRejection` handler in any of the 25
bridges, `SIGINT` in only two) are a separate change.

#### `@mulmoclaude/core@4.9.0` — the bundled help stopped telling the agent that the server is on 3001 (#3085)

`assets/helps/*` still described a server pinned to `localhost:3001` after #3081 and #3092 had
made every bridge follow the port the server actually bound. That is not merely a stale
document: the agent reads `error-recovery.md` BEFORE asking the user a clarifying question on a
tool failure, so a stale help means the agent gives stale advice.

`telegram.md` had three. Two were the port number, and one was an instruction — "wait until you
see `[server] listening port=3001`" told the reader to wait for the wrong thing, since `PORT`
and the busy-default walk both change it. Its security note ("the bridge only talks to
`localhost:3001`") stays true in substance — the bridge only ever reaches the IPv4 loopback —
and now says that rather than a number. `custom-view.md`'s sample `dataUrl` is a value the HOST
injects, so it reads as host-provided instead of naming a port a view never picks.

`error-recovery.md` had no messaging-bridge section at all, which left the single most common
report — "the bot does not reply and nothing errors" — with nothing to work from. The new
section starts where the answer usually is: every bridge prints the address it resolved, so
comparing that banner against `<workspace>/.server-port` separates "an old npm build that
hardcodes 3001" from "the address is right, look further in" without needing a version number
to be current. It also covers the two states that look like faults and are not — a bridge
WAITING because the server has not published its port (a cold start builds the sandbox image
between writing the token and binding), and a bridge that cannot see the workspace at all and
therefore needs both `MULMOCLAUDE_API_URL` and `MULMOCLAUDE_AUTH_TOKEN`.

The banner is now guarded rather than described. `test/bridges/test_bridgeFollowsRestart.ts`
spawns a bridge as its own process and asserts the line appears on the child's **stderr**,
naming the published port — and appears again, naming the new one, after the bridge follows a
restart. Deleting the `console.error` from the built client turns that case red and leaves the
other eleven green. Nothing else in the suite reads the line, so without it the help could go
back to describing a diagnostic that no longer exists — which is the whole bug this entry is
about. The help now also says to compare the LAST such line, since a bridge that has outlived a
restart prints several.

It opens by saying what NOT to advise: "restart the bridge" after a server restart has been
wrong since #3078.

The same claims live outside the bundle, where the agent never reads them but an operator does.
`docs/message_apps/{telegram,line}/README{,.ja}.md` each told the reader to wait for `[server]
listening port=3001`, the Telegram pair told them to restart the bridge when the token is
rejected, and `docs/troubleshooting.md` framed `MULMOCLAUDE_AUTH_TOKEN` as what a long-running
bridge needs — it is what a client that cannot read `<workspace>/.session-token` needs, which is
a different set. The Telegram guides' quoted startup output also gained the `Connecting to …`
line the shared client now prints, so what the guide shows is what the operator sees.

`docs/developer.md` and `docs/migrating-from-claude-code.md` were the last of it, and both were
stale about the server rather than about a bridge. The process map said Express "listens on
`localhost:3001`" — wrong port and wrong host, since the bind is IPv4 loopback and the number is
resolved. Its "running two instances" note still described the #2650 failure — a second client
silently talking to the first server — which #2995 removed by having the proxy follow
`.server-port` and re-aim itself; what actually remains is that two stacks sharing a workspace
overwrite each other's sidecars. And `developer.md`'s Auth section sold `MULMOCLAUDE_AUTH_TOKEN`
as the fix for "long-running bridges", which #3078 made false, while naming the CLI bridge as
the whole bridge scope and claiming the token rides a `fetch` header — it rides the socket.io
handshake, and there is no `Authorization` header anywhere in `packages/client/src`.

`@mulmobridge/mock-server`'s README told operators to stop the mock before starting MulmoClaude
"or the real server will fail to bind, or your bridge will keep talking to the mock". Neither
happens now: the real server walks off the busy default and publishes what it bound, and the
bridge reads that. The hazard the note was reaching for is real but is the TOKEN — leave
`mock-test-token` exported and the bridge presents the mock's credential to MulmoClaude and is
rejected, retrying forever with the wrong one. A pinned token is also the one case where a
bridge still falls back to `localhost:3001` while no port has been published, which is exactly
where the mock is listening. The note now says that instead.

The version bump is not ceremony. `@mulmoclaude/core@2.0.1` exists because 2.0.0 shipped
without 32 lines of this same file, and the note on it puts the reason better than a rule
would: a section that never reaches npm is a section the agent never has. 4.8.0 is what npm
serves today, so these edits reach nobody until core is published — which this PR does not do.

### Fixed

#### A phone-link session parked under a later Firebase app survives a host restart (#3089)

Firebase Auth namespaces every persistence key with the app that wrote it
(`firebase:<key>:<apiKey>:<appName>`), and `createRemoteHostSession` opens a fresh
`remote-host-${appSeq}` app on each connect, counting from zero in every new process. So a
session the browser parked while `remote-host-2` was live was invisible to the `remote-host-1`
app a restarted host opens first: the SDK looked up its own key, missed, and settled with no
user. The host answered 401, the browser dropped the parked session, and the user signed in
through the Google popup again — and because the failed restore had already advanced the
counter, the new session was saved under `remote-host-2` too, so it came back on the next
restart. The same mismatch broke in-process reconnect, where the app name always moves on.

Seeding now re-keys the blob to the app about to be opened, so a parked session no longer
depends on the sequence number it happened to be saved under. Sessions already parked under a
later name restore without a new sign-in.

The re-key refuses to guess. A blob can carry two app names — `open` keeps the previous app
alive until the fresh one has validated, and both share one store, so a token refresh in that
window writes the old name back beside the new one. Collapsing both onto one target would pick
a winner by JSON order, and the stale app is the one that writes last, so a restart could come
back as the account the user had just signed out of. An ambiguous target is dropped instead:
the restore finds no user and the client is asked to sign in once, which is what happened
before re-keying existed.

#### `@mulmoclaude/shapescript-plugin@2.6.0` — the object budget counts objects, and a custom shape can recurse (PR #3112)

Building a tree failed with "ShapeScript produced more than 100000 objects" at about 10k
cylinders. The 100k `maxNodes` ceiling was charged on every statement the converter visited — a
`rotate`, a `color`, an `if`, a `group` — not on objects, and a tree branch is one cylinder wrapped
in about ten of those. Measured, the refused tree was at ~0.5M vertices, a tenth of the vertex
budget, and built in under 200ms. Only nodes that put an object in the scene are charged now:
shapes, builders, meshes, paths, and a shape value placed by name (`define ico icosphere { … }`
then `ico`), each once. The ceiling stays 100k and the two ceilings agree — 100k cylinders at
`detail 8` is ~5M vertices, the vertex cap — while the loop-iteration and duration caps still stop
a runaway loop of nothing.

A recursive custom shape written the natural way, `branch { depth depth - 1 }`, overflowed the
JavaScript stack: the call's option expressions were evaluated inside the body's scope after its
`option` defaults were set, so `depth` named the default and never counted down. They are
evaluated in the caller's scope now, and a shape that invokes itself with no way out stops at 256
levels with a script error, the same ceiling the evaluator gives functions.

#### `@mulmoclaude/shapescript-plugin@2.5.1` — `loft` takes path sections only, and lofts open paths (PR #3094)

Two mismatches with the upstream app, both in `loft`. A `fill { path … }` as a section rendered
here but is refused upstream ("A mesh value was not expected in this context"): the builder built
every child into a mesh and read the outline back, so a filled face passed for the path it was
made from, and a generated F-22 that previewed fine failed in the app. `loft` now refuses a mesh
section with a message naming the fix, checked on the evaluated value so a `define`d `fill` is
refused too, while `fill` on its own and inside `hull` stay legal. And a section whose last point
did not repeat its first was dropped as an open stroke, so a two-section loft failed with "requires
at least two cross-sections"; upstream closes such a section implicitly and so does this builder
now. Sections keep their written order when open and closed ones mix.

#### A bridge no longer has to be restarted every time the server is (#3078)

`@mulmobridge/client` resolved the token and the port once, at construction, and a socket's URL
is fixed when the socket is built. So a server restart left every bridge pinned to the
generation it started against: rejected with `invalid token` if the port happened not to
change, and addressing a port nobody was on if it did. The client printed "re-run the bridge"
and stopped, which is where "I restart the server and then restart every bridge by hand" came
from.

The pair is now re-read after every failed connection, and the socket is rebuilt when the
server comes back as a different generation. Handlers registered through `onPush`,
`onTextChunk`, `onConnect` and `onDisconnect` are re-attached to the replacement, and `.socket`
became a getter for the one in use now.

An auth error is not a sufficient trigger, and that is why this needs a supervisor rather than
a token refresh: `invalid token` only arrives when the bridge still REACHES the server. When
the port moved, nothing answers, so the only evidence is a refused connection.

Rebuilding happens only when the pair actually moved. A server that is simply down produces an
unbroken stream of refusals, and tearing the socket down for each one would replace socket.io's
reconnection with a worse copy of it. Mid-restart both sidecars are briefly absent; that is the
absence of a generation rather than a new one, so it means "keep waiting" — the process must not
exit there, which is a startup-only path.

---

## [1.17.0] - 2026-09-15

**Pick the model per chat, copy any code block, and export a 3D model to GLB or STL — plus a markdown security fix and bridges that run inside the server.**

### Highlights

#### Choose the model, per setting, per role, or per chat (#2554, #2923, #3104, #3130, #3147)

Chats run on Claude Fable, Opus, Sonnet or Haiku, resolved with the per-chat override
winning over the role's pinned model, which wins over the setting. The override control is
the model chip in the sidebar's role header, and it doubles as the display: its closed
state names the model actually in effect, so neither picking a model nor inheriting one is
silent. The model list lives in one place (#3130), which is also what added Fable.

#### A copy button on every fenced code block (#3125)

Rendered markdown now carries a copy button on each fence. The button is minted by the
renderer rather than bolted on afterwards, and one delegated listener per document handles
every block.

#### Author markdown can no longer cover the rendered output (#3151)

Raw HTML written into a markdown document has its `class` and `style` attributes stripped.
Without this, an author could position their own content over the rendered page with CSS so
that the copy button handed the reader text they could not see. The scanner reads a tag the
way the HTML tokenizer does — tag-name termination, attribute separators, bogus comments,
`<!-->` / `--!>`, `<?…>` — rather than by pattern.

#### ShapeScript: a gallery, and GLB / STL export (#3171)

`manageShapeScript` replaces `publishShapeScript` with one tool covering `publish`,
`update`, `delete`, `get` and `getList`, so a model posted to the gallery can be read back
and listed, not only written. The viewer gains **Download GLB** and **Download STL**
alongside USDZ, and Copy moves to the source bar. A custom shape may now recurse, and the
object budget is charged per object rather than per instance (#3112).

#### Bridges run inside the server process (#3080, #3084, #3078)

Configured bridges start with the server instead of needing their own terminal, and a
bridge that loses the server reconnects on its own rather than being restarted by hand.
Receiving bridges now fail loudly on a bad port instead of claiming to listen, and
SIGINT / SIGTERM shut them down with a line saying which bridge is going.

#### `[[wiki-link]]` is a marked extension (#3164)

Wiki links are produced during parsing rather than by rewriting the source beforehand, so
they no longer reach the renderer as author raw HTML. That removed the nonce machinery
#3151 had needed to tell app markup from author markup.

### Also in this release

- **mermaid 12** (#3166), with `layout: "dagre"` and `look: "classic"` pinned so existing
  diagrams keep their pre-12 appearance.
- **A Canvas card keeps its custom collection view** (#3061), and collection teardown now
  drains in-flight reconciles instead of returning while they run (#3160).
- **Node.js 22.19 is the new minimum** (#3126), which unblocked matrix-js-sdk 42 and
  google-auth-library 11 (#3132).
- **`yarn dev` honours its flags again** — every one of them was silently dropped (#3113).
- **A second server on a workspace that already has one is refused** (#3079); pass
  `--allow-multiple-instances` when that is what you want.
- **`.server-port` is cleaned up** on shutdown and on startup (#3082).

Ships `@mulmoclaude/accounting-plugin@3.0.2`, `@mulmoclaude/chart-plugin@3.0.2`, `@mulmoclaude/collection-plugin@4.7.1`, `@mulmoclaude/common@1.3.0`, `@mulmoclaude/core@4.9.4`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@3.0.2`, `@mulmoclaude/html-plugin@4.0.2`, `@mulmoclaude/markdown-plugin@4.2.0`, `@mulmoclaude/markdown-utils@3.0.0`, `@mulmoclaude/mulmoscript-plugin@4.8.2`, `@mulmoclaude/shapescript-plugin@5.1.1`, `@mulmoclaude/spotify-plugin@2.0.1`, `@mulmoclaude/x-plugin@1.0.4`.

## [1.16.0] - 2026-09-12

**3D models became a first-class canvas view, and a MulmoScript deck can now live in a registered stories root instead of only the workspace.**

### Changed

#### `@mulmoclaude/shapescript-plugin@2.5.0` — one statement per line, no `tau`

**Behaviour change** toward upstream. The upstream app reads a property's arguments to the end of
the line, so `sphere { position 0 1 0 size 2 }` is a `position` with five arguments there and the
script fails; this parser stopped at the next keyword and accepted it, which let a 15,000-line
generated model render here and fail in the app. Two statements on one line are now a parse error
naming the rule (a block may still open on its statement's line and close on its own, and `else`
follows the closing brace), so the agent corrects the script at authoring time instead of the user
discovering it upstream. `tau` is removed for the same reason — upstream has no such constant;
write `2 * pi`. The bundled samples and the tool description follow the rule.

Also fixed: a USDZ export of a model with coloured polygons (`mesh { polygon { color … } }`) came
out white in Quick Look. Those faces carry vertex colours on a white material, which the exporter
writes as `displayColor` and USD viewers ignore in favour of the material's `diffuseColor`; the
export now splits such a mesh into one mesh per colour with that colour on a plain material.

### Added

#### `@mulmoclaude/shapescript-plugin@2.4.0` — `text`

`text "Hello"` draws glyph outlines laid out as the upstream app lays them out: the left margin at
x = 0, the first baseline at y = 0, one world unit per line, `size` scaling the line height (in
one or two dimensions), `wrapwidth` and `linespacing` as options, several lines in a block, and
values interpolated (`text "Bob has " apples " apples"`, `extrude text i`). `fill` and `extrude`
turn the outlines into faces and solids — with their counters, since the builders now read a flat
profile's holes rather than refusing them — and a text is a value with `.bounds`, so upstream's
centring recipe (`translate -t.bounds.width/2 -t.bounds.height/2`) works. The face is a bundled
Helvetiker (a Helvetica look-alike, licensed for redistribution) scaled to Helvetica's cap height;
`font` is accepted and skipped with a warning, and a character the face lacks draws as `?` with a
warning naming it. Text is capped at 2000 characters before the vertex budget applies.

### Fixed

#### The mulmoScript REST routes addressed a story by its path alone (#3077, PR #3083)

The host's REST adapter pointed at a story with `filePath` and nothing else. `stories/deck.json`
exists in EVERY registered root, so a host with more than one read and wrote the DEFAULT root's
file of that name — silently, because that path is well-formed in both. Thirteen routes were
affected: the beat image / audio / movie reads, movie and PDF status, character images, the three
uploads, both beat generation ops behind the handler factory, and the two writes.

A malformed root is now REFUSED with a 400 rather than folded into the default. Folding it is the
defect #3015 fixed at the dispatch entry: the caller believes it named a root while the write
lands in another. A repeated `?root=` produces an array, so that shape arrives by accident.

The SSE generation routes (`generateMovie`, `generatePdf`) were bypassing the package's own
`guardStoryGenerationRoot`, which refuses a named root on a host that cannot tell two roots'
generations apart (#3020) — so rooted generation had been running unguarded.

#### An unparsed story root no longer compiles (#3086, PR #3090)

The same class of bug appeared four times across #3076 and #3077, and the guard against it was a
textual sweep that a review spent five rounds on — because a textual rule has infinitely many
blind spellings. `ParsedStoryRoot` is a branded string that only `parseSuppliedRoot` can mint (via
a type guard, not `as`), and the host stops exporting the raw ops object: it is seen through a
type that requires a parsed root on all 26 root-taking members, with no runtime wrapper. The root
is REQUIRED rather than optional, so a call that omits it — directly, through an alias, or
destructured — is a compile error.

The package's own signatures are unchanged, so this breaks no published API and MulmoTerminal
needs no edit.

#### Shared `shortcuts.json` dropped keys the running build did not know (#3055, PR #3057)

A shortcuts file written by a newer build lost its unrecognised keys the moment an older one saved
over it. Unknown keys are now preserved through a read-modify-write.

#### `@mulmoclaude/mulmoscript-plugin@4.8.0` — the View sends the root its card names (#3014, PR #3076)

A deck under a registered stories root opened fine and then failed every write: saving and beat
images both answered `File not found` (reported from receptron/mulmoterminal#1970). The host was
already putting `root` on the card; the View never read it. `MulmoScriptData` declared only
`{ script, filePath }`, so all **17 dispatch kinds** travelled without a root — and
`stories/deck.json` exists in EVERY registered root, so each one addressed the DEFAULT root's
file of that name. Both subscriptions hard-coded `root: () => undefined`.

`MulmoScriptData` now declares `root?: string`, which is a type for a value the host was already
sending, so this is additive and every pre-root card keeps its exact behaviour: absent means the
default root.

Sending the root is necessary but not sufficient, and three further defects had to be fixed for
the pair to actually hold:

- **`staleSince` widened to the pair.** An awaited dispatch is applied to whatever card is on
  screen when it returns, so the root has to be re-checked on arrival, not only on departure.
- **Media bytes carry the root too** (`fetchMediaBlob`, the host adapter, and both download
  routes). An artifact ref is relativised against its own root's directory, so it does not carry
  one.
- **Awaited dispatches re-check the pair before applying a response.** Sending the root fixes
  which file is addressed; it does not fix which card the answer belongs to.

The agent's tool schema is deliberately unchanged: `root` is absent from it so a model cannot
name a root, and only the host fills it in (#3015).

#### Every bridge connected to port 3001 whether or not the server was on it (#3078, PR #3081)

The shared `@mulmobridge/client` resolved its server address as `opts.apiUrl` → `MULMOCLAUDE_API_URL`
→ `http://localhost:3001`. The server is not pinned to 3001: it honours `PORT`, walks an implicit busy
default forward, and publishes what it actually bound to `<workspace>/.server-port` — the file the Vite
proxy (#2650) and the readiness wait (#2981) were already taught to follow. All 25 bridges were left
out of that fix.

A single `PORT=3099` instance therefore left every bridge retrying against nothing, with the README's
"no error, no reply" symptom. Worse, a second instance left them connected to the FIRST one holding
3001 — and with the `MULMOCLAUDE_AUTH_TOKEN` the README recommends for that case, the misdirection
authenticates cleanly and produces no error at all.

`.server-port` is now consulted ahead of the default; an explicit `opts.apiUrl` / `MULMOCLAUDE_API_URL`
still wins, so nothing that configures one changes. A published port becomes `http://127.0.0.1:<port>`
rather than `localhost`, which resolves to `::1` first on a dual-stack host and does not fall back once
something answers there.

The bearer token was read from a hardcoded `<homedir>/mulmoclaude`, ignoring `MULMOCLAUDE_WORKSPACE_PATH`
— a moved workspace got "no bearer token found" naming a directory the server never writes.
`.session-token` and `.server-port` are a pair the server rewrites together, so both now resolve from
one root.

Re-reading the token after `invalid token` is deliberately not part of this: the port can change across
a restart too, so following one means rebuilding the socket rather than refreshing auth. #3078 stays
open for it.

#### `@mulmoclaude/mulmoscript-plugin@4.7.0` — a failed deck save is on screen, not only in the console (PR #3071, closes #3070)

The Canvas deck editor swallowed a failed save. `console.error` was the only trace, and the
editor keeps showing the user's edit either way — deliberately, so a transient failure does not
eat keystrokes — which made a silent refusal look exactly like a success until the next reload
put the old value back. Reported from receptron/mulmoterminal#1970.

The server's own message now appears as a red `role="alert"` banner under the tab row, using the
existing `saveErrorSaveFailed` key, so all 8 locales are unchanged. Within one script only the
next successful save clears it — never a keystroke, which would blank it for the debounce window
and bring it back. The foreign-write reload deliberately does NOT clear it: there the user's edit
is definitively lost and the banner is its only trace.

Making that banner truthful turned up three async defects around it, all fixed here:

- **Two saves could be in flight at once.** The 300ms debounce spaces the STARTS of two writes,
  not their answers, and the failing kind is the slow kind — a timeout costs the whole budget. An
  older answer arriving last put a red banner over a save that had landed, or committed the older
  script over the newer one.
- **A queued edit did not supersede an in-flight save.** The revision now advances when an edit is
  QUEUED rather than when its save is dispatched; those are up to 300ms apart and a write outlives
  the gap.
- **A script switch left the previous script's save lifecycle running.** This View re-initializes
  in place rather than remounting, so an answer still in flight could repopulate the banner or
  commit the old script into the new result — and an edit still queued would be written out by its
  own timer against the NEW `filePath`, putting one deck's beats into another deck.
  `resetForScriptChange()` now advances the revision, drops the queued edit and its timer, and
  clears the banner, beside the `beatSaveErrors` reset already in `initializeScript`.

Also sweeps the `@mulmoclaude/core` peer and dev range to `^4.8.0` (PR #3056).

### Added

#### `@mulmoclaude/shapescript-plugin@2.3.0` — minkowski, inset, extrude along; Fillet and Spirals

The last two upstream examples render, so all nine do. `minkowski { a b }` sums shapes (one hull
for convex operands, merged per-face hulls for a non-convex one), `inset(mesh distance)` moves a
mesh value's faces inward (each vertex to where its faces' offset planes meet, exact at corners),
and together they round edges as upstream's Fillet does. `extrude { section along path }` sweeps
a section along a path, mitred at corners and capped at the ends of an open path; an open path
extrudes to a two-sided wall; `detail` reads as a value and `detail 0` inside a path draws its
curve points as corners; a `detail` inside a path no longer leaks past it. A shape kept as a
value keeps the one colour it was given (the filleted cone stays blue); a mesh whose vertices
differ in colour gives an uncoloured `minkowski` result. **Behaviour change** toward
upstream: `extrude` no longer closes an open path for you — repeat the first point to get a
solid, otherwise the path extrudes to a wall; and a lone `position` value is X alone
(`position 1` is `1 0 0`, as `translate 1` already was — it padded to `1 1 1`, which laid the
Spirals out diagonally and hung Fillet's cylinder off a cube corner).

#### `@mulmoclaude/shapescript-plugin@2.2.0` — shapes as values, meshes from polygons, Dodecahedron

The last upstream example that needed language work. A shape is now a value
(`define ico icosphere { detail 0 }`): it can be placed by name, and read through `polygons` /
`triangles` (with `.center`, `.points`, `.bounds`), `bounds` and `volume`. The icosphere is built
with Euclid's vertex and face order so face indices match upstream. `for` and `if` are expressions
(`define scales for i in 1 to 3 { i / 3 }`), functions may build shapes and be called bare as
statements (`face data`), `polygon { point x y z … }` makes a face with a colour, and
`mesh { … }` assembles polygons into one vertex-coloured mesh. Line breaks are allowed inside
parentheses and call arguments. A keyword a script `define`s as a value (`define hull (…)`) keeps
reading as that value. Dodecahedron now renders; Fillet and Spirals remain refused by name.

#### `@mulmoclaude/shapescript-plugin@2.1.0` — materials, ranges, functions and the upstream examples

Phase 2 and the first phase-3 batch of `plans/feat-shapescript-upstream-parity.md`, driven by the
upstream project's own example scripts, which are now test fixtures
(`test/fixtures/upstream-examples/`): Ball, Chessboard, Cog, Earth, Spring and Train render, and
Dodecahedron, Fillet and Spirals are refused with a message naming the missing feature.

- **Materials**: hex (`#F00`, `#FF000080`) and named colours (`red`, `orange`, `gray`, …), `rgb()`
  / `hsb()`, colour alpha by count (`color 1 0.5`, `color red 0.5`), scoped `opacity` that
  multiplies through nesting, `metallicity` / `roughness` / `glow` on the PBR material,
  `material { … }` bundles applied with `material NAME`, `smoothing 0` for flat shading, and
  `name`. A material command inside a builder block colours the builder's result.
- **Phase 2**: `background R G B` reaches both viewers; `texture`, a background image, `camera`
  and `light` are accepted and skipped, and the tool result says so ("Not rendered: …") instead
  of failing. `print` output is returned with the tool result and shown in the View; `assert`.
- **Shapes and paths**: `icosphere`, `roundrect { radius }`, `arc { angle }` inside a path,
  `extrude circle` / `fill roundrect { … }` without a wrapping block, per-shape `detail` /
  `smoothing`, `size` on builders and groups (an extrude's `size` scales its profile and sets
  its depth), custom blocks placed and coloured through their call's `position` / `orientation`
  / `size` / `color` / `material`, lathe profiles drawn on the −X side, and `size 1 2` padded
  to `1 2 1` as Euclid does (was `1 2 0`, which a cube refused).
- **Expressions**: bare calls (`max 0 1`, `sqrt 9`, `sin pi / 2`), custom functions
  (`define hyp(a b) { sqrt(a * a + b * b) }`), ranges as values with `step` and the `in`
  operator, `split`, negative and named subscripts (`v[-1]`, `v["y"]`), and the `.width/.height/
.depth`, `.roll/.yaw/.pitch`, `.hue/.saturation/.brightness` members.
- Unsupported upstream commands (`import`, `text`, `mesh`, `minkowski`, `inset`, `svgpath`,
  `along`, shapes as values) are refused by name instead of with a parse error on a brace.

**Behaviour changes** toward upstream: `for` / `if` / `switch` bodies no longer reset transforms
and materials at their closing brace (only symbols are scoped there, per upstream's scope rules
— Chessboard depends on it); a bare `path` at scene level draws as a line rather than a
filled face (`fill` it for the old result); `extrude` spans ±depth/2 around its profile plane
as upstream does (it ran 0…depth, which offset the train's running board); and a lathe whose
profile is drawn top-down is oriented outward (it was inside out, and booleans dropped it —
the chess queens lost their bodies).

### Changed

#### `@mulmoclaude/shapescript-plugin@2.0.0` — upstream ShapeScript units and path semantics

The plugin inherited unit conventions from present3D that upstream
[ShapeScript](https://shapescript.info/mac/) does not use, so a script written against the
upstream docs (which is what the agent has read) rendered wrong without any error. It now
follows upstream:

- `size` is the **diameter** of `sphere` / `cylinder` / `cone` / `circle` / `polygon` / `torus`
  (was the radius, so every curved shape drew twice as large).
- `orientation` (alias `rotation`) and `rotate` are **half-turns** as `roll yaw pitch`, applied
  Z → Y → X, positive clockwise (were radians in XYZ order for the property, full turns for the
  command). A lone value is a roll; `angle x y z` is accepted too.
- Path `point` / `curve` coordinates are **absolute** in the path's frame, which `rotate` /
  `translate` / `scale` move (were relative steps). `curve` is a quadratic Bézier **control
  point** with implicit midpoints between consecutive controls (was an end point with an
  optional 4-argument control offset, a syntax that no longer parses).
- New `seed N` command, scoped to its block, and `rnd` uses upstream's generator with seed 0.
- Call arguments are a value list, so upstream's `max(0 (j - 1))` parses alongside our
  `max(0, j - 1)`; a script written the upstream way now opens in both. Ordinal members
  `.first` … `.tenth`, `.last`, `.allButFirst`, `.allButLast` are accepted.

**Breaking for saved `.shape` files** written against the old conventions — hence the major.
The remaining gaps are tracked in `plans/feat-shapescript-upstream-parity.md`.

### Added

#### `@mulmoclaude/shapescript-plugin@1.4.0` — USDZ export, for the agent and for the user

A ShapeScript model can now leave the chat as a **USDZ** file — Apple's AR format, which AR Quick
Look opens on iPhone, iPad and Mac. Two ways in, one implementation:

- New MCP tool **`exportShapeScriptUsdz`** takes the same `script` / `path` source as
  `presentShapeScript`, writes `artifacts/shapes/<slug>-<epoch>-<token>.usdz` beside the model,
  and returns the path. Granted wherever `presentShapeScript` is (the Artist role).
- A **Download USDZ** button in the `presentShapeScript` view builds the same file in the browser
  from the script on screen — no round trip, no file layer — and hands it to the browser to save.

The exporter is three's own `USDZExporter`, which needs a canvas only for textures; the plugin's
materials are plain colours, so the identical `shapeScriptToUsdz` runs in Node and in the browser.
The tool reaches storage only through the generic gui-chat-protocol `files` capability — an
`{ artifacts, byPath? }` pair, and only `read` / `write` / `exists` of each — so another host
wires it with one call and no new file layer. Units are metres in USDZ: a `size 1` cube is a one-metre object in
AR, and the tool description says so.

### Changed

#### `@mulmoclaude/shapescript-plugin@1.3.0` — the render TOOL moves in too

`renderShapeScriptSheet` — the Puppeteer-driven rasteriser behind the `renderShapeScript` MCP tool
— moves from this host's `server/utils/render/` into a new server-only `@mulmoclaude/shapescript-plugin/render`
subpath. Nothing about the tool changes here; what changes is that MulmoTerminal can now serve the
same tool from the same code instead of a copy. Copying it would have duplicated ~250 lines of
non-obvious work (the intercepted fake origin, the two-file three.js serve, the timeout budget) in
two repositories that are already known to drift apart.

Two consequences worth noting. `three` is no longer a dependency of this host or the launcher: the
render page is served three's own build files, and the plugin — which already depends on three for
the geometry — resolves them from its own copy. And Puppeteer is now an OPTIONAL peer of the
plugin rather than an assumed host dependency, so a host that does not want a browser download is
not made to take one.

**1.3.0** finishes the move: the tool's schema, defaults, four-view sheet and result sentence go
with it as `executeRenderShapeScript`, leaving each host only what is genuinely its own — reading a
`.shape` through its file layer, saving into its image store, and its logger. 1.2.0 shared the
renderer but left the tool wrapper behind, and porting to MulmoTerminal made that immediately
visible: the parts a MODEL sees would have been the duplicated ones.

### Added

#### `@mulmoclaude/shapescript-plugin@1.1.0` — ShapeScript models are files, and `renderShapeScript` lets the agent see them

A ShapeScript model is now stored like a document instead of living only inside a chat
message. A new `script` is saved to `artifacts/shapes/<slug>-<epoch-ms>.shape` and the tool
result names it as `data.filePath`; `presentShapeScript` also accepts `path` instead of
`script`, presenting a `.shape` that already exists — one it wrote earlier, or any other on
disk — in place rather than copying it. The two arguments are mutually exclusive. The View's
source editor writes edits back to that file and re-reads it when opened, so a model the agent
rewrote is what the user sees, not a stale copy frozen into the conversation.

Storage goes through the generic gui-chat-protocol `files.artifacts` / `files.byPath`
capabilities and the plugin's own `loadShape` / `saveShape` dispatch — the same shape
`@mulmoclaude/html-plugin` uses — so MulmoTerminal gets it by wiring the dispatch handler,
with no ShapeScript-specific host method. A host that supplies no file capability keeps the
previous behaviour rather than failing: the script travels in the result and nothing is
written.

The conversion budgets are raised: **100,000 nodes** (from 20,000), **5,000,000 vertices** (from
2,000,000) and a **30-second** wall clock (from 10). The old ceilings disagreed with each other
about how big a model may be — measured, a 150×150 grid of cubes was refused for object count at
~540k vertices, barely a quarter of the vertex budget — and the wall clock is in practice the CSG
budget alone, where 10 s left almost no room (100 boolean subtractions take 5.3 s, while 240k
vertices of plain geometry convert in ~95 ms).

New MCP tool **`renderShapeScript`** rasterises a model to a PNG under `artifacts/images/`
and returns the path, so the agent can LOOK at what it built before showing it to the user —
the same "saved image to \<path\>" contract `generateImage` uses. By default it renders four
camera angles onto one labelled contact sheet, because a single projection is ambiguous about
depth and occlusion: asked to judge one image, a model reliably gets "which of these is in
front" wrong. `azimuth` / `elevation` aim the camera, `zoom` multiplies the automatic
bounding-sphere framing (so one value means the same thing at any model scale), and
`projection` switches to orthographic for judging proportions.

Rendering drives Puppeteer's headless Chromium — the browser the PDF export already uses, and a
production dependency, so an npm-installed host renders without installing anything. A host that
skipped the browser download, or a sandbox that cannot spawn one, gets the install command
instead of an image; `presentShapeScript` is unaffected, since it never needed a browser. The
recovery is documented in `error-recovery.md`, so the agent reads it rather than retrying.

#### `@mulmoclaude/shapescript-plugin@1.0.1` — `presentShapeScript`: 3D visualizations from ShapeScript

The 3D tool is now an in-tree package instead of the npm-installed
`@gui-chat-plugin/present3d`. The ShapeScript parser, evaluator and Three.js renderer
(CSG via `three-bvh-csg`) were copied from the upstream MIT source and ported to this
repository's strict TypeScript settings (`noUncheckedIndexedAccess` +
`exactOptionalPropertyTypes`), which the upstream configs do not enable.

**The tool is renamed `present3D` → `presentShapeScript`**, and its endpoint moves from the
legacy `/api/present3d` extras path to the standard META-owned `/api/shapescript`. The Artist
role's `availablePlugins` follows the rename. Anything holding the old tool name — a saved
session's tool results, an external caller posting to `/api/present3d` — no longer resolves.

Why copy rather than keep importing: the plugin's UI and language surface are ours to evolve
now (the role prompt still told the model "ShapeScript only accepts literal numbers", which the
2.0 parser has not been true of for some time), and an in-tree package builds and typechecks
under the same gates as the rest of the repo.

`presentShapeScript` now BUILDS the model before it answers. A script that cannot render —
a syntax error, an undefined variable, a path that encloses no area, coordinates or colours
that overflow to infinity, a scene past the complexity budgets — comes back as a structured
diagnostic (`PARSE_ERROR` / `EVALUATION_ERROR` / `LIMIT_EXCEEDED`, with the line and column
where it can be known) instead of opening an empty viewport. `rnd` / `rand()` draw from a
seeded generator so the server's validation and the browser's render cannot disagree.

### Fixed

#### `@mulmoclaude/shapescript-plugin@1.1.1` — a stray `}` in a model hung the parser, and with it the whole host (PR #3058)

`parseShapeScript("cube { size 1 }\n}")` never returned. `parseNode()` answers `null` at a
`}` — that is how a BLOCK's loop stops, leaving the block itself to consume the brace. At the
TOP level there is no block to close: nothing consumed the token, the position did not move,
and the top-level loop spun on that same `}` forever.

The parse is synchronous and runs in-process, so this was not one stuck request. It pinned the
host: a 4394-character agent-written model with one extra `}` on its last line (41 to 40) left
MulmoTerminal's server still LISTENing on its port at 100% CPU, accepting nothing, with every
`/api/*` call and websocket timing out until it was restarted. MulmoClaude runs the same plugin
the same way.

An unmatched brace is now a `PARSE_ERROR` reported at its own line and column, like every other
diagnostic `presentShapeScript` returns.

Ships `@mulmoclaude/accounting-plugin@3.0.0`, `@mulmoclaude/chart-plugin@3.0.0`, `@mulmoclaude/collection-plugin@4.6.0`, `@mulmoclaude/common@1.2.0`, `@mulmoclaude/core@4.8.0`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@3.0.0`, `@mulmoclaude/html-plugin@4.0.0`, `@mulmoclaude/markdown-plugin@4.1.0`, `@mulmoclaude/markdown-utils@2.2.0`, `@mulmoclaude/mulmoscript-plugin@4.8.0`, `@mulmoclaude/shapescript-plugin@2.5.0`, `@mulmoclaude/spotify-plugin@2.0.0`, `@mulmoclaude/x-plugin@1.0.3`.

---

## [1.15.1] - 2026-09-03

**A stdio MCP server run on the host from inside the Docker sandbox now actually reaches the agent.**

### Added

#### `@mulmoclaude/mulmoscript-plugin@4.6.0` — `presentMulmoScript` の `filePath` が任意の絶対パスを受ける (PR #3042)

Released 2026-09-03. `filePath` は `artifacts/stories/` の中しか指せず、リポジトリに置いた
デッキや他のツールが書いた台本は、ワークスペースにコピーしない限り開けなかった。任意の絶対
パスの `.json` スクリプトも開けるようにした。**相対パスの意味は一切変わっていない** —
`normalizeStoryPath` → stories ディレクトリ、byte for byte。

規則は新規に発明したものではなく、`presentDocument` / `presentHtml` の `path` 引数が既に採って
いるもの (`@mulmoclaude/core/files` の byPath ops) をそのまま踏襲する: 字句チェックのみ (NUL /
`.` / `..` / 空セグメント / 拡張子)、封じ込めチェックは意図的に無し — 名指しされたファイルを
開くのがこの形式の目的で、エージェントは元々そのファイルを直接読み書きできる。新しいのは view
も読めるようになること。realpath 経由で REGULAR FILE を要求し、symlink は指す先で判断する
(解決後の拡張子も再検査 — CWE-59)。

生成物 (動画 / ビートクリップ / PDF) は mulmocast がスクリプトのディレクトリから導出する
(`buildContext` の `basedir: path.dirname(absoluteFilePath)`) ので、絶対パスのスクリプトの出力
はその隣に出る。stories 相対の綴りが存在しないため、ワイヤ参照も絶対パスのまま返す
(`outputRef`) — `resolveStory` がその形をそのまま読み戻す。

**ホストの opt-in が全体を制御する。** 絶対パスは `files.byPath` / `backend.byPath` を供給した
ホストでのみ有効で、渡さないホストは 4.5.2 と同じ stories 限定動作のまま (誤解決ではなく拒否)。
core だけがそれを見て server ops が見ていない、という半分だけの opt-in は初回レビューで潰した。

`root` / `extraRoots` (#3014) には触れていない。「非デフォルト root では生成を拒否」の理由は
`generationKey(kind, filePath, key)` が root を含まず 2 つの root の同じ*相対*パスが衝突する
からで、絶対パスはそれ自体が `filePath` として一意なのでこの衝突は起きない。

新規 export: `isAbsoluteStoryPath`, `STORY_SCRIPT_EXTENSIONS`, `STORY_TARGET_EXTENSIONS`。

### Fixed

#### A stdio MCP server opted into `hostExecInDocker` never reached the agent (#3018, PR #3036)

The documented opt-in that runs a stdio MCP server on the host while the Docker sandbox is on has
never worked, for any server, since it shipped in #1421 Phase B (2026-05-18). The shim logged
`stdio→http shim ready`, `/api/diagnostics/report` listed the server, and the agent got zero
tools. Two independent defects, either one enough on its own.

**The spec named the wrong transport.** `prepareUserServers` wrote `{ type: "http", url: "…/sse" }`,
but `supergateway` defaults `--outputTransport` to `sse` for `--stdio` and serves a GET stream at
`/sse` with POSTed messages at `/message` — there is no `POST /sse`. The CLI treats `type: "http"`
as Streamable HTTP, so it POSTed `initialize` to the stream path, took a 404, and registered the
server with no tools.

**The readiness probe consumed the gateway's only session.** `supergateway` keeps a single MCP
`Server` and calls `server.connect()` on every `GET /sse`; the second connect throws
`Already connected to a transport` inside an Express handler, which is unhandled and takes the
gateway down with its stdio child. `probeOnce` opened that stream and never released it, so the
agent's connect was always the fatal second one. Closing the probe's stream does not help — the
gateway never calls `server.close()`. Readiness is now proven by `POST /message` without a
`sessionId`, which answers 400 from a route that never touches the `Server`.

**Why both signals looked healthy.** The `shim ready` log came from a probe that validated the
**SSE** endpoint while the caller labelled the spec `http` — the probe was quietly proving the
mismatch. And "MCP servers" in `/api/diagnostics/report` is `Object.keys(loadMcpConfig().mcpServers)`,
read from `config/mcp.json`: it reports what is **configured**, never what is **connected**. The
CLI does report `status: "failed"` for the server, but nothing on the host side reads it, so no
error surfaced.

**Nothing to change in your config.** A `config/mcp.json` entry that was correct before is correct
now. User config still accepts only `http` and `stdio`; the `sse` spec is produced internally by
the shim and `isMcpServerSpec` continues to reject it, so the Settings UI gains no new option.

Verified end to end through the real `prepareUserServers` + `startStdioHttpShim` + `claude` CLI
against `@modelcontextprotocol/server-memory`: `status: "connected"` with all nine tools.

#### `@mulmoclaude/core@4.7.0` — a version-only republish of 4.6.0, no code change

Released 2026-09-03. The 4.6.0 publish had already landed when the release was re-run, and npm
refuses to republish a version, so the repair is a new number rather than a re-publish of the old
one (the same reasoning as 4.1.1). **The two are the same build**: the published tarballs are
identical across all 452 files except the `version` string, and the tree between the tags differs
by that one line.

Nothing to do if you are already on 4.6.0. No dependency ranges move — every consumer declares a
`^4.x` caret and converges on 4.7.0 on its own.

#### `@mulmoclaude/core@4.6.0` — a custom view's staging base is decided per SLUG, not per root (#3031, PR #3032; mulmoterminal#1957, mulmoterminal#1955)

Released 2026-09-03. Also shipped unchanged as 4.7.0 (above). `readSourceAwareFile` prepended the `data/skills/<slug>/` staging base for
every project-scope collection whenever the ROOT had a staging tree, without checking that the
slug itself was staged — `stagingSkillDir(root, slug)` only answers "does this root stage" and
then joins the slug.

A staged workspace does not hold only staged collections. It also holds ones imported through the
discover panel and ones committed directly under `.claude/skills/`, and a leftover
`data/skills/<slug>/views/*.html` beside one of those won on every read — silently, and against
the copy the repository actually commits.

The read and the custom-view delete path now share one predicate, the newly exported
**`stagedSkillDir(workspaceRoot, safeSlug)`**, which returns `<staging>/<slug>` only when that
slug's own `schema.json` is present. `views.ts` had always made this check in `canonicalBase` /
`schemaWriteTargets`, and its JSDoc has claimed "Matches `readCustomViewHtml` so reads and deletes
agree on both layouts" since #1836 — sharing the function is what makes that structurally true
instead of a convention two files had to remember.

**Unchanged**: properly staged collections (staging still wins), imported collections, roots with
no staging tree (`skillsStagingDir` → `null`), and `user` / `feed` scope. The behaviour moves only
for a slug that has a stale staging view but no staged schema of its own — there the committed
copy now wins.

The evidence check uses `lstat`, so a symlink standing in for `schema.json` is not evidence, and
it **propagates** anything that is not `ENOENT` / `ENOTDIR`. Collapsing an unreadable staging tree
into "unstaged" would quietly serve the other base's copy, which is the masking the read loop
already refuses (Sourcery review on #3032). The delete path inherits the same `lstat` semantics —
previously `stat`, which followed symlinks.

Why this had to land in core: a host binding cannot express the decision. `skillsStagingDir` is
`(workspaceRoot: string) => string | null` and never sees the slug, so MulmoTerminal could fix
which ROOTS stage (mulmoterminal#1955) but not which SLUGS are staged. Fixing it here lands for
both hosts at once.

**No dependency ranges were swept.** Every consumer declares a `^4.x` caret, which floats across
minors, so they resolve 4.6.0 on their own; nothing in this tree imports `stagedSkillDir` from the
published package, so the sweep would be tidiness rather than delivery (the same reasoning as
4.1.1 / 4.3.0). Also refreshed in this window: `zod` `^4.5.2` → `^4.5.4`, plus `@types/node` and
`tsx` on the dev side (PR #3030).

Ships `@mulmoclaude/accounting-plugin@3.0.0`, `@mulmoclaude/chart-plugin@3.0.0`, `@mulmoclaude/collection-plugin@4.6.0`, `@mulmoclaude/common@1.2.0`, `@mulmoclaude/core@4.7.0`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@3.0.0`, `@mulmoclaude/html-plugin@4.0.0`, `@mulmoclaude/markdown-plugin@4.1.0`, `@mulmoclaude/markdown-utils@2.2.0`, `@mulmoclaude/mulmoscript-plugin@4.6.0`, `@mulmoclaude/spotify-plugin@2.0.0`, `@mulmoclaude/x-plugin@1.0.3`.

---

## [1.15.0] - 2026-08-30

**TeX math in the markdown preview, and icons that no longer overlap their neighbour.**

### Fixed

#### An emoji icon rendered at the icon font's metrics and overlapped the button beside it (#2986, PR #2988; #3003, PR #3006)

A `schema.icon` that is not a Material Symbols name — an emoji, most often — was handed to the
icon font anyway. The font drew it at its own metrics, which pushed the glyph outside its box
and over whatever sat next to it. Icons are now classified before anything renders them:
`iconGlyph.ts` decides what a given string _is_, and the shared `IconGlyph` component is the one
path every surface goes through — the collections index, the collection header, the related
menu, action buttons, feeds, the roles screen and the launcher's shortcut rail.

Emoji are supported deliberately rather than by accident, the icon-font path carries a11y
attributes, a blank fallback no longer leaves an empty glyph, and the containment that keeps an
oversized glyph inside its box no longer depends on the build configuration. Two Tailwind
`@source` directives were needed alongside it (#2989, PR #2994): the classes that size and
colour a glyph are spelled out in `@mulmoclaude/core`, which the collection plugin's Vite root
does not cover, so they fell out of the plugin's own stylesheet and only the host app kept
rendering them.

#### The dev client proxied to a port the backend was not on (#2975, PR #2977; #2981, PR #2982; #2995, PR #2997)

`yarn dev` starts two panes with no ordering guarantee, and the backend does not always get the
port `PORT` asked for — a busy default makes it walk forward. The client half derived its proxy
target from `PORT` regardless, so whenever the request could not be honoured the two addressed
different ports and the UI sat on "Can't reach the backend".

The wait now FOLLOWS the port the backend published rather than the one it was asked for, and
Vite re-aims itself when a late publish arrives. `.server-port` is cleared before either pane
starts so a leftover file from a dead run cannot be mistaken for this startup's, and it is
written atomically — a reader arriving between the truncate and the write used to see an empty
file, and one arriving mid-write could see `3002` cut to `300`, which parses as a perfectly
valid port nothing is listening on. `PORT=0` is usable now: the OS-assigned port was unknowable
when Vite evaluated its config, and it is knowable once the backend binds it and says so.

#### A write could lose its rename on a loaded Windows runner (#2972, PR #2974)

`writeFileAtomic` retried a Windows rename for about 430 ms. That was not enough under
contention: the notifier's `active.json` write threw, and the listener waiting on it timed out
ten seconds later — while the contention it was retrying through had long since cleared. The
async ladder now runs to about four seconds, because waiting there is nearly free: the call
yields. The synchronous ladder deliberately stays at 430 ms, since `sleepSync` parks the whole
thread and a longer budget would not delay one write, it would freeze the process.

### Added

#### Collections and feeds carry an accent colour (#2987, PR #2998)

A collection or feed can name an accent colour, which the launcher draws as a pale ground
behind its pinned shortcut. The colour survives a reload, and an invalid one falls back
instead of taking the whole collection down with it.

#### TeX math in the markdown preview

`$…$` and `$$…$$` now typeset in the markdown plugin's document preview, rendered as
self-contained MathJax **SVG** — no stylesheet and no webfont files enter the published
tarball, and the formula inherits the surrounding text colour through `currentColor`. Marp
decks already rendered math (marp-core has it on by default, also via MathJax SVG), so the
two halves of the same document now agree.

The inline `$` rules are deliberately strict, because `$` is a currency symbol far more often
than it is a delimiter: no whitespace may hug either delimiter, a digit may not follow the
closing `$`, an ASCII alphanumeric may not precede the opening one, and the body may not span
a line break or be shaped like money. So `牛丼は $100 と $200 です。`, `US$5`, `$5-$10` and
`$1,000$` stay prose, while `円周率は$\pi$です。` typesets. `\$` remains a literal dollar.

`mathjax-full` loads lazily on the first formula, exactly as `mermaid` does — a document with
no math pulls in nothing.

"Shaped like money" is read from the SHAPE of the number rather than from which separator
appeared, because a comma groups thousands in English and marks the decimal in most of Europe
while a dot does the opposite — a rule naming one of them fails half the world's authors either
way. **Two separators or more** is a formatted amount and stays prose: `$1.000,50$`,
`$12,345,678$`, `$1 000,50$`. **One separator is a number and typesets**, whatever follows it:
`$1,5$`, `$3.14159$`, `$3.141$`, `$1,000$`.

That last part changed in 2.2.0. Reading "three digits after one separator" as money took every
three-decimal constant a maths article writes — π `3.141`, √2 `1.414`, e `2.718`, φ `1.618`,
γ `0.577`, Avogadro `6.022`, g `9.807` — and left it as literal `$…$` in the prose. What it
bought was `$1,500$`, and that turns out to be a shape currency prose never reaches: every
realistic way of writing a price dies at the earlier rules — `$1,000 と $2,000` and
`合計 $1,000から$500` by the no-whitespace-before-the-close rule, `$1,000-$2,000` by the
no-digit-after-it rule, `US$1,000` by the no-alphanumeric-before-the-open rule, and
`価格は $1,000 です` by having no closing `$` at all. What is left is `$1,000$`, both delimiters
written out — the same shape this module already read as maths for `$5$`, since a person quoting
a price writes `$1,000` and it is the DOUBLED delimiter that makes it a formula. One reading now
covers both.

2.0.0 rejected every digits-and-separators body instead, and that was too wide: `1秒を
$10000$ 個のステップに割る` and `答えは $1$` are how a maths article writes a number, and both
came out with the dollars still sitting in the prose. The shapes that actually appear in
currency text were already covered by the other rules — `$100 と $200` by the
no-whitespace-before-the-close rule, `$5-$10` by the no-digit-after-it rule, `US$5` by the
no-alphanumeric-before-the-open rule.

`renderMathNodes` also takes an optional EXTRA sanitising pass over the formula's SVG, run
after the mandatory one rather than instead of it. The TeX `html` package puts `\style` and
`\class` under the author's control the same way `\href` is, and DOMPurify's defaults keep
both attributes. That is harmless here — the markdown is a file on the user's own disk, and
CSS box positioning does not apply to SVG child elements — but it breaks the invariant of a
host that renders stranger-written markdown on a signed-in origin and has banned
author-controlled `class` / `style` outright. Such a host now passes its own policy instead of
forking the renderer. It composes rather than replaces — the baseline runs before it, and again
after it — so a policy that only strips attributes cannot accidentally re-admit
`\href{javascript:…}`, and one that returns markup of its own cannot inject it. Nothing changes
by default.

`@mulmoclaude/markdown-utils` shipped this as **2.0.0** rather than 1.5.0: 1.4.0 published a
`MathSanitizer` type that no longer exists, and the third argument it named meant "instead of
the baseline" where it now means "as well as". Both consumers here pass two arguments and are
unaffected, but the rename is a source break for anyone who read the published type. **2.1.0**
follows with the narrowed inline-`$` rule described above.

Ships `@mulmoclaude/accounting-plugin@3.0.0`, `@mulmoclaude/chart-plugin@3.0.0`, `@mulmoclaude/collection-plugin@4.6.0`, `@mulmoclaude/common@1.2.0`, `@mulmoclaude/core@4.7.0`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@3.0.0`, `@mulmoclaude/html-plugin@4.0.0`, `@mulmoclaude/markdown-plugin@4.1.0`, `@mulmoclaude/markdown-utils@2.2.0`, `@mulmoclaude/mulmoscript-plugin@4.5.2`, `@mulmoclaude/spotify-plugin@2.0.0`, `@mulmoclaude/x-plugin@1.0.3`.

---

## [1.14.0] - 2026-08-26

### Fixed

#### Attachments over 1 MB never reached the server — every bridge (#2956)

`attachChatSocket` never set `maxHttpBufferSize`, so Socket.IO's 1,000,000-byte default
applied. Base64 inflates a payload by 4/3, so any attachment over roughly 730 KB of raw bytes
closed the connection before the server could validate it or return an ack — well short of the
20 MB base64 budget `parseAttachments` enforces, which was therefore unreachable. The bridge
saw `timeout: socket has been disconnected`; the user saw no reply at all.

Measured against the real socket: 700 KiB relayed, **900 KiB closed the connection**. After
the fix, 15 MiB (exactly the 20 MB base64 budget) relays and nothing under it disconnects.
The frame limit is now the attachment budget plus 4 MB of headroom, so `parseAttachments`
— still 10 attachments and 20 MB — is the gate a bridge actually hits. The socket is
authenticated at handshake and loopback-only.

This affected Discord, Telegram, LINE and Mastodon alike. Phone photos and screenshots are
routinely over 1 MB, so most of them were being dropped. Released as
`@mulmobridge/chat-service@1.1.0`.

#### Discord attachments were never forwarded (#2939)

The bridge did not read `msg.attachments`, and an `if (!text) return;` discarded image-only
posts before anything else ran — pasting a screenshot did nothing. The wire protocol had
carried attachments since #382; Discord was the one bridge not connected to it.

Files are now downloaded from Discord's CDN (host-restricted, so a tampered gateway payload
cannot become an SSRF primitive) and forwarded, with a post carrying only files sent under
`Describe / analyze this file.` — chat-service rejects an empty `text`, which is why the
failure was silent. Caps mirror what the server accepts: 8 MB per file and 20 MB of base64
per message, spent against Discord's declared sizes before download and re-checked against
the bytes in hand afterwards, so nothing is truncated server-side without the user being told.
Released as `@mulmobridge/discord@1.1.0`.

#### Mastodon image-only DMs carried the bot's handle as the prompt (#2952)

`stripLeadingMentions` required trailing whitespace, so a mention that ended the body survived:
a DM of `@bot` plus an image reached the agent with `"@bot"` as its instruction. A reply
carrying media with a genuinely empty body was rejected by `text is required` and lost the
image outright. Fixing the strip alone would have moved the first case into the second, so the
placeholder shipped with it.

`collectImageAttachments` also had no total-size check — four images at the 8 MB cap is about
42 MB of base64, past both the server budget and the socket frame. Images are now trimmed to
what one message can carry, with the remainder noted in the body.

Behaviour change: a bare `@bot` mention carrying neither text nor images is now ignored, where
it previously reached the agent as `"@bot"`. Released as `@mulmobridge/mastodon@1.1.0`.

### Released 2026-08-25

- `@mulmobridge/chat-service@1.1.0`
- `@mulmobridge/discord@1.1.0`
- `@mulmobridge/mastodon@1.1.0`

### Added

#### Every beat type is editable, not only an all-slide deck

The editor was shown only when every beat was a `slide`. That was a limit of the OLD iframe
deck editor, which understood decks and nothing else — it stayed in place through the move to
`@mulmocast/beat-editor` and kept a markdown script read-only for no reason. The editor handles
all eight types (`textSlide` / `markdown` / `chart` / `mermaid` / `image` / `movie` / `slide` /
`html_tailwind`).

The per-beat list is still there, and is still what opens first — rendering each beat's image
happens on its mount, so it stays the default. The editor is one click away on an **Edit** tab.

#### `presentMulmoScript` can revise one beat instead of resending the deck (#2949)

`filePath` + `beatIndex` + `beat` replaces that one beat and presents the result. Asking the
agent to change a single slide used to mean re-sending the whole script: expensive on a long
deck, and it overwrites anything edited in the canvas meanwhile.

`beatIndex` and `beat` are required together — an index with no replacement is reported rather
than ignored, since ignoring it would look like a successful edit that changed nothing.

#### Leaving the deck editor writes the pending edit (#2949)

Asking the agent to change a script means moving focus out of the editor first — and in
MulmoTerminal the agent is a terminal, so there is no "message sent" event a plugin could hook.
Flushing on the way out lands ahead of every request without the host announcing one.

The debounce is short enough that it has usually fired already; this closes the case where it
has not, which would otherwise have the agent read a file missing the last thing the user typed.

#### An agent's edit to a MulmoScript now appears in an open canvas (#2949)

The preview only updated when the person in front of it typed. An agent writing the same
script left the canvas showing the old file until it was reopened — the plugin's pubsub
channel carries image / audio / movie generation, and nothing carried the script itself.

`updateScript` / `updateBeat` now broadcast after the write lands, and an open View reloads
from disk. Every write carries an `origin`, and a View ignores the echo of its own: without
that, a save would come back and rebuild the element the caret is in on every keystroke.

This is the first half of "a human and an agent taking turns on the same script". Flushing the
editor's pending keystrokes when a request is sent to the agent, and locking the editor while
the agent works, are still to come.

### Changed

#### The MulmoScript deck editor now runs on `@mulmocast/beat-editor` (#2945)

`@mulmocast/deck-web` is deprecated as a rename, but the component the plugin used —
`MulmoScriptDeckEditor` — was removed along with the iframe editor, so this is a swap rather
than a rename. `BeatListEditor` takes and emits a beat array, and the script goes through
`beatsOf` / `withBeats` on the way in and out; writing `{ ...script, beats }` by hand would drop
`presentationStyle` and `slideParams` silently.

The `layout="compact"` prop is gone: the editor lays itself out from its own width, so inside
the plugin card the editing pane moves below the beat list instead of beside it.

This also fixes a stylesheet gap that predates the migration. Nothing imported the editor's
`style.css`, and Tailwind only scans the package it is building, so the deck editor had been
rendering without `w-96`, `min-h-0`, `overflow-auto` or `border-r`. It is imported from the
plugin now, which keeps it correct on any host rather than one that remembers to add an
`@source`.

`@mulmoclaude/mulmoscript-plugin` goes to **4.0.0** — the peer dependency change is breaking.

### Fixed

#### The lint called a Japanese wiki page both missing and orphaned at the same time (#2944)

`index.md` supports three shapes, and one of them — `- [[page name]]` — derives
the entry's slug by slugifying the text between the brackets. For a page file
named in Japanese that produced `-4`, while the file itself is indexed under its
real stem. The two never met, so the same page was reported as an index entry
whose file is missing AND as a file the index never mentions. Following either
diagnostic makes it worse.

Entries whose only identifier is human-written text now keep a safe non-ASCII
name verbatim, the same rule the "create this page" hint uses. ASCII entries are
untouched: `- [[Sakura Internet]]` still indexes `sakura-internet`, and a name no
file could carry still falls back to the old slug rather than becoming an empty
entry.

An index entry written with no page name at all — `- [[|display text]]` — used to
borrow the display half as its slug, so a typo could quietly name a real page and
disappear from the report. It is now reported as a malformed entry instead, with
a message that says what is wrong rather than the old "references `` but the file
does not exist".

One consequence worth knowing about: `findTagDrift` looks its pages up by
`entry.slug`, so for these pages it has been silently skipping the check
entirely. It now runs, and a wiki with genuine frontmatter/index tag differences
on non-ASCII pages will start reporting them.

#### Wiki pages named in Japanese could not be opened, and every link to one was reported broken (#2940)

A wiki page's slug IS its filename stem, so a page saved as
`不耕起栽培-カバークロップ4年計画.md` is indexed under exactly that name. Every
lookup, though, ran the target through `wikiSlugify` first — which strips all
non-ASCII — and then searched for the remnant, `-4`. Nothing could match: opening
the page returned `pageExists: false` and told the agent to create
`wiki/pages/-4.md`, the lint flagged each `[[…]]` link to it as broken, and the
graph dropped the edge. One reporter had 44 of 50 pages in this state; the six
that worked were the ones whose index.md title happened to equal their filename,
which is the only fallback that existed.

Resolution now goes through one shared rule, `matchWikiSlug`: try the untouched
name against the known page slugs first, then the slugified form. ASCII links are
unaffected — `[[Sakura Internet]]` still finds `sakura-internet.md` — and a page
file whose name carries capitals (`MyPage.md`) now resolves too, which it did not
before. The page resolver, the lint and the graph all call it, so they cannot
disagree again, and a "page not found" now names the file the author actually
meant.

The lint also gained the index.md title fallback the resolver and the graph
already had, so a link written as a page's display title is no longer reported
broken while both of them follow it.

The write path never had this problem: it validates with `isSafeSlug`, which
accepts non-ASCII names, as does the router guard. Only reads were broken.

#### A phone view's page ends early instead of coming back with a hole in it (#2924)

A mobile view's images are inlined host-side as `data:` thumbnails, inside a
900 KB per-page budget — a phone view gets no view token and no `dataUrl`, so
unlike a desktop view it cannot resolve an image on demand afterwards. When the
budget ran out, the offending field was left as its path and the walk carried
ON, so a smaller thumbnail later in the same page still fitted. The page then
arrived with one arbitrary record showing a placeholder while its neighbours
were fine — which reads as a corrupt record, not as a page that was too heavy.
No error anywhere, and on mobile no way to recover: that image was simply never
going to appear.

The budget now ends the page instead. The records that did not fit travel on the
NEXT page, with their thumbnails. `total` still counts every record behind the
view and `limit` reports what was actually returned, so the documented paging
idiom — `getItems({ offset: loaded.length })`, stop on `loaded.length >= total` —
carries on unchanged and skips nothing. A view that instead advances by the limit
it requested would skip records; both examples in `custom-view-remote.md` use
`loaded.length`, and the help now states the guarantee explicitly.

Measured on real photographs through the shipped resize (rotate → fit inside →
JPEG q72), at `imageMaxEdge: 384` and the default page limit of 50:

| thumbnail | before                        | after                    |
| --------- | ----------------------------- | ------------------------ |
| ≤17 KB    | 50 shown, 0 placeholders      | unchanged                |
| 18 KB     | 48 shown, **2 placeholders**  | 48 items, 0 placeholders |
| 20 KB     | 43 shown, **7 placeholders**  | 43 items, 0 placeholders |
| 25 KB     | 34 shown, **16 placeholders** | 34 items, 0 placeholders |

The same images render either way; what changes is whether the rest of the page
arrives broken now or intact on the next scroll. A real photo at 384 px inlines
to about 15 KB, which puts the default 50-record page just under the budget —
close enough that a collection of ordinary photos lands on the boundary and
loses one or two, which is what #2924 reported.

Two things deliberately keep the old behaviour: an image that is **unresolvable**
(missing file, undecodable source) is skipped in place rather than ending the
page, because a smaller page cannot fix it and stopping there would wedge paging
at that record forever; and a page is **never empty** — a first record whose own
thumbnail cannot fit keeps its path, so paging always advances.

Those two are the only ways a path still reaches a view, and both are now
**counted**: the preview caption reads `N images (M placeholders)`, where `M` is
every image the page hands back as a path rather than a `data:` URL. An image
that was merely deferred to the next page is not counted, because it is not on
this one. Leaving the forced first item uncounted would have let the caption
claim a page with no holes while showing one.

### Added

#### `@mulmoclaude/core@4.3.0` — `putItems` reports the value shapes it does not refuse (mulmoterminal#1763)

Released 2026-08-17. `manageCollection` `putItems` gains a **`lint`** block beside
`written` and `rejected`: the strict-tier findings on the rows it just wrote.

Only `core`'s version and the launcher's DEP RANGE move. The plugins keep their
declared ranges — a `^4.x` caret floats across minors, so they resolve 4.3.0 on
their own, and ratcheting them here would force a publish cascade for a change
none of them calls (the same reasoning as 4.1.1). The launcher's OWN version
stays 1.13.2, which `/publish-mulmoclaude` owns.

Record validation has had two tiers since the ontology work. The **enforced**
tier is the write gate — required fields, enum values, `primaryKey` = record id,
the things that make a record unopenable. The **strict** tier adds the per-type
checks (a `number` holds something numeric, a `date` is a real day, a `datetime` is the
civil `YYYY-MM-DDTHH:MM` shape the calendar can place) and is deliberately
report-only, so a collection whose rows predate the typed rules stays writable.
`getItems` reports it and `presentCollection` reports it. `putItems` did not —
so the one surface that could still fix the generator was the silent one.

What that costs, from the session that prompted this: an agent building a
tennis-court booking app generated 720 slots with `new Date(...).toISOString()`,
and `putItems` answered `{ written: [720 ids], rejected: [] }`. Publishing the
shared app then refused every record, because publish reads the strict tier. The
format was only half of it — `toISOString()` also converts, so a Tokyo court's
`08:00` became `15:00Z` on a US machine; had the shape passed, the app would have
published with every slot seven hours wrong (eight, the other side of a DST
change).

The rows are still written — turning these into rejections is the thing the
strict tier exists NOT to do. What changed is that the call now says so:

- `lint.rows` carries `{ id, problem }` for each flagged row, capped at
  `MAX_PUT_LINT` (10) — a generated batch is wrong the same way in every row, so
  ten samples say what a thousand would — with `lint.total` reporting the true
  count, so a capped list can never be read as a total.
- `lint.note` says what the reader has to know to act: the rows WERE written,
  the gate does not check value shapes, a full `getItems` listing warns about
  the same rows, and a shared app's publish refuses them outright.
- The key is ABSENT when every written row is clean, so a clean call reads
  exactly as it always did.
- Findings are computed on the record as WRITTEN (post-default, post-merge) —
  what a later read lints is what landed, not what the caller sent — and are
  skipped under `ablateValidation`, like the rest of the gate.

The tool's own prompt said `putItems` "validates every row against the schema",
which reads as full validation and is what makes a clean `rejected` look like
proof. It now names what the gate covers, says the shape of a value is reported
rather than refused, and tells the model to prove ONE batch before generating
thousands. The `datetime` entry in the authoring reference (`schemaDocs`,
`Field types`) now says outright that the type is a local wall clock rather than
an instant, that a generated value is FORMATTED and never converted, and that
the one legal `Z`-suffixed datetime is the one a shared app's server stamps.

### Fixed

#### The log says whether the broker PROCESS existed, not just whether it answered (#2842)

`brokerEverReady=false` was carrying two different failures with two different
fixes: a broker that launched and never finished booting, and one that never
launched at all. `error-recovery.md` resolved the ambiguity by asserting the
second — "no `broker ready` line anywhere → the broker never started" — and
measuring showed that inference is wrong for exactly the case that costs the
most time.

The broker now announces itself before it loads anything, through an `--import`
preload that runs ahead of its own entry module. Two signals, because they fail
for unrelated reasons and neither is worth losing: a marker file written
synchronously, and an HTTP beacon. The file is the one that beats a slow boot —
node is single threaded and tsx's transcode blocks the event loop, so the fetch
cannot complete until the boot it is meant to precede has finished. Measured on
the tsx path, both beacons reached the host 2 ms apart, while the marker landed
59 ms into a process whose boot went on for another 890 ms. The beacon stays
because it needs no shared filesystem, and the host accepts either.

`MCP tools were unavailable this turn` now carries `brokerEverStarted` and picks
its hint from it: the boot (the mount, the `tsx` path) when the process was
there, the spawn (the command, the paths, a missing module) when it was not.

**What this deliberately does not do.** The reporter's third suggestion was to
give up early rather than sit out the connect timeout, and the startup signal
above is what that would have been built on. Measuring it first is what stopped
it from being built. A broker that cannot be spawned does not cost 60 s: with
the command pointed at a binary that does not exist, the CLI surfaced the error
in 8.9 s, having already streamed text and run two tools, because a failed spawn
is immediate and it simply proceeds without the tool. The case that DOES cost
the full wait is a broker that launched and is still booting — where the signal
reports `started` and a fail-fast would have to hold off, or else kill a turn
that was about to succeed. So the only case a watchdog could catch is already
fast, and the slow case is one it must not touch. It would have added a way to
kill live turns and bought nothing.

#### A broker that never starts is not replayed into a second full connect wait (#2842)

When a turn dies on `MCP tool mcp__mulmoclaude__handlePermission … not found`,
the host waited 3 s and replayed it once. That wait was built for #2057, where
the broker comes up moments after losing the race and the replay genuinely
recovers the turn. It does nothing for the case #2842 reported: a broker that
never connects at all. There the replay sits out a second full connect wait and
ends in the identical error — the reporter measured 100.8 s to return one.

The startup beacon (#2898) is now read on BOTH sides of that wait, and only the
second reading can tell the two apart. The beacon is sent when the broker
answers `initialize`, so a broker that lost the race by a moment has not sent
one yet at the instant the turn fails — deciding on the first reading alone
would refuse exactly the replay that works. Reading it again after the wait
separates them: a beacon that arrived during the wait means the broker is
connected now and the turn is replayed as before; nothing on either side means
it is not coming, and the turn fails there instead of buying a second connect
wait first — one wait plus a few seconds rather than two. The retry warn carries
the verdict (`reason=never-ready` / `ready-during-wait`), so which of the two
happened is answerable from the log.

The connect-wait ceiling itself is untouched at 60 s. It exists for brokers that
are slow but do arrive, and lowering it would bring #2201's flake back — the
condition for giving up early has to be the absence of a liveness signal, not
elapsed time.

Refusing the replay made the beacon load-bearing, so it also had to stop being
droppable: it was one fire-and-forget POST, and any transient failure lost it for
good. It now makes up to three attempts, each bounded at 2 s and half a second
apart, and writes a line to the broker's stderr if every one of them fails. A
short timeout tried repeatedly beats one patient attempt here — the retry is what
absorbs a busy host, while a long timeout only delays the retry that would have
worked.

That budget is not decoration: the host reads readiness for a window derived from
it (8 s against the 7 s the attempts can take) rather than deciding at the end of
a fixed pause, because "no beacon" may only be read as "no broker" once delivery
has actually run out of attempts. Deciding sooner would refuse the replay for a
broker whose beacon is merely still in flight, which is the recovery this feature
is supposed to protect. The inequality between the two is a test, so they cannot
drift apart. A beacon that lands decides immediately, so the replay path still
costs the same 3 s — only the give-up path pays the longer window.

The error the turn died on is surfaced either way. It was being swallowed for a
replay; when the replay is refused, it is emitted instead of the turn ending
silently.

#### `yarn dev` served the SPA instead of an HTML page outside `artifacts/html/` (#2928)

`presentHtml`'s `path` form opens ANY page on disk, and the pane's iframe reaches
one outside the artifacts tree through the backend's `/htmlfile/<scope>/…` mount.
Vite's dev proxy never listed that prefix, so the SPA catch-all answered it —
with `index.html`, HTTP 200. The sandboxed iframe then tried to load the injected
`@vite/client` from its opaque origin, the browser refused it as cross-origin,
and the pane rendered blank. Dev only; production has no Vite in front.

The entry carries `xfwd: true` for the same reason `/artifacts/html` does — the
CSP names the browser-visible origin, which `changeOrigin` would otherwise hide —
and it bites harder here, because this mount also serves the page's images and
media.

`/htmlfile` joins the dev server's loopback-only guard in the same change, so
`MULMOCLAUDE_DEV_LAN=1` refuses it from the network like every other proxied
backend prefix. `test/config/test_viteDevProxy.ts` now checks the URLs the View
actually builds against the proxy table, and the proxy table against that guard,
so neither list can silently fall behind the other again.

#### `@mulmoclaude/core@4.2.0` / `@mulmoclaude/collection-plugin@4.2.0` — a server-stamped datetime reaches a page as a string

A shared collection can pin a `datetime` to the server's clock:
`public.submit.<cid>.stampField` makes the rules require
`request.resource.data[field] == request.time` on create and freeze it
afterwards. What is stored is therefore a Firestore `Timestamp` — and that is
what stops somebody writing yesterday into the field that decides who was
first.

A `Timestamp` does not survive the trip to a page. Structured clone drops the
CLASS and leaves `{ seconds, nanoseconds }`; JSON leaves
`{ type: "firestore/timestamp/1.0", … }`. `String()` of either is
`"[object Object]"`, so a page sorting by that field compares every row equal
and a stable sort leaves them in the order they were read — document id order.
MulmoTerminal's bundled first-come template ships exactly that sort, so its
queue ranked by id rather than by time. Nothing errored, and the ranks looked
plausible.

`core` now normalises at the store's read boundary, to one form:

```text
2026-08-15T23:05:54.605987654Z
```

UTC, nine fractional digits, `Z`, and each of those is load-bearing. RFC3339
allows offsets, and two strings with different offsets do not sort in time
order. Rounding to milliseconds makes two submissions in the same millisecond
compare equal — the burst a first-come app exists for. Fixed WIDTH matters as
much as the precision, for a reason easy to get backwards: trimming trailing
zeros is order-preserving, but MIXING widths is not (`…605Z` and `…605987654Z`
compare at the fourth fraction character, where `Z` outranks any digit). The
upshot is that lexicographic order IS chronological order, so an author's page
sorts with a plain string compare and is right.

Both halves are needed. A record is read, edited and written back WHOLE, so a
decoded stamp would return as a string; the rules freeze that field by
comparing `diff().affectedKeys()`, which refuses the write and every later one.
Dropping the key does not help — a removed key is affected too. So the write
puts the instant back, and it decides by PROVENANCE rather than by format: the
stored document is read first, and only a field that WAS an instant is
converted. A `datetime` holding a canonical-looking string that was never an
instant (imported data, a value somebody typed) stays the string it is. That
costs one extra round trip per update of a shared record, paid knowingly — the
alternative is guessing from the format, and a wrong guess silently changes the
stored type of somebody's data.

Decoding is scoped the other way, by DECLARATION: only fields the schema calls
`datetime`. Records may carry keys the schema never mentions, and rewriting one
because it happens to have `seconds` and `nanoseconds` would re-type live data
on a guess. Two concerns, two mechanisms.

Also in `core`: the record lint accepts the canonical instant for a `datetime`
(and nothing looser); the calendar converts an instant to LOCAL civil time at
the point of placement, leaving `parseIsoDateTime` civil and strict, because
that strictness is what stops an instant being placed on a civil grid with no
zone; and canonical validation is semantic, so `2026-02-30T…` (which the shape
alone accepted, and `Date.parse` then moved to March 2) and year `0000`
(outside Firestore's range, an exception at the write) are refused.

`collection-plugin` stops offering a stamped value for editing. A
`datetime-local` control cannot hold that string, so it rendered EMPTY — and
saving the record then wrote the empty value over a field the rules refuse to
see move, failing the whole update with a permission error that names nothing.
It is recognised by the value, because the declaration that pins it lives in
the app's `app.json`, which no UI reads.

Only `core` and `collection-plugin` move, plus the LAUNCHER's ranges for both —
`workspace-lockstep` requires the launcher's lower bound to match a bumped
workspace package, so that ratchet is not optional. The other plugins keep
`^4.1.0` on core: a caret floats across minors, so they resolve 4.2.0 on their
own, and ratcheting them would force a publish cascade for no gain. The one
that imports the new `isCanonicalServerTime` goes to `^4.2.0` because it needs
it. npm publish is a follow-up (`/publish`), and the two hosts bump after it:
mulmoserver (receptron/mulmoserver#188) applies the same decode at its own
Firestore read — it never goes through this store — and MulmoTerminal
(receptron/mulmoterminal#1747) carries the template and skill text plus the
ranking regression test. Design: mulmoterminal `plans/fix-shared-app-server-time.md`.

#### `@mulmoclaude/core@4.1.0` on npm is not the 4.1.0 in this tree — republished as 4.1.1

npm's 4.1.0 was published at 2026-08-14 18:56 UTC. PR #2915 merged at 23:16 UTC
and added `putItems`' `itemsFile` to the SAME version number, so two different
builds of `@mulmoclaude/core` now answer to 4.1.0: the published one has zero
occurrences of `itemsFile` in `dist/`, and zero in `assets/` — neither the code
nor the `collection-skills.md` / `error-recovery.md` text that documents it.
The tree's 4.1.0 carries 345 more lines across those three files.

A version is a promise about bits, so the repair is a new number rather than a
re-publish of the old one: nothing that already resolved 4.1.0 would fetch it
again, and a `^` range that picked up the drifted copy would keep it forever.
4.1.1 gives every consumer one copy to converge on.

Only `core`'s version and the launcher's DEP RANGE move. The plugins keep
`^4.1.0` — a caret floats across patches, so they resolve 4.1.1 on their own,
and ratcheting them here would force a publish cascade for no gain. The
launcher's own `version` stays at 1.13.2: that field is the `/publish-mulmoclaude`
flow's to move, and 1.13.2 already declares `^4.1.0`, which floats to 4.1.1 too.

Note for whoever publishes: this delivers the core half only. The host half of
#2915 — `server/agent/containerPaths.ts` and the `mcp-tools` binding that
supplies `sandboxWorkspacePath` — lives under `server/`, which reaches npm users
ONLY through a `mulmoclaude` publish. Until that happens, an npm-installed
sandboxed agent gets the `itemsFile` argument without the container-path
translation behind it.

### Changed

#### `@mulmoclaude/mulmoscript-plugin@4.4.0` — the deck editor's peer moves to `@mulmocast/deck-web@^2.0.0` (#2941)

Released 2026-08-24. The plugin's peer declaration still read `^1.1.1` while both
hosts had moved to deck-web 2.0.0, so every install printed
`incorrect peer dependency` and npm 7+ consumers would have hit `ERESOLVE`.

The declaration was stale rather than wrong: the plugin uses exactly two things
from deck-web — `MulmoScriptDeckEditor` (one dynamic import in `View.vue`, mounted
when every beat is a `slide`) and the `SlideLayout` / `SlideTheme` types — and
`MulmoScriptDeckEditor.vue.d.ts` is byte-identical between 1.1.1 and 2.0.0. The
2.0.0 major adds the `BeatListEditor` family and deprecates the iframe editor; it
does not change the contract this plugin consumes.

That also settles the stylesheet question 2.0.0 raises. Its new
`@mulmocast/deck-web/style.css` carries the Tailwind utilities `beatToHtml` and
`generateSlideFragment` emit — neither of which is in the shipped bundle. The path
this plugin takes, `MulmoScriptDeckEditor` -> `SlidePreview`, renders through
`<iframe srcdoc>` with a complete document from `generateSlideHTML()`, so it
depends on no host stylesheet and none was added.

No behaviour change and no source change — only the declared floor moves, which is
what stops a host from assembling a deck-web 1.x combination the code is not
tested against. Hosts satisfy the peer themselves; the launcher's dep range follows
the workspace-lockstep ratchet, and its OWN version stays put.

The deck editor's rendering has no automated coverage in this repo — nothing
references the `mulmo-script-deck-editor` testid and `mulmo-script-edit.spec.ts`
does not exercise a slide deck — so this rests on the contract being identical,
not on a run.

### Package releases

Ships `@mulmoclaude/accounting-plugin@3.0.0`, `@mulmoclaude/chart-plugin@3.0.0`, `@mulmoclaude/collection-plugin@4.4.0`, `@mulmoclaude/common@1.2.0`, `@mulmoclaude/core@4.4.2`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@3.0.0`, `@mulmoclaude/html-plugin@4.0.0`, `@mulmoclaude/markdown-plugin@4.0.0`, `@mulmoclaude/markdown-utils@1.3.5`, `@mulmoclaude/mulmoscript-plugin@4.4.0`, `@mulmoclaude/spotify-plugin@2.0.0`, `@mulmoclaude/x-plugin@1.0.3`.

## [1.13.2] - 2026-08-15

**Google sign-in on the remote host works again, and the plugin family that had
been sitting unpublished since June finally reaches npm.**

### Added

#### `putItems` reads its rows from a file, so a generated batch never passes through the model (#2914)

`manageCollection` `putItems` gains **`itemsFile`** — an absolute path to a JSON
file of record objects, read by the host — as the alternative to `items`.

The old shape had one way in, and it was the model's own output: to store 540
generated booking slots the agent had to write ~80 KB of JSON token by token,
even though a script had already produced exactly that JSON as a file. In the
session that prompted this, the agent declined to — and instead spawned the MCP
bridge itself and spoke JSON-RPC to it from a script it wrote. The judgement was
right (that batch cannot go through `items`); only the workaround was wrong, and
a hand-written MCP client fails invisibly and can leave a half-written
collection. The skill telling it to "let the script do the counting, then pass
the output to putItems" was asking for something the tool could not do.

The path is resolved against the workspace, on both sides. Under Docker the
sandbox mounts the workspace at `/home/node/mulmoclaude`
(`server/agent/config.ts`), so a sandboxed agent's absolute paths into it are
CONTAINER paths while this tool body runs on the host. A verbatim read would
ENOENT on every host whose workspace is not literally that directory — i.e. all
of them — so that one prefix is translated back to the workspace root, injected
as `ManageCollectionDeps.sandboxWorkspacePath`. No other mount is translated,
and the translated path still has to pass containment.

Refusals keep the new door from failing quietly, or opening too wide:

- **Absolute paths only.** The tool body runs in the HOST'S SERVER PROCESS
  (`server/agent/mcp-server.ts` POSTs to `/api/mcp-tools/<name>`), whose working
  directory is not the agent's. A relative path would not reliably error; it
  would resolve against an unrelated directory and either miss or read a
  different file of the same name. So it is refused, with the reason.
- **Inside the workspace only.** `manageCollection` is always available to the
  sandboxed agent, so an unconstrained absolute path would make this host-side
  handler a read primitive for the whole host filesystem: point it at any JSON
  array the server user can open, store the rows, read them back with
  `getItems`. Confinement denies that while costing the feature nothing — the
  workspace is where the agent's own generated files land.
- **One descriptor, not two lookups.** The file is opened once (`O_NOFOLLOW`,
  so a symlink is refused rather than followed; `O_NONBLOCK`, so a fifo cannot
  park the call on `open` itself) and every later decision is made about THAT
  descriptor. Checking a pathname and then `stat`ing and reading the same
  pathname would leave a TOCTOU window the containment check cannot close: the
  agent can write anywhere in the workspace, so it could point `rows.json` at an
  in-workspace file, call the tool, and swap in a symlink to a host file while
  the first `await` was pending. `realpath` + a `dev`/`ino` comparison against
  the open descriptor is what ties the checked path and the read bytes together;
  a mismatch refuses rather than reads.
- **A bounded read, not a read to EOF.** The size check bounds nothing on its
  own: `FileHandle.readFile()` runs to end-of-file, and appending does not
  change the inode, so a file that grows between the `stat` and the read slips
  past both the byte cap and the identity check. Measured on a real descriptor,
  a 2-byte file that passed the gate handed back 9,437,186 bytes. The read is
  therefore into a buffer of the CHECKED size plus one — the cap holds on the
  bytes actually taken, and that extra byte is what detects the growth, so a
  file still being written is refused rather than parsed as the truncated half
  it would otherwise resemble.
- **`items` and `itemsFile` are mutually exclusive.** Two row sets in one call
  has no correct reading: honouring one silently discards the other, and
  concatenating them writes rows nobody asked to write together.
- **1000 rows per call, and 8 MiB per file.** `putOneItem` validates and writes
  one record at a time, so an unbounded file holds the call open for minutes.
  Over the cap the call is refused WHOLE, before the first write — a truncating
  write that reported success would leave a half-filled collection nobody knows
  is half-filled. The row cap is checked on the resolved rows, so it holds for
  `items` too; the byte cap comes from `stat` before any read, because the row
  count only exists after the file has been read and parsed whole. A
  non-regular file (`/dev/zero`, a fifo) is refused at the same gate.

Everything else is unchanged: same per-row schema validation, same `mode`, same
`{ written, rejected }`. `collection-skills.md` documents the file route and
`error-recovery.md` names the bridge-spawning workaround so the agent meets the
answer before it improvises one.

#### An `enum` field can declare the value a new record starts on (#2839)

```jsonc
"status": { "type": "enum", "values": ["todo","doing","done"], "required": true, "default": "todo" }
```

The Add form opens on it, and a `putItems` row in `create` mode that omits the
field gets it — both paths, because a default the form fills but the tool
ignores is worse than none. `required: true` and a `default` go together: the
requirement is already satisfied, so the user just saves. `upsert` and `merge`
do NOT re-apply it; those edit a record that already carries an answer.

Only `enum` for now. Literals for the scalar types and `today` / `now`
sentinels for dates are the same request's later tiers, deliberately left until
this one has been used.

**Note for anyone who already wrote `default`.** The key parsed but did nothing
before this change, so a schema may carry one that is not among its `values`.
Two deliberate choices keep that harmless:

- **Nothing that loads today stops loading.** Membership is checked when
  `putSchema` WRITES a schema, not when discovery parses one. Rejecting at parse
  time would drop the whole collection out of the index over one cosmetic key —
  it would vanish from the UI with a log line as the only clue.
- **A stale value is treated as no default.** The Add form starts blank rather
  than on a value the `<select>` cannot offer, which would otherwise fail the
  save for a reason nothing on screen explains.

So a pre-existing `default` either starts working as written, or goes on being
ignored exactly as before. The only new refusal is at authoring time, where the
error names the offending field and lists the allowed values.

#### The collections index has a search box (#2837)

A substring over title and slug, case-insensitive, ANDed with the existing
Editable/Data chips. No match shows the same empty state the record list uses,
and its link clears both narrowings — either one can be the reason the grid went
empty.

The issue proposed user-defined tags with chips. Search goes first because tags
start empty on every collection that already exists: the filter only works once
someone (or the agent, at creation time) has classified things, and until then a
tag chip row narrows nothing. A search box works on the first workspace it meets,
needs no schema field, no agent-facing documentation, and no registry export — the
summary the index already fetches carries both searched values.

What it deliberately does not do is hide anything by default, so the "human vs
internal collection" half of the request is untouched and stays open.

#### The projection says what each audience may CHANGE, and who may change it (#2891)

`{tier}/config` gains `write[]`: per collection, the status field a transition
moves, the transitions THIS audience may make, the assignee field, and the mail
one queues. Nothing here grants anything — `firestore.rules` already allows
every one of these writes — it tells a page which buttons exist and lets a
refusal name itself instead of arriving as a permission error that names
nothing.

The transition tables differ per tier and that is the point. Staff move along
`collections[cid].transitions`; the person who booked moves along
`public.submit[cid].selfTransitions`. Publishing one table to both draws an
approve button on a customer's page that the rules refuse when pressed.

`writers` (owner / editor) and `rowWriters` (assignee) travel with it, into the
`member` tier only. One `member/config` is read by everybody `staffOf` admits,
and holding a role somewhere is not the same as being able to change a given
collection — a `viewer` reads the same entry as the front desk. It cannot be
answered per principal (one document, many readers) and the reader cannot look
their own role up: `apps/{aid}` is `readerOf(a, '*')`, which a per-collection
role does not satisfy. So the roster's answer travels with the declaration and
the page compares its own address to it. The assignment CANDIDATES are the two
lists together, derived rather than published a third time.

At publish the write tables follow the PROMOTED collection config, beside
`participantRead` and for the same reason: a manifest edited since the last
deploy would otherwise advertise transitions the live rules deny.

Design: mulmoterminal `plans/feat-shared-app-member-write.md`. The runtime is
mulmoserver#171 and #172; both go out before a host publishes any of this.

#### A shared app can declare a page per audience, not only a public one (#2877)

`public.view` named ONE page, for anonymous visitors. `views[]` names as many as
the app needs, each saying who it is for:

```json
"views": [
  { "id": "public", "audience": "public", "path": "views/booking.html", "collections": ["slots"] },
  { "id": "desk",   "audience": "member", "path": "views/desk.html",    "collections": ["bookings"] }
]
```

`audience` decides which DOCUMENT the page is published to, and therefore who
may read it — a rule cannot hide a field, so "the front desk sees this" is a
place rather than a filter. `member` lands under `apps/{aid}/member` (anyone
holding a role) and `participant` under `apps/{aid}/roster` (the whole roster);
`public` keeps `config/view`, which is already deployed. `id` becomes the
document id, so it carries a grammar rather than merely being unique.

The declaration is projected PER TIER (`projectAppViews`). A participant cannot
read `apps/{aid}` — their classmates' addresses are on it — so the datasets
their page draws, and the field their own row is found by, can only reach them
through their tier's own config. One shared projection could not serve both:
handed the staff datasets, a participant's page builds a query the rules refuse,
which fails rather than showing less.

`public.view` still parses and normalizes to `id: "public"`. Declaring both is
refused rather than resolved silently. Only one `public` view is allowed —
`config/view` is a single document, so a second would be published nowhere and
which was live would depend on declaration order.

Publish refuses a `participant` page naming a collection a participant cannot
reach, and judges that against the `participantRead` publish will PROMOTE (what
deploy staged) rather than what `app.json` says now.

Design: mulmoterminal `plans/feat-shared-app-member-view.md`. The rules are
mulmoserver#168 and the runtime mulmoserver#169; both go out before a host
writes any of this.

### Removed

#### The shared-app compiler leaves this package (`@mulmoclaude/core@4.0.0`)

`app.json` -> the documents a published app is made of, and the gate that refuses a
declaration, are no longer here. `AuthoredAppZ`, `projectApp`, `projectAppViews`,
`projectDeploy`, `projectPublish`, `publishProblems`, `normalizeViews` and everything
around them moved to [`receptron/sharedapp`](https://github.com/receptron/sharedapp), which
MulmoTerminal and MulmoServer consume by git ref.

They left because nothing in this monorepo consumed them. MulmoClaude neither writes nor
reads a shared collection: `projectApp` had no caller outside `packages/core` except
MulmoTerminal's deploy, and `setSharedCollectionsSupport(true)` is called in production only
by that host — without it `discovery.ts` refuses rather than skips. Meanwhile every change
to a shared app was a change to this package, a CI run, a merge, and a HUMAN npm publish
before the work could continue. In the 90 days before the split, **24 commits** paid that
toll, the most common of them being a new key in `app.json`.

The collection RUNTIME stays: discovery, the store, the Firestore backend, the host seam,
`appManifest`. MulmoClaude does use those. The line is declaration to document — anything
that reads or writes a live collection is on this side of it.

`test_sharedHostSurface.ts` is the ledger for it, and got shorter on purpose: what a host
still needs from this package is the runtime half, and a test now asserts the compiler does
not come back. Two implementations of one projection is the failure nothing here would
notice — this package's tests would pass on its copy while the host compiled with the other.

The seven bundled plugins move up a major with it. None of them use the removed exports;
what changes is their `@mulmoclaude/core` peer range, from `^3.6.0` to `^4.0.0`, which
excludes the version they were published against. Leaving the range alone would let a strict
peer resolution reject a fresh launcher install, so the range moves and the plugins are
released with it.

Design: mulmoterminal `plans/refactor-shared-app-module.md`.

### Package releases

Ships `@mulmoclaude/accounting-plugin@3.0.0`, `@mulmoclaude/chart-plugin@3.0.0`, `@mulmoclaude/collection-plugin@4.1.0`, `@mulmoclaude/common@1.2.0`, `@mulmoclaude/core@4.1.0`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@3.0.0`, `@mulmoclaude/html-plugin@4.0.0`, `@mulmoclaude/markdown-plugin@4.0.0`, `@mulmoclaude/markdown-utils@1.3.5`, `@mulmoclaude/mulmoscript-plugin@3.0.0`, `@mulmoclaude/spotify-plugin@2.0.0`, `@mulmoclaude/x-plugin@1.0.3`.

### Fixed

#### Remote host: Google sign-in failed with `Database is closing/hidden` (#2835, #2912)

Pressing **Sign in with Google** left the remote host offline behind a red
`Database is closing/hidden`, reproducibly, in both Chrome and Safari on macOS.
Nothing in MulmoClaude was wrong: `@firebase/auth` 1.13.4 added a
`visibilitychange` listener to `IndexedDBLocalPersistence` that treats a hidden
document as page teardown. The sign-in popup backgrounds the opener, so the
credential write `signInWithPopup` performs on return hits `_openDb()` while the
database is closed and throws. Reads degrade to an empty result; writes are
fatal and `_withRetries` does not retry them, so there is no recovery path — the
idToken is never handed back and `/connect` is never reached.

Upstream fixed it in firebase-js-sdk#10300 but has not published it, and
`firebase@12.17.1` still carries the broken auth. `firebase` is therefore pinned
to an exact `12.16.0` — the newest 12.x on `@firebase/auth` 1.13.3 — in the root
and in the launcher alike, since `server/remoteHost/` resolves `firebase` from
the launcher at runtime. The caret is deliberately gone so nothing floats back
to 12.17.x; #2835 stays open until a fixed release lets the pin be lifted.

#### A Web Push that does not arrive now says why in the log (#2903)

`sendWebPush` answered `null` for every failure — not signed in, non-2xx,
offline, timeout, unparseable body — and wrote nothing. Its caller logged only
the case where the push succeeded and reached zero devices. So the two answers a
reader actually needs, "tried and failed" and "never tried", were the same
observation from outside: #2886's reporter grepped the log for `web-push` and
got no lines at all, and settling it took reading the source.

Never throwing is the right design for a push fired from a turn-end hook, and
that has not changed. What changed is that failing is no longer invisible:
`SendWebPushOptions` takes an `onFailure` callback carrying a typed reason
(`not-signed-in` / `http-error` with its status / `network` with the thrown
message / `bad-response`), and the host logs it. The return type is untouched,
so this is not a breaking change for anything already calling it.

The caller now accounts for all three outcomes rather than one: a warn when the
push did not deliver, an info with the delivery counts when it did, and a debug
line when push is simply disabled in settings. That last one is deliberately
debug — the file sink records debug while the console starts at info, so it
lands in `server/system/logs/` where the search was run, without a line per turn
on anyone's terminal.

Ships as `@mulmobridge/web-push@1.1.0`.

#### An embed whose optional `idField` is empty reads as unset, not as a broken link (#2863)

`embedTargetId()` resolves an absent or empty `idField` to `""`, and the schema
contract calls that a fail-soft "no record". The detail panel had only two
branches — `found` and everything else — so a reference the author simply had
not filled in got the red "missing" card, with the id blank in the message
(「projects に「」のレコードが見つかりません」). An optional link that is
normally empty (task → project, task → goal) therefore made every healthy record
look broken, one red card per embed.

An embed with no target id now renders the same em-dash the panel's other empty
fields use. The card stays for the case it was written for: an `idField` naming
a record the target collection does not have.

#### A shared record's identity is its document id, not a field a submitter can name

The security rules can pin the DOCUMENT ID of a submission — `idFrom` ties it to
the submitter's uid, or to uid plus a field — and they cannot pin the VALUE of a
field: `validateOk` checks which keys are present and `keyFieldsOk` checks a
declared enum, but nothing compares `request.resource.data[primaryKey]` with the
path being written.

The firestore store returned a document's fields verbatim, so whatever the
writer put in the primary-key field became the record's identity to every
reader. A public submitter writing at their one permitted document id could
therefore claim a duplicate — or another member's record id — and be believed.

`firestoreStore` now takes the identity from the document id and overwrites the
field on read. For a record written through the store the two already agree
(`firestoreWrite` writes at the id it was given), so nothing changes for an
honest write; the spoof simply becomes unreachable.

`publish` refuses the declaration that made it reachable: a `public.submit[cid]`
whose `createFields` names the schema's `primaryKey`. There is nothing for that
field to do now — a submitted value is either equal to the id or a lie that is
discarded — and publishing a form field whose value is thrown away is worse than
not having it, because the author will believe submitters choose their ids.

This reverses a check added earlier in this release, which required the primary
key in `createFields` for the opposite reason (a record without one was rejected
by every reader). That was right about the symptom and wrong about the cure: the
identity belongs to the id the rules can pin, not to a field they cannot.

### Added

#### `app.json` may declare the URL name an app is handed out under

`AuthoredAppZ` accepts an optional `slug` — the name in `https://<host>/{slug}`,
kept separate from the `aid` for the reason the aid is a UUID: `apps/{aid}` is a
shelf every user of a deployment shares, its `allow create` asks only that you
name yourself owner, and availability cannot be checked because the app document
is unreadable until you are on its roster. A memorable id there is
first-come-first-served; a memorable NAME costs nothing to change, so that is
where the fightable one belongs.

It lives in the declaration rather than beside it because a reservation has to
travel with the repository. `appSlugs/{slug}` is unreadable until the app is
published (`allow read: if resource.data.published == true`), so nothing can ask
Firestore which slug an app holds — and a second file to keep in step with
`app.json` is the kind of pair that goes out of step silently. The host reserves
a slug and writes back the one it got (a wanted name can be taken), which a
strict schema would have made unwriteable.

Nothing in this package reads the key: reserving and publishing a slug is the
host's operation. The shape is stricter than a collection name — lowercase
alphanumerics separated by single hyphens — because it is BOTH a URL path
segment people retype and a Firestore document id, and a case rule would make
one name for a person and two reservations for Firestore.

#### A row-scoped writer (`assignee`), and the two keys a first-come queue needs

Three additions to the shared-app declaration, all of them paired with rules in
`mulmoserver`.

**`assignee`**, a fifth role, plus `collections.<cid>.assigneeField`. It reads
every row and writes only the ones assigned to it — the stylist who approves
their own bookings and not a colleague's. The four-role split could not express
that: `writerOf` does not look at the row, and `ownRow` identifies the SUBMITTER
(the customer), not the person the work belongs to. Putting the scope on the
collection instead would have made the receptionist inexpressible, so it goes on
the roster. Reads stay unscoped deliberately — a stylist who cannot see the
day's schedule cannot work. The field holds an ADDRESS, because that is the only
thing the rules can compare a member against; a `ref` to a staff collection
stores that record's primary key and matches nobody.

**`public.submit.<cid>.stampField`** pins a field to the server clock on create
and freezes it afterwards. A first-come app takes its capacity from RANK rather
than from a count — the rules cannot count documents, so "the first 8" can only
ever be a reading of the rows — and a rank is exactly as honest as the field it
sorts by. `idFrom` stops one person holding two places; nothing else stopped
them writing yesterday into the field that decides who was first.

**`public.submit.<cid>.window.fromField`** is an opening time that lives on
another record: `{ ref, collection, field }`, where the target carries epoch
millis. `window.from` is one instant for the whole collection, which is enough
for a survey and useless for anything recurring. The bound is not computed in
the rules — they have no usable date arithmetic and `request.time` is UTC, which
is the wrong answer for "08:00" — it is computed by whoever schedules the class
and merely compared. Not spelled `in`: that is an operator in the rules
language, and `w.fromField.in` does not parse there.

Publish refuses three new fail-closed traps: an `assignee` with no
`assigneeField` (which fails closed for that ONE member while the app keeps
working for everybody else), a `stampField` outside `createFields` (which
refuses every submission), and a `fromField` naming an unknown collection or a
field the submission never writes (which shuts the window for good). A member's
per-collection keys also joined the unknown-cid sweep.

#### One booking per slot: a document id that is a CLAIM about another record

The other answer to "who got there first". A class has a capacity, the rules
cannot count, so a first-come queue reads an order off `stampField`. A slot is
not countable at all — it is ONE thing — so the contested identity goes into the
document id, where Firestore decides it atomically: the second person to want
that slot is writing a document that already exists, which is an update, which
the public submission path never allows. No transaction and no retry.

**`public.submit.<cid>.idFrom: "field"`** with **`idField`** makes the booking's
id the slot's id. **`idIn`** (`{ collection, where? }`) is what makes that claim
worth anything: uniqueness alone only stops the same string being written twice,
and nothing stops a client bypassing the page and inventing a slot. `exists()`
is a FLOOR — a cancelled slot exists too — so the declaration may pin a state as
well. Publish REQUIRES `idIn` in this mode; without it the app silently accepts
bookings for things that do not exist.

**`public.submit.<cid>.window.untilField`** is the closing bound's per-record
twin, and it ships with the mode rather than later: a desk that opens per slot
and never closes is not a booking desk. Exclusive where `fromField` is
inclusive, so one slot's closing instant and the next one's opening instant may
be the same number.

**`public.submit.<cid>.mirror`** and **`collections.<cid>.mirrorOf`** are the
two halves of a public projection. A booking carries a name, an address and a
phone number, and Firestore rules cannot hide a field, so the public page must
not read bookings at all — it reads a slot row whose `state` is a COPY of "does
a booking with this id exist". The rules accept the two writes only as one
batch, in BOTH directions, so the copy cannot drift into advertising a slot
somebody already holds. Anybody may write the projection, because the only value
that passes is the true one and `state` is the only field that may move — which
is how a visitor who was just refused repairs the row that offered it to them.

**`public.view`** names one HTML file and the datasets it is handed. A form is
enough to ANSWER something and not enough to CHOOSE from what is available, and
a stylist-by-hour grid is not the far end of a table. The datasets are declared
rather than inferred from `public.read`, because inferring them produces this
feature's worst failure: the view renders, the data never arrives, and it draws
an empty grid with nothing anywhere to say why.

Publish refuses, each for a failure nothing else would report: a `field` id with
no `idIn` or naming a collection that does not exist (or itself, which a create
can never satisfy); either half of a mirror without the other, a mirror of
itself, and — the one a manifest-only check misses — a mirror whose `mirrorOf`
was never DEPLOYED, since publish takes one half from `app.json` and the other
from staging; an `untilField` naming an unknown collection or an unwritten
field; a view fed a collection outside `public.read`; and a `view.path` that is
not exactly one HTML file directly under `views/` (the host reads that path to
decide what to publish, and what it publishes is world-readable).

#### Publishing a shared app: `manageCollection` action `publishApp`

A repository that declares a shared app (`app.json` + collections with
`storage.type: "firestore"`) can now publish it — the member roster, the public
read/submit configuration, and every shared collection's schema — to
`apps/{aid}` in Firestore, where the deployed security rules read it.

Publishing is the one operation in the collection surface that changes what
every member sees the moment it runs, so the action is built as a gate rather
than an upload:

- **The declaration is compiled, not copied.** `app.json` is what a human
  writes; the Firestore document is what the rules read, and the differences
  are stated in one place (`publishProject.ts`). The load-bearing one is the
  submit window: authored as ISO strings, published as epoch millis, because
  the rules do not coerce a string to a timestamp — comparing one with
  `request.time` is a type error, which denies, so an ISO string that reached
  Firestore would present as "nobody can submit" with nothing saying why.
  `memberEmails` is likewise derived from `members`, never authored.
- **It refuses declarations that are silently permissive** — chiefly a
  submission bound to its submitter (`idFrom: "auth.uid"`, `emailField`,
  `audience: "participant"`) in a collection that does not declare
  `submitOnly`, which is the difference between "the submitter said this" and
  "someone with a writer role said this on their behalf".
- **It refuses declarations that would silently deny everyone** — an
  `initialStatus` with no `statusField`, a required field outside
  `createFields`, a mail transition the state machine forbids. Each of these
  produces a permission denial that carries no explanation to the person
  hitting it.
- **It refuses to publish over live records the new schemas would break**,
  listing them, until the caller passes `confirm`.
- **It signs what it writes** (`publishedBy` / `publishedCommit` /
  `publishedAt`, plus `publishedDirty` when the working tree was modified) and
  keeps the previous app document in `previousPublished` for rollback.

CI publishing is deliberately not included: an owner-role service account is a
new kind of principal in a permission model that currently assumes the roster
is people.

### Changed

- **`manageCollection` の `publishApp` を削除**（API の削除だが **3.10.0**。理由は下記）。
  publish は**ホストの操作**になった（順序・staging・取り下げを持つのはホスト）。
  能力を宣言したホストで両方が並ぶと、**staging を飛ばして `public` を先に書く 2 本目の
  書き込み経路**になり、fail-closed の順序が意味を失う。`publish.ts` と対応するテストも
  削除した。`projectApp` は残る（mulmoserver の emulator ルールテストが fixture 生成に使う）。
  **メジャーにしない判断**: この API を参照している公開パッケージは無く（プラグインは
  どれも UI 側）、唯一の呼び出し元だった MulmoClaude はもう共有コレクションを扱わない。
  一方メジャーにすると `@mulmoclaude/*` プラグイン 7 本の peer 範囲が外れ、それぞれの
  バージョンを上げて出し直すことになる（`auditLauncherSync` が検出する）。守る相手が
  いないところで 7 本を動かす方が事故が大きい。
- **`appSlugs/{slug}` の置き場所と形を core が持つ**（`APP_SLUGS_COLLECTION` /
  `appSlugDoc` / `AppSlugDoc`）。URL の予約は deploy が `{ aid, published: false }` で作り、
  publish が反転させる。人間可読な slug なので、読めるままだと URL を当てるだけで aid が
  取れてしまう（aid は `/staging/{aid}` の入口）。
- **ホストが必要とする export を 1 本のテストで固定した**（`test_sharedHostSurface.ts`）。
  この分割は「ホストが二度とこのパッケージに戻ってこなくて済む」ことに価値があるので、
  シンボルを落とす変更は**別リポジトリのリリース**になる。ここで落ちるようにしてある。
- **`deploy` と `publish` を別々に実行するための投影を追加**（`projectDeploy` /
  `projectPublish` / `promoteSchema` / `appStagingPath`、
  `@mulmoclaude/core/collection/server`）。既存の `projectApp` と `publishApp` は不変で、
  これは**追加のみ**。
  - **どちらも完全なアプリ文書を返す。ホストは `set` で置換する（merge しない）。**
    merge は**削除できない**ので、`members.<email>` を消しても権限が残る — しかも
    ルールが `memberEmails` と `members` の一致を要求するため、merge した削除は
    そもそも拒否される。`public` を `app.json` から外して非公開に戻すこともできない。
    相手の操作が持つフィールドは `existing` から**そのまま持ち越す**ので、置換しても
    公開を落としたり招待を巻き戻したりしない
  - `projectDeploy` が返す文書には **`public` が入らない**。ルールが匿名アクセスを
    判定するのは `apps/{aid}.public` であって世界に読める `config/public` ではないので、
    deploy で書くと「テストのために deploy した」がそのまま公開になる
  - **`collections` と `participantRead` も staging に載る。** これらはルールが
    **公開の書き込みを判定するときに読む**設定なので、deploy で着地させると、
    スキーマは staging に留めたまま公開の挙動だけが変わってしまう。代償として
    `/staging/{aid}` は「新しいスキーマ × 現在公開中のルール設定」で試すことになるが、
    間違える方向としてはこちらが安全
  - **`PublishStamp.dirty`** を追加し、`publishedDirty` を publish 所有のキーにした。
    旧 `publishApp` は投影の外でこれを立てていたので、分割でそのまま落ちていた —
    deploy が既存の印を消し、きれいな再 publish が古い印を引き継いで永久に残す、という
    両方向の誤りになる。汚れた作業ツリーから publish したときだけ立ち、きれいな
    publish が消す
  - **`projectPublish` は昇格する `staging/{cid}` を受け取る。** ルール設定
    （`collections` / `participantRead`）は**staged の文書から**組み立てる — いまの
    `app.json` から作り直すと、revision A を deploy → `app.json` を B に編集 → publish で、
    「A のスキーマ × B の認可挙動」という誰も試していない組み合わせが公開される。
    `public` だけは staged ではなく manifest から取る（publish の時点で下す判断であって、
    試す対象ではない）
  - **`public` は投影から分けて返す**（`PublishedFace.public`）。**最後に、単独の更新
    として書く**（`undefined` なら削除 = 非公開に戻す）。publish の 3 つの書き込みのうち
    権限を与えるのはこれだけなので、置換文書に混ぜると、昇格したスキーマと
    `config/public` が揃う前にアプリが開いてしまう。最後に書けば、途中で失敗しても
    非公開のまま止まる。再 publish は「`public` が無い瞬間」を通るが、それは短い拒否で
    あって短い露出ではない
  - **provenance を 2 つに分けた。** deploy は `deployed*`、publish は `published*` と
    `previousPublished`。同じキーを両方が書くと、草稿を deploy しただけで「いま公開されて
    いる版」と rollback 先の記録が動いてしまう
  - スキーマは `apps/{aid}/staging/{cid}`（`appStagingPath`）へ。名簿しか読めないので、
    公開中のアプリに deploy しても訪問者の見ているビューは差し替わらない。
    **フィールドではなく別ドキュメント**なのは、ルールがフィールド単位で隠せないから
  - `publish` は git から作り直すのではなく `staging/{cid}` を `collections/{cid}` へ
    **昇格**させる（`promoteSchema` が押し直す）。名簿の人が試したものがそのまま出る
  - `public` は**最後に書く**。3 つのうち権限を与えるのはこれだけなので、途中で失敗しても
    非公開のまま止まる（fail closed）
- **共有コレクションは、ホストが「自分は共有コレクションを扱う」と宣言したときだけ
  成立する**（`setSharedCollectionsSupport`、`@mulmoclaude/core/collection/server`）。
  宣言の無いホストでは、firestore ストレージのスキーマを**受け入れの時点で拒否**する
  （skip しない — skip すると「このコレクションは空」に見え、設定ミスが症状として
  現れない）。engine がホストの名前を知る形（MulmoClaude のワークスペースかどうかを
  判定する）にはしていない。表現したいルール — 共有コレクションはプロジェクト
  リポジトリに置く — は**ホストが自分について知っている性質**だからで、共有コードに
  特定ホストの名前を持ち込むと、片方のホストだけの変更が毎回このパッケージの変更に
  なる。`configureCollectionHost` のフィールドではなく独立した setter なのは、
  accessor と同じ理由（一度きりのバインドに混ぜると、engine を叩くテストが自分で
  能力を立てられない）。**既定は false**。共有コレクションを扱っていなかったホストは
  何もしなくてよいが、**`setFirestoreAccessor` を呼んで共有コレクションを使っていた
  ホストは、宣言しないと受け入れの時点で拒否される** — 破壊的変更であり、opt-in が要る。
- **MulmoClaude は Firestore のバインドを行わなくなった。** ここは単一の管理
  ワークスペースで、無関係なコレクションが並んでいる。`app.json` を 1 つ置くと
  全部が同じ名簿になり、「顧客リストの共有相手が血液検査の結果も見える」形になる。
  共有コレクションのホストは MulmoTerminal（root がプロジェクトリポジトリ）。
- **`FirestoreHandle` now carries `uid`** alongside `email`
  (`@mulmoclaude/core/collection/server`). The roster is keyed by email and
  every record operation resolves a role from it, but the app document's
  `owner` is a uid — the rules require `owner == request.auth.uid` when an app
  is created — so a session that can read and write records still could not
  create an app. Required rather than optional so the gap is a compile error
  instead of a permission denial that says nothing about identity. **Breaking
  for a host that calls `setFirestoreAccessor`**; MulmoClaude's binding is
  updated here, and MulmoTerminal binds no accessor.

## [1.13.1] - 2026-08-10

**A Google Calendar collection now actually receives the calendar, and the multi-root
groundwork lands without changing anything for a single-workspace host.**

### Highlights

#### A calendar collection could sit at a handful of records forever (#2850, #2853)

A `googleCalendar` collection would stall at 0, 1, or a couple of dozen records out of
years of history, reporting success with **no error**, and further Sync presses added
nothing. Only events touched after the collection existed kept arriving.

A Google sync token is keyed by `calendarId` and nothing else, so every consumer of that
calendar shares one cursor. Whoever walked first stored it, and the next collection
resumed from a window it had never received — its "first sync" was a delta. Two ways in,
both hit by the reporter: the standalone `google` tool's `calendarSync` stores a token
(and discards its events), and a second collection created on a calendar a sibling had
already synced. The on-create first sync (#2427) asked the same wrong question — it read
"the calendar has a token" as "this has already synced" — so for an affected collection
it never ran at all.

A collection now records its own backfill beside its records
(`<dataPath>/.calendar-sync.json`) and the sync walks the whole calendar while any
collection on it still lacks one. The `google` tool keeps a separate cursor. A walk cut
short by the page guard used to be byte-identical to a completed one; it now reports
itself and withholds the backfill marker instead of leaving a half-copied calendar
looking finished.

#### Remote host stopped mistaking its own downtime for a dead channel (#2845, #2846)

Presence and give-up are counted in beats that actually ran rather than by wall clock, so
a laptop that slept no longer reads as a phone that went away.

#### Multi-root groundwork (#2844, #2848, #2849, #2852)

Collections, the accounting engine and card scope can each operate against an explicit
project root, and a root may declare that it has no user scope. **None of it is reachable
from MulmoClaude**, which is a single workspace and passes no root anywhere — behaviour is
unchanged here. It is what lets a multi-root host (MulmoTerminal) stop resolving one
project's records against another's.

Ships `@mulmoclaude/core@3.4.0`, `@mulmoclaude/common@1.2.0`, `@mulmoclaude/markdown-utils@1.3.5`, `@mulmoclaude/accounting-plugin@2.2.0`, `@mulmoclaude/chart-plugin@2.1.0`, `@mulmoclaude/collection-plugin@3.1.0`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@2.2.0`, `@mulmoclaude/html-plugin@3.0.0`, `@mulmoclaude/markdown-plugin@3.0.0`, `@mulmoclaude/mulmoscript-plugin@2.1.0`, `@mulmoclaude/spotify-plugin@2.0.0`, `@mulmoclaude/x-plugin@1.0.3`.

### Package releases

#### A project root can declare that it has no user scope

`@mulmoclaude/core@3.3.0`. `~` and a project are separate worlds: standing in a project
directory, a collection under `~/.claude/skills` must not be reachable at all — not listed, and
not resolvable by slug. A host with one workspace could not say that before, because the user
skills dir was a single string applied to every root. MulmoClaude is one workspace and is
unaffected: it returns the same path for its one root, user scope still merges in, and a project
slug still shadows a user one.

- `CollectionHost.paths.userSkillsDir` accepts `(workspaceRoot) => string | null` — the shape
  `skillsStagingDir` already has. The bare `string` form still works, read as "this path, for
  every root", which is what keeps this a minor: a caret range floats across minors, so a host
  pinned at `^3.2.0` installs this version without touching its code, and a required callable
  would turn that into a TypeError on its first discovery — a crash, not an opt-out. Prefer the
  function form; the string is deprecated.
- `null` skips the user pass in `discoverCollections` AND the user fallback in `loadCollection`.
  The second half is the one that matters: `loadCollection` is what `getSchema`, `getItems`,
  `putItems`, the detail route, the view-token mint and the watcher all go through, so a listing
  filter alone would leave a slug typed by the agent — or arriving in a URL — resolving into
  another world and writing to its data dir. A user-only slug is now a MISS for such a root, and
  `putSchema` / `putItems` answer "unknown collection" instead of writing into `~/.claude/skills`.
- `DiscoveryOptions.userSkillsDir` accepts `null` for "this call has no user scope"; `undefined`
  still means "ask the host binding". The two are distinguished explicitly rather than with `??`,
  which could not express the difference.

#### The two pieces a multi-root host was still missing

`@mulmoclaude/core@3.2.0`, `@mulmoclaude/collection-plugin@3.1.0`. Both are additive, and
MulmoClaude — one workspace — behaves exactly as before: it stamps no card scope and its worker
runner ignores the new field.

- `AgentWorkerRunner` receives the `workspaceRoot` the refresh was called with. The agent-ingest
  seed prompt addresses records ROOT-RELATIVELY (`promptPathsFor`), so a host that was handed only
  the message resolved `data/collections/<slug>/items` against whatever root the worker ran in —
  a scheduled refresh for one project writing into another project's same-named collection, with
  no error on either side. Declarative RSS/JSON feeds were never affected (they write through the
  engine under an explicit root), but a host cannot register only those: the refresh walks a
  root's collections internally.
- A presented card now READS the `scope` core 3.1.0 taught it to carry. The chat payload parser
  kept the slug and dropped the scope, so a card fetched through whatever project was ambient when
  it rendered rather than the one it was made in. `CollectionUi.withScope(scope)` is the new
  optional host capability; the card provides the resolved binding to its own subtree and every
  component reads it through `useCollectionUi()` instead of the global `collectionUi()`, link
  activation included, so a plain click lands in the same project as the `href` beside it. The
  mounted view is keyed by `collectionCardKey`, so a card switched to the same slug in another
  project remounts rather than showing one project's records while writing to another's. A host
  that omits `withScope` — and a card with no scope — resolve to the global binding, unchanged.

#### Accounting can follow a project root, the way collections already do

`@mulmoclaude/accounting-plugin@2.2.0`. The engine was root-parameterised down in the io and
service layers but bound to one workspace at the top: every dispatch action resolved the
ambient root, and everything keyed by `bookId` alone would collide the moment two project
directories each held a book of that name. MulmoClaude wires none of the new options and its
requests, channel names and card envelopes are byte-identical to before.

- `AccountingServerDeps.workspaceRoot` widens to `string | null`. `null` is explicit-root
  mode: `defaultWorkspaceRoot()` throws rather than guessing, because with N roots a
  forgotten option is not a crash but a silent write to the wrong project.
- `createAccountingRouter({ resolveWorkspaceRoot })` resolves a root per request, threaded
  through all 15 dispatch actions. The resolver is host-owned; the package never reads a root
  or project id off a request body, and `manageAccounting`'s tool schema has no project
  parameter (now pinned by a test), so the model cannot pick a project.
- `bookChannel(bookId, scope?)` / `booksChannel(scope?)`, fed by the new
  `channelScopeForRoot` dep, namespace the pub/sub names by the host's OPAQUE project id —
  an id, never a path, because these names reach the browser.
- The snapshot rebuild queue is keyed by `(root, bookId)`. Previously one project's write
  cancelled another's in-flight rebuild and `awaitRebuildIdle` returned early.
- An `openBook` result carries that scope — explicitly `null` for a scoped host's default
  root, since an absent field means "resolve the host's active project" — and the mounted
  View binds itself to it:
  every request and both channel subscriptions in the card's subtree go to the project the
  card was opened for, not to whatever the host has selected later, and they re-bind if the
  surface is retargeted at another card. The Vue surface also takes a `projectScope` seam for
  surfaces the host scopes itself.
- The `listAccountingBooks` remote-host handler resolves a scope from its params, defaulting
  to the host root, so a phone-side project picker is an added parameter and not a protocol
  change.

#### Multi-root, finished: identity, the authoring docs, and per-root operation

`@mulmoclaude/core@3.1.0`. A collection's identity is `(root, slug)`, but everything that
referred to one across a boundary still carried the slug alone — including the authoring
reference both hosts serve to the agent, which told it to write where only a managed
workspace can. MulmoClaude's behaviour is unchanged throughout: every item is additive with
a default that preserves today's path.

- `manageCollection` `schemaDocs` now serves a root-appropriate authoring guide
  (`stagedSkillAuthoring`, default `true`). Without the flag the text is byte-identical to
  before; with `false` it tells the agent to author under `.claude/skills/<slug>/`, which is
  the only location a bridge-less project root ever discovers.
- `CollectionHost.paths.skillsStagingDir` may return `null` for a root with no staging tree.
  A host that supplies a `(root) => string` still type-checks (the widening is on the return
  the ENGINE reads, not on what the host must provide), which is why this is a minor.
- Completion-bell ids and navigate targets carry the root when one was passed, and only
  then, so a single-workspace host's `active.json` entries keep matching while two projects'
  same-slug records stop deduping into one bell.
- The watcher runs one generation per root, concurrently; `stopCollectionWatchers({ workspaceRoot })`
  stops just one. `WATCHER_ROOT_CONFLICT` is no longer thrown (still exported).
- A presented card carries an optional host-opaque `scope`, part of its reconciliation identity.
  It is stamped by the host via `withCardScope`; the executor drops any `scope` in the tool args,
  since those are model-controlled and the scope decides which project the card reads.
- `feedRefreshTaskDef({ workspaceRoot })` is root-parameterised, with a per-root task id.

**For a multi-root host, three of these change behaviour and want a deliberate upgrade**, even
though a caret floats here:

- A bell id built with an explicit root has a new shape. Entries written before this release
  carry no root, so a rooted sweep would skip them forever while the reconcile published a
  second, rooted bell beside each one. The sweep therefore CLEARS a rootless entry when it is
  running for a root, and the reconcile republishes it rooted if the record is still pending —
  that is the migration, and it runs once on the first boot after upgrading.
- `feedRefreshTaskDef({ workspaceRoot })` returns a new task id, so the old scheduler-state row
  is orphaned and should be dropped.
- `WATCHER_ROOT_CONFLICT` is no longer thrown: a second root now mounts a second generation
  instead of being refused.

None of the three is reachable from a single-workspace host, which passes no root anywhere.

Roots are canonicalised (`path.resolve`) wherever one becomes an identity — a generation key, a
change payload, a bell id — so `/work/proj` and `/work/proj/` are one project rather than two.
Symlinks are deliberately not resolved; see `canonicalRoot`.

Ships `@mulmoclaude/core@3.4.0`, `@mulmoclaude/common@1.2.0`, `@mulmoclaude/markdown-utils@1.3.5`, `@mulmoclaude/accounting-plugin@2.2.0`, `@mulmoclaude/chart-plugin@2.1.0`, `@mulmoclaude/collection-plugin@3.1.0`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@2.2.0`, `@mulmoclaude/html-plugin@3.0.0`, `@mulmoclaude/markdown-plugin@3.0.0`, `@mulmoclaude/mulmoscript-plugin@2.1.0`, `@mulmoclaude/spotify-plugin@2.0.0`, `@mulmoclaude/x-plugin@1.0.3`.

#### `@mulmoclaude/core` 3.3.0 → 3.4.0 — a calendar collection now receives the calendar (#2850)

A `googleCalendar` collection could sit at a handful of records forever — 0, 1, a couple of
dozen out of years of history — reporting success with **no error**, with further Sync presses
adding nothing. Only events touched after the collection existed kept arriving.

A Google sync token is keyed by `calendarId` and nothing else, so it is shared by every consumer
of that calendar. Whoever walked first stored a cursor, and the next collection resumed from a
window it had never received: its "first sync" was a delta. Two ways in, both in the reporter's
timeline — the standalone `google` tool's `calendarSync` stores a token (and throws its events
away), and a second collection created on a calendar a sibling had already synced. The on-create
first sync (#2427) made it worse by asking the same wrong question: it treated "the calendar has
a token" as "this has already synced", so for an affected collection it never ran at all.

- A collection records its own backfill beside its records, `<dataPath>/.calendar-sync.json`, and
  the sync walks the whole calendar while ANY collection on it still lacks one. Kept next to the
  records rather than in the shared calendar state so the two reset together — deleting a
  collection's data, however it is deleted, correctly asks for a new walk.
- The `google` tool keeps its own cursor (`tool:<calendarId>`), so the two consumers stop eating
  each other's windows. Its next `calendarSync` walks once more, then resumes as before.
- A walk cut short by the page guard used to be byte-identical to a completed one, so a partial
  calendar read as success and repeated silently forever. `CalendarSyncResult.pagesExhausted`
  now says so; the sync reports it, holds the token and the baseline back, and names the usual
  cause (a recurring event with no end date, expanded decades into the future).

#### `@mulmoclaude/core` 3.0.0 → 3.0.1 — remote host stops mistaking its own downtime for a dead channel (#2845, #2846)

The remote host judged "can my phone still reach this Mac?" by wall clock, so any stretch where the
process was not running — sleep, a clock jump, a stalled event loop — was counted as time the channel
had been failing. A user saw `no presence write acknowledged for 459s`, which a genuine outage cannot
produce: with a 60s heartbeat and a 3-beat threshold, a real disconnect always reports at 180s. 459s
means the 60s timer did not fire for roughly five minutes.

It failed twice over: the false "disconnected" report, and then the outer ring — whose give-up budget
was also wall-clock — spending its whole 5-minute allowance on the gap and giving up **without
attempting a single reconnect**, leaving the user to reconnect by hand.

- Presence now counts **beats that actually ran** (`staleAfterBeats`) instead of elapsed milliseconds,
  so a beat that never fired cannot age the channel. A real outage still reports on the third beat.
- The resilient runner treats a task firing more than `RESUME_GAP_MS` (1 min) late as evidence the
  process was not running: it resets the outage window and backoff, and that task becomes the first
  attempt after the gap. Give-up remains measured in time, as specified.
- Elapsed-time measurement moved to a monotonic clock, with the wall clock kept separately for
  `changedAt` timestamps.
- The error string now reads `no presence write acknowledged across 3 beats (180s)` — surfaced in
  MulmoTerminal as `Last error:` — so a future report distinguishes "the clock jumped" from "the host
  is genuinely down" on one line.

`staleAfterMs` → `staleAfterBeats` is internal to core; the published `presenceStaleAfterMs()` and
`createPresenceProbe` signatures are unchanged, so downstream hosts need no change. Every consumer's
declared range was swept to `^3.0.1`; a caret floats across a patch, so no plugin or launcher
republish is required to deliver it.

Ships `@mulmoclaude/accounting-plugin@2.1.0`, `@mulmoclaude/chart-plugin@2.1.0`, `@mulmoclaude/collection-plugin@3.0.0`, `@mulmoclaude/common@1.2.0`, `@mulmoclaude/core@3.0.1`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@2.1.0`, `@mulmoclaude/html-plugin@3.0.0`, `@mulmoclaude/markdown-plugin@3.0.0`, `@mulmoclaude/markdown-utils@1.3.5`, `@mulmoclaude/mulmoscript-plugin@2.1.0`, `@mulmoclaude/spotify-plugin@2.0.0`, `@mulmoclaude/x-plugin@1.0.3`.

## [1.13.0] - 2026-08-09

**A package-line release: it carries the 3.x core and plugins to npm. No app behaviour changes.**

Nothing under `server/` or `src/` changed since 1.12.0 — this launcher exists to deliver the `@mulmoclaude/core@3.0.0` line and the seven plugins republished against it. `mulmoclaude@1.12.0` is internally consistent on the 2.x line and is not broken; it simply cannot reach 3.x, because a caret does not float across a major.

### Highlights

#### The collection engine is safely multi-root (#2838)

`@mulmoclaude/core` 3.0.0 makes the server-side collection engine safe to drive with a per-request workspace root, so a downstream host — MulmoTerminal — can serve a collection out of any project directory rather than only the one shared workspace.

**MulmoClaude's behaviour is unchanged.** It is a single-workspace host, it keeps passing no root, and every item is additive with a default that preserves today's path. The back-compat pin is explicit rather than assumed: the watcher suite compares published payloads with `deepStrictEqual`, so an added `root: undefined` key would have failed it, and `test_changePayloadBackCompat.ts` states that contract in its own test.

What the change buys upstream: the live-update ping now carries the root it was given, so a write to project A's `tasks` can no longer refresh project B's open view of a collection with the same slug; a host can bind `workspaceRoot: null` and have `getWorkspaceRoot()` throw rather than guess, turning a forgotten root from a silent read against the wrong project into an error; and `stopCollectionWatchers()` became a production API, since `stop()` → `start(otherRoot)` is the project-switch path. Watcher startup is serialized and roots are normalized, so two overlapping starts cannot both claim a generation.

Breaking for library consumers, not for this app: `isContainedInWorkspace(absPath)` is gone (zero callers; it checked containment against the ambient root — the exact silent-wrong-project failure the rest of the release exists to prevent) in favour of the pure `isContainedInRoot(absPath, rootPath)`, and `CollectionHost.workspaceRoot` widened to `string | null`.

### Package releases

The seven plugins that depend on `@mulmoclaude/core` were republished so their corrected `^3.0.0` range actually reaches npm. The ranges were swept when core went to 3.0.0 (#2838), but a caret does not float across a major, so the published plugins still required `^2.x` and the correction reached nobody.

Left as-is, a fresh install of this launcher would resolve a **second, nested `@mulmoclaude/core@2.x`** beside the top-level 3.0.0. The concrete hazard is `@mulmoclaude/core/plugin-vue`, imported by `html-plugin`, `markdown-plugin` and `accounting-plugin`: two copies of a Vue-side runtime in one bundle is how a plugin registers into one copy while the host reads the other. Publishing the plugins ahead of this launcher is what keeps the tree resolving to a single core.

Major where core is a **peerDependency** (moving a peer range across a major is breaking for that plugin's consumers), minor where it is a plain dependency (internal, invisible to consumers):

| package                           | version           | why                                |
| --------------------------------- | ----------------- | ---------------------------------- |
| `@mulmoclaude/collection-plugin`  | 2.0.0 → **3.0.0** | core is a peerDependency           |
| `@mulmoclaude/html-plugin`        | 2.1.0 → **3.0.0** | declares core as both dep and peer |
| `@mulmoclaude/markdown-plugin`    | 2.3.0 → **3.0.0** | declares core as both dep and peer |
| `@mulmoclaude/accounting-plugin`  | 2.0.0 → **2.1.0** | core is a plain dependency         |
| `@mulmoclaude/chart-plugin`       | 2.0.0 → **2.1.0** | core is a plain dependency         |
| `@mulmoclaude/google-plugin`      | 2.0.0 → **2.1.0** | core is a plain dependency         |
| `@mulmoclaude/mulmoscript-plugin` | 2.0.0 → **2.1.0** | core is a plain dependency         |

No plugin source changed — that was a version + range release; each plugin's code already declared what it needs. This launcher is what carries the result to npm users.

### Also in this release

- The launcher audit walks the repo root rather than only its own directory, so a dependency imported from `server/` can no longer pass the check by being absent from the launcher's own tree (#2827, #2830).
- A CI check compares the CHANGELOG's `Ships` roster against the launcher's declared dependencies, so a release note claiming a package version the launcher does not actually pull in fails rather than shipping (#2829, #2831).
- The Codex review workflow moved to the latest CLI and model (#2832, #2833).
- `nanoid` 3.3.16 → 3.3.18 (#2840).

Ships `@mulmoclaude/core@3.0.0`, `@mulmoclaude/common@1.2.0`, `@mulmoclaude/markdown-utils@1.3.5`, `@mulmoclaude/accounting-plugin@2.1.0`, `@mulmoclaude/chart-plugin@2.1.0`, `@mulmoclaude/collection-plugin@3.0.0`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@2.1.0`, `@mulmoclaude/html-plugin@3.0.0`, `@mulmoclaude/markdown-plugin@3.0.0`, `@mulmoclaude/mulmoscript-plugin@2.1.0`, `@mulmoclaude/spotify-plugin@2.0.0`, `@mulmoclaude/x-plugin@1.0.3`.

## [1.12.0] - 2026-08-07

**Bridges stop pasting the whole SKILL.md into their replies — the bot answers your question instead of reciting its instructions.**

### Highlights

#### SKILL.md bodies no longer reach bridge replies (#2821, #2824)

Asking a Skill-invoking role anything over Discord — or Telegram, Slack, or any of the other 22 bridges — got you the entire SKILL.md back, several thousand characters of it, before the actual answer. The answer then arrived twice. The web canvas showed the same session correctly, so only the bridges were visibly broken.

The cause was one discarded fact. Claude CLI delivers the SKILL.md body as a `user`-role message — context it injected into the conversation, not something the assistant said — but the stream parser mapped every text block to the same event regardless of which role produced it. The server therefore could not tell injected context from the assistant's own prose, published it immediately, and only re-classified it as a skill entry at the next flush. The canvas could undo that by replacing the card it had just drawn; a bridge, which accumulates text events as they arrive, could not.

The role is now preserved. Injected text becomes an internal event that is never published, and turns into the skill entry on arrival instead of after the fact. Bridges need no change and no reinstall — the fix reaches them through this launcher. The duplicated answer is gone too, since the reply no longer shares a flush with the body.

Measured against real captured CLI streams rather than assumption, and those streams ship as test fixtures: if a future CLI version moves the body back onto an assistant block, the suite fails rather than the bridges.

#### Bookmark rail in the presentDocument source editor (#2819)

The markdown source editor gained a bookmark rail for navigating long documents.

### Also in this release

- `repo.json` and a square mascot icon for the repository (#2818).
- `@mulmoclaude/core` dependency ranges swept to `^2.1.0` across six plugins, which the core 2.1.0 publish had missed (#2825).
- Retroactive release tags for `@mulmoclaude/core@2.1.0` and `@mulmoclaude/markdown-plugin@2.3.0`, both published without one. Their npm tarballs were byte-compared against this tree before tagging, so neither needed republishing.

Ships `@mulmoclaude/core@2.1.0`, `@mulmoclaude/common@1.2.0`, `@mulmoclaude/markdown-utils@1.3.5`, `@mulmoclaude/accounting-plugin@2.0.0`, `@mulmoclaude/chart-plugin@2.0.0`, `@mulmoclaude/collection-plugin@2.0.0`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@2.0.0`, `@mulmoclaude/html-plugin@2.1.0`, `@mulmoclaude/markdown-plugin@2.3.0`, `@mulmoclaude/mulmoscript-plugin@2.0.0`, `@mulmoclaude/spotify-plugin@2.0.0`, `@mulmoclaude/x-plugin@1.0.3`.

## [1.11.0] - 2026-08-05

**The composer stops losing your work — drafts now survive a reload and stay with the session you wrote them in.**

### Highlights

#### Per-session chat drafts that survive a reload (#2811, #2814)

Text in the chat input was a single global value held nowhere but memory. Reloading the page threw it away, and switching sessions carried the previous session's text — and its attachment chips — into the next one.

Drafts are now keyed by session and mirrored into `sessionStorage`: a reload restores what you were typing, closing the tab discards it, and two tabs never overwrite each other. Attachments are keyed the same way but stay in memory, since they are data URLs that would blow the storage quota.

The harder half was deciding when a draft must die, so old text never reappears where it doesn't belong. It is dropped on send, on clearing the input, when the session is deleted (including from another tab, via the sessions broadcast), and when an empty never-sent-to session is evicted. Two failure modes found during review are covered too: a send that fails after its attachment upload now hands the message back to the session it was composed in — merged with anything typed there meanwhile, rather than overwriting it — and a send whose upload outlives a session switch still lands in the origin session, under that session's role, instead of the one now on screen.

Text typed before the app has resolved which session to open (arriving on `/chat` without an id in the URL) is held aside and handed to the first session that materialises, appended after any draft that session restored.

#### Split source editor beside the document on wide panes (#2812)

The markdown source editor takes the free horizontal space on wide viewports instead of stacking below, so the source and the rendered document are visible at once.

#### Reload button on document and HTML views (#2816)

An icon-only reload control on the present views, for re-reading a file that changed underneath the canvas.

#### Session history stops re-rendering every row (#2809, #2813)

Selecting a session re-rendered the entire history list, delaying all feedback by 100-300 ms. Only the rows whose selection actually changed re-render now, and the clicked row highlights immediately rather than after the transcript round trip.

### Also in this release

- `sonarjs/void-use` promoted from warning to error (#2800, #2801).
- The three open jscpd duplicate-code clones collapsed to single sources (#2807, #2808).
- CI: e2e worker cap (#2794, #2795), install-deps hang (#2805, #2806), concurrency groups (#2791, #2792), test tempdir leak (#2789, #2797).

Ships `@mulmoclaude/core@2.0.2`, `@mulmoclaude/common@1.2.0`, `@mulmoclaude/markdown-utils@1.3.5`, `@mulmoclaude/accounting-plugin@2.0.0`, `@mulmoclaude/chart-plugin@2.0.0`, `@mulmoclaude/collection-plugin@2.0.0`, `@mulmoclaude/form-plugin@2.0.0`, `@mulmoclaude/google-plugin@2.0.0`, `@mulmoclaude/html-plugin@2.1.0`, `@mulmoclaude/markdown-plugin@2.2.0`, `@mulmoclaude/mulmoscript-plugin@2.0.0`, `@mulmoclaude/spotify-plugin@2.0.0`, `@mulmoclaude/x-plugin@1.0.3`.

### Packages published alongside

- `@mulmoclaude/common@1.2.0` — adds `splitJwtSegments`, the shared JWT-segment parser the relay and Google Chat bridges had each open-coded.
- `@mulmobridge/webhook-runtime@1.1.0` — adds `registerMetaWebhook`, shared by the Messenger and WhatsApp bridges.
- `@mulmoclaude/core@2.0.2` — jscpd dedup in `skillDescription` (no behaviour change).
- `@mulmobridge/relay@1.0.5`, `@mulmobridge/google-chat@1.0.4` — adopt `splitJwtSegments`. The relay's `tsconfig` also gained an explicit `rootDir`, which TypeScript 6 requires alongside `outDir` (TS5011) and without which its build — and therefore `prepack` — failed.
- `@mulmobridge/messenger@1.0.3`, `@mulmobridge/whatsapp@1.0.4` — adopt `registerMetaWebhook`.

## [1.10.0] - 2026-08-03

**The first launcher release since 1.9.0 — it carries 38 merged PRs of app code that no package publish could deliver.**

`server/` and `src/` live at the repo root and ship only inside the `mulmoclaude` tarball, so everything below has been sitting on `main` unreachable by npm users while the shared packages went out on their own. That includes the fix #2709's reporter was told would arrive "in the next version".

### Highlights

#### Markdown source editor: terminal-matched, with live preview and auto save (#2723, #2751)

The `presentDocument` source panel drew in Courier New on white beside a terminal using the xterm stack on a dark background — two monospace faces at different weights for the same kind of text. It now uses the same stack (Latin first, CJK tail with Japanese ahead of the other locales so kanji don't get mainland glyph shapes) on a dark panel.

**Live preview** is an opt-in toggle: with it on, the viewer above renders the unsaved buffer and follows the textarea's scroll fraction. Off by default, because the panel doubles as a way to READ the saved source and swapping the viewer under someone who opened it to look would surprise them. **Auto save** appears beside it — a 1500 ms debounce, offered only when live preview is on and the document is file-backed. Writes are chained rather than fired in parallel, since two overlapping PUTs of one path can land out of order and leave disk holding the older buffer; closing the editor or unticking either box drops the pending write, so Cancel still discards instead of racing a save.

#### Every plugin route now gets its own latest result as context (#2754, #2758)

In this app `execute()` never runs in the browser — plugin calls arrive over HTTP — and that server path passed a context with no `currentResult`. A plugin whose actions edit what it previously produced therefore could not find the thing it was editing. For mindmap that meant `add_node` / `delete_node` / `connect` / `update` / `rebalance` had nothing to work on: after the 500 crash below was fixed the symptom simply changed from an error to "there is no map".

The session store now keeps the latest rendered result **per tool name**, updated on the single path that already persists tool results, and six routes (mindmap, quiz, presentForm, presentCollection, present3d, mapControl) read it back. Bounded by tool count, evicted with the session, and never crossing sessions. Two limits worth knowing: a result carrying no `data` is not rendered and so is not recorded, and the cache is memory — a restart leaves the JSONL intact but starts the "latest" empty.

Stored in a `Map`, not a plain object: the key is a tool name off the wire, and `obj["__proto__"] = x` replaces the prototype rather than storing, while `obj["constructor"]` hands back the `Object` function — a value that is not a `ToolResult` at all reaching a plugin as its `currentResult`.

### Fixed

#### Editing a mindmap returned 500 for every action except create (#2709)

`server/api/routes/plugins.ts` passed `null as never` as the plugin context in six places. That is not merely a type lie — the plugin dereferences it, so `POST /api/mindmap` answered 500 for every action but `create`. An empty object is the honest value here (every `ToolContext` field is optional, and a server-side bridge genuinely holds no client state), and the runtime-plugin dispatch route was already passing exactly that; this file was the one that had drifted from the convention.

#### An MCP client could be told about a tool it was then unable to call (#2731)

Two independent bugs, either of which produces the reported shape — the system prompt advertises `mcp__mulmoclaude__google`, calling it fails. The issue's own hypothesis (runtime plugins failing to load in the MCP child) was **measured and disproved**: driving the broker over stdio the way the CLI does publishes `google` from both the bundled and the tsx build.

1. **Broker stdout carried log lines.** The shared logger routes `info`/`debug` to stdout, but in the broker stdout _is_ the JSON-RPC channel, so plugin-loader "loaded" lines flowed between protocol frames — and once a response is large enough to split across writes, into the middle of one. The parent now sets `LOG_CONSOLE_STREAM=stderr` when it builds the child's spawn spec, since the child cannot know its own stdout is a protocol.
2. **`tools/list` answered before runtime plugins were loaded.** A client that snapshots the tool list at session start kept the static-only list for the whole session, while the prompt was assembled on the parent where the registry was complete. The first `tools/list` now waits for the load, capped at 2 s so `handlePermission` cannot starve (#2201); the `list_changed` notification remains as a backstop.

#### A Map-tab API key could be typed, accepted, and silently not saved (#2764)

`SettingsMapTab` mounts the moment the tab is clicked and issues its `GET /api/config` from there, but the input was editable before that response arrived — and `load()` assigns the stored value unconditionally on completion. Type, then have the GET land, then press Enter, and the draft was overwritten with the empty string; `save()` then hit its `trimmed === storedKey` early return and stored nothing **without reporting an error**. This was also the root cause of the `e2e (2)` failures on main, which had been read as flake.

#### Calendar sync no longer runs twice when two hosts are wired to one workspace (#2678)

`googleCalendarSyncTaskDef()` is a factory several hosts register — MulmoClaude and a standalone MulmoTerminal/MulmoBooks — but calendar sync had nothing stopping them from running at the same moment, while feeds have had a `lastFetchedAt` soft-dedup all along. The Google link is machine-wide (`~/.config/mulmo` carries no app name), the calendar lock is in-process, and interval schedules fire on wall-clock boundaries, so both hosts tick in the same minute. Since `autoPush` (1.9.0) such a run also writes to Google and rewrites the push baseline, where two overlapping runs can lose one another's update.

A calendar now records when a sync of it **started**, in the workspace next to its sync token, and a scheduled run takes a calendar only if nobody claimed it within the interval. Stamped at the start rather than on completion, because a marker written at the end would leave the whole run — minutes, for a first full walk — open for the second host to start alongside it; the check and the stamp are one operation, so a decision cannot go stale before it is acted on. Dropped again only when the run could not happen at all, so a host that could not reach Google does not hold the calendar for an hour. Manual Refresh and the first sync of a newly authored collection still run unconditionally.

Not covered: a manual push on one host landing inside a scheduled run on another. That needs a cross-process lock and is tracked in #2679.

#### Pushing to a calendar the user has not added to their list always failed on scopes (#2735)

Running #2602's live verification suite for the first time answered a question no amount of reading the code could: `getCalendar` — `GET /calendars/{id}`, the fallback that gives an unlisted calendar's timezone to the push — **cannot be called by this app at all**. Google accepts that method under `calendar`, `calendar.readonly`, `calendar.app.created` and the two `calendar.calendars*` scopes, and `GOOGLE_SCOPES` requests none of them; it asks for `calendar.events`, `calendar.calendarlist.readonly`, `tasks` and `drive.file`. So every account this app has ever linked, broker or own-client, got `HTTP 403 — Request had insufficient authentication scopes` there, and re-consenting could not fix it. The function was written from the Calendar v3 contract and shipped with fakes, so no test ever put a real token behind it.

What this broke is exactly the case the fallback exists for: `calendarList` holds only the calendars a user has ADDED, so a calendar shared with them can be writable yet absent from it — and #2600 iter-4 deliberately stopped denying that case, on the assumption the calendar would still report its own timezone. It reported a 403 instead, and the push failed before writing a single event. A calendar the user has added was never affected, because the list answers for it in a call the push already makes.

The zone now comes from `events.list`, which carries the same `timeZone` in its envelope and is reachable with `calendar.events` — the scope the push already holds because it WRITES with it. No new consent, no wider grant. The same response also carries `accessRole`, which the calendar resource does not have, so an unlisted calendar is no longer waved through as "role unknown": one the user can only read is now refused up front with the real permissions reason instead of an opaque per-event 403. `getCalendar` is removed rather than left deprecated — a function that answers 403 for every caller is a trap for the next reader.

Also fixed here: L-GCAL-07's expected result had drifted from `CalendarCollectionPushResult` (missing `unpushedIds`, added in #2620) and failed on a field, not on behaviour. The literal is annotated now, so the next added field fails `yarn typecheck:e2e-live` instead of waiting for someone with a live Google account.

**Still unverified against live Google**: the fix itself. This repo has no linked account, so items 1, 3 and 4 of #2602 — the duplicate-id 409, the stale-etag 412 and the all-day round trip — remain unobserved until the suite is re-run.

#### `MATCH` and `XLOOKUP` shifted their rows when a range held text (#2776)

Both read their range through a **numbers-only** reader, which dropped text cells silently and moved every row after one up by a position — so the lookup answered with a neighbour's value rather than failing. This is the same failure #2358 already fixed for `SUMIF` / `AVERAGEIF`; these two were left behind, and `calculator.ts`'s own comment explains why. Found during the `noUncheckedIndexedAccess` sweep and split out, since it is a behaviour bug rather than a typing one.

#### A long derived formula crashed the caller instead of reporting (#2711)

Only the _evaluation_ step of `evaluateDerived` sat outside its try/catch, so a long operator chain raised `RangeError: Maximum call stack size exceeded` straight through to the caller. `evaluate()` no longer recurses at all — it walks an explicit stack in post-order, which is the root fix rather than a bigger catch.

#### A plugin's `fetch` sent the string `"104,105,33"` instead of its bytes

A `Uint8Array` backed by a `SharedArrayBuffer` is not a `BodyInit`, and TypeScript said so — but an `as` cast silenced it, so undici stringified the array and sent that, with no error anywhere. Removing the cast made the real bytes go out. Two more latent holes fell out of the same sweep: the definition-only load path (the MCP child) faked its runtime with `as unknown as PluginRuntime`, so `files.artifacts`, `notifier.update` and `notifier.get` — added to the real runtime later — read as `undefined` to any plugin using them.

#### Google Chat webhook verification asserted what it should have checked

The relay's JWKS guard inspected only `kid` and `n` yet cast the result to a type declaring `kty`, `e` and `alg`; the OAuth response was asserted to be `{ access_token: string }`, so an error body produced `Bearer undefined` sent as a real credential. Both are parsed and verified now — this is the signature boundary for inbound Google Chat webhooks, so a claimed type and a checked one are not interchangeable here. Reached users in **`@mulmobridge/relay@1.0.3`**, not in the 1.0.4 published beside this launcher.

### Internal

The bulk of this cycle was two codebase-wide ratchets, kept out of the highlights because they change no behaviour on their own — but each found real bugs by removing the thing that was hiding them, and several of the fixes above are those findings. `as` type assertions are now banned at **error** across the repo including Vue templates (#2692), and `noUncheckedIndexedAccess` plus `exactOptionalPropertyTypes` are enabled in every TypeScript project (#2736). Thirteen further lint rules moved from warn to error, and `scripts/`, `batch/` and `config/` — 21 CI-critical files that had no gate at all — are linted.

### Packages published during this cycle

- **`@mulmoclaude/core@2.0.1`** (PR #2788) — released 2026-08-03. A release with **no code change**: `dist` is byte-identical to 2.0.0. It exists to deliver 32 lines of `assets/helps/error-recovery.md` that 2.0.0 was published without. core ships that directory (`files: ["dist", "assets"]`) and the agent reads `error-recovery.md` **before** asking the user a clarifying question on a tool failure, so a section that never reaches npm is a section the agent never has — the new one covers _"A tool your own instructions describe returns 'No such tool available'"_, with Symptoms / Cause / Fix. **How it went missing is the part worth keeping**: #2782 added the section together with a `1.14.1 → 1.14.2` patch bump; main then re-versioned the workspace to `2.0.0` for the protocol migration (#2783); the two collided in `package.json` and the conflict was resolved by taking main's `2.0.0` wholesale, which kept the asset and dropped the bump. `@mulmoclaude/core@2.0.0` had been published 28 minutes earlier, so from that merge onward the tag and the source disagreed while `version` still read `2.0.0` — indistinguishable from "already published" to any later reader, which is exactly the state the tagging rule exists to make visible. `yarn audit:releases --code-only` called it `code drift`; after the bump it reads `version ahead of npm`, which is the honest description of a release that is owed. Found by a review agent re-checking a merge, not by the person who made it. Verified by re-downloading the published tarball from the registry rather than trusting the local build: `assets/helps/error-recovery.md` is 897 lines, against 865 in 2.0.0. Consumers keep `^2.0.0`, which floats to 2.0.1 on its own; only the launcher's declared range was swept, and the launcher's own `version` was not touched.
- **`gui-chat-protocol` 2.0.0 migration — 15 packages to `2.0.0`** (#2758/PR #2783) — released 2026-08-03. Protocol 2.0.0 removed the four APIs that let a CALLER name the type of a value it had never seen — `dispatch` / `subscribe` / `getConfig` / `publish`. Its own release note states the rule: _a type parameter that appears only in the return position is a type assertion with nicer syntax._ `dispatch<Bookmark[]>(args)` and `(await dispatch(args)) as Bookmark[]` were the same thing, except the second is visible to a reviewer. They now take a reader, so the shape a call site claims is the shape that was checked. Bumping the dependency produced **77 compiler errors across six plugins**, every one of the "explicit type argument" shape; the other three routes the release note warns about (handler annotation, assignment target, `getConfig` target) did not occur here. Each was fixed by passing a reader rather than by dropping the type argument and operating on `unknown`, which would have reopened the same hole one line further down. Readers live where each package already keeps its contract: the four shipping zod (bookmarks, recipe-book, debug, spotify) got response schemas beside their request ones — spotify's in `schemas.ts`, whose stated purpose is keeping both halves of one contract from drifting — while html and markdown, which have `contract.ts` with argument guards and no zod, got result readers there. `readMarpThemes` drops a malformed entry rather than failing the list, since one bad theme file should not leave the deck with no themes at all. **Two host-side implementations had to change, and one was nearly shipped broken.** `BrowserPluginRuntime.dispatch` was left at the single-arity form, so every migrated call site passed a reader and the host threw it away — the validation this migration exists to add would have been absent at runtime while every call site read as validated, which is worse than not migrating. It type-checked because a one-arg function is assignable to the overloaded signature: the same class of hole protocol 2.0.0 closed, reintroduced at the host boundary. Caught in review (#2783), fixed, and pinned by tests that fail against the previous implementation — verified by reverting it. `subscribe` gained the second arity with the opposite rule: a `parse` that throws is a **drop**, not a rethrow, because a channel is shared with every other subscriber and the documented idiom is `Schema.parse(raw)`, which throws — one malformed frame would otherwise take the channel down for everyone. A `parse` returning `null` drops too, and neither ends the subscription. Those rules were unreachable from a test (`makeScopedPubSub` opens a socket), so they were extracted into `parsedFrameDelivery` and tested directly. spotify's View now holds zod-inferred wire types rather than the server's: they differ under `exactOptionalPropertyTypes`, since an absent optional survives JSON as absent and zod models that as `| undefined`; `types.ts` stays the server's shape. `ParseOptions` is written out rather than imported from the protocol because this repo runs ESLint without `projectService`, so a type followed across a package boundary resolves to `any` and every use of `parse` reads as an unsafe call. **All 15 publishable workspaces went to 2.0.0 rather than a minor**: `gui-chat-protocol` is a peerDependency in every one, and a peer range moving to a new major is breaking — a consumer on protocol 1.x can no longer satisfy it, and npm 7+ fails the install rather than warning. The gui-chat-plugin family made the same 1.x → 2.0.0 move for the same reason. Published: `@mulmoclaude/core@2.0.0` and the 14 `@mulmoclaude/*-plugin@2.0.0`, core first and verified resolvable on npm before the plugins followed. The `mulmoclaude` launcher's declared ranges follow but its own version does not — that field belongs to the `/publish-mulmoclaude` flow — and `@mulmochat-plugin/ui-image` stays at 0.4.1, which has no 2.0.0. **Not exercised against a running app**: unit tests and a clean-room install only.
- **`@mulmoclaude/core@1.14.1`** (#2765/PR #2769) — released 2026-08-03. Two fixes the #2736 sweep deliberately left as "explicit but unchanged". **A daily task whose `time` is not `HH:MM` now says so.** `registerTask` accepted it without complaint, `isDue` answered `false` for it forever, and nothing was logged — so "the task I scheduled has never run once" was a bug with no evidence anywhere to start from. The manager reports it through the injected logger and otherwise behaves exactly as before: still registered, still never due. Deliberately not a throw, because a consumer whose task has been quietly dead for months would get a boot crash instead of a log line; `updateSchedule` is checked too, since a schedule override applied at run time never passes through `registerTask`. **`assignLanes` is linear again**: the cluster split had been rebuilding both of its arrays on every block, O(n²) allocations for a day whose events all overlap. Output is unchanged, verified against the previous implementation over 20,005 layouts — and the corpus was first shown to _detect_ a deliberately broken variant, because the initial attempt to prove that used a mutation (`>=` → `>`) that turns out not to change output at all. A regression test pins the shape 20,000 random layouts never produced: a long block that still contains a later short one must keep it in the same cluster. No API change, no new exports. All declared ranges swept to `^1.14.1`.
- **`@receptron/task-scheduler@1.0.3`** (#2765/PR #2769) — released 2026-08-03. **One task with an unparseable `time` no longer takes the whole catch-up batch with it.** `TaskSchedule.time` is a bare `string` on this package and only some hosts validate it, so `"9"` does arrive; `parseTimeToMs` answered `NaN`, and since every comparison against `NaN` is false, `listMissedWindows` could not detect the end of its range — it filled itself to the cap with `NaN` timestamps and `computeCatchUpPlan` then threw `RangeError: Invalid time value`, killing the plan for **every** task in the batch rather than the one misconfigured task. `nextWindowAfter` now answers `null` for a time it cannot parse, which is the value its callers already treat as "nothing to run". **`parseTimeToMs` keeps its exported signature** (`number`, still `NaN`) — changing the return type would break consumers, so the guard sits at the point of use. Known and deliberate: `"::"` and `"08:00:00"` are still accepted, as 00:00 and 08:00, because they parse to a finite time and rejecting them would also stop an `"08:00:00"` schedule that fires correctly today; pinned by test so it reads as a decision rather than an oversight.
- **`@mulmoclaude/accounting-plugin@1.3.0`** (#2765/PR #2769) — released 2026-08-03. **A report period is checked for its FORMAT now, not just its type.** `optionalReportPeriod` asked `typeof period.period === "string"` and nothing more, so `{ kind: "month", period: "banana" }` reached the engine: the balance sheet came back with `asOf: "banana-NaN"`, and `previousPeriod` returned `"0NaN-NaN"` — which `getOrBuildSnapshot` then **wrote into the book as `banana.json` / `0NaN-NaN.json`**. A month period must match `YYYY-MM` and a range's bounds must be real calendar dates, checked with a `Date.UTC` round trip so `2026-02-30` is refused rather than rolled into March. **Behaviour change**: a payload that returned 200 with a wrong report now returns 400. No new message was introduced — malformed reads as _absent_, landing on the existing 400 that already spells out both accepted shapes. `getReport ledger` needed one extra decision: its period is optional, so a malformed one falling through to "absent" would silently widen the answer to full history, wider than the caller asked for — a period that was **sent but unusable** is an error for every kind, while an explicit `null` still counts as not sent, since that is how a JSON caller spells "I am not using this optional field". Declared range swept to `^1.3.0`.
- **`@mulmoclaude/core@1.14.0`** (#2735/PR #2737, #2692/PRs #2700, #2726, #2727, #2729) — released 2026-08-02. One behaviour fix and the `as`-cast sweep that found three latent bugs by deleting casts and reading the errors that appeared. **The behaviour fix** (#2735): pushing to a calendar the user has not added to their own list could never work, because `calendars.get` — the fallback that supplied such a calendar's timezone — accepts only full-calendar scopes and this app requests none of them, so it answered 403 for every account ever linked. The zone now comes from `events.list`, reachable with the `calendar.events` scope the push already writes with; the same envelope carries `accessRole`, so an unlisted calendar the user can only read is refused up front with the real reason instead of an opaque per-event 403. **`getCalendar` is REMOVED** — a function that answers 403 for every caller is a trap, and it had already claimed the #2602 verification suite as its first victim. Nothing outside this repo called it (checked against MulmoTerminal and mulmoserver). **The cast sweep** removed 12 casts from `derivedFormula` by making `Token` a discriminated union (#2700) — the parser reads payloads without asserting, and equivalence was pinned by running 21 record shapes × 91 expressions through both implementations with zero differences; cut `JSON.parse(...) as T` from 21 sites to 2 (#2726), routing each into the failure path its own file already had rather than adding new throws, and finding **a real bug on the way**: one accounting journal line missing `lines` crashed that whole book's report with `TypeError: entry.lines is not iterable`; cut `x as unknown as T` double casts from 25 to 10 (#2727), where the DuckDB shim was found declaring `runAndReadAll(values?: unknown[])` against a driver that accepts only `DuckDBValue[]` — latent, since every current caller passes zod-validated scalars, and fixed by using the real types the dependency ships; and replaced 23 DOM-narrowing casts with runtime checks (#2729), which caught its own regression when `instanceof Element` threw `ReferenceError` under the Node + jsdom harness that installs `window`/`document` but not the DOM constructors. New exports: `getCalendarMeta`, `toCalendarMeta`, `CalendarMeta`, `reportedAccessRole`. Removed: `getCalendar`. Published as a MINOR despite that removal — the function could not succeed for any caller, and no consumer in or out of the monorepo referenced it. All 13 declared ranges swept to `^1.14.0`. **The calendar fix is NOT verified against a live Google account** — this repo has no linked account; #2602 tracks the live re-run, and items 1, 3 and 4 there (duplicate-id 409, stale-etag 412, all-day round trip) remain unobserved.
- **`@mulmoclaude/markdown-utils@1.3.3`** (#2692/PR #2729) — released 2026-08-02. `handleExternalLinkClick` narrows its event target with a `nodeType === 1` guard instead of `event.target as HTMLElement`. Deliberately not `instanceof Element`: this package is consumed outside a browser, where the Node + jsdom test harness installs `window`/`document` but not the DOM constructors and the bare `Element` global is a `ReferenceError` — which is exactly how the first attempt broke 11 unit tests. The guard stops at `Element` rather than `HTMLElement` so an inline `<svg>` inside a link still resolves to its anchor. No API change; published because `@mulmoclaude/core` depends on this package at RUNTIME rather than bundling it, so an unpublished fix here keeps reaching npm consumers as the old copy.
- **`@mulmoclaude/core@1.13.0`** (#2683/PR #2686, #2684/PR #2687, #2688/PR #2689, #2679/PR #2690, #2696/PR #2704, #2693/PR #2712) — released 2026-08-02. Four separate ways a user's edit was destroyed with nothing reported, plus the cross-process lock #2678 deferred. They share one cause: **a record file is written whole** (`writeItem`), so anything mirroring a remote source into a collection must lay its values OVER the stored record and must refuse when the record holds an edit the source has not seen. The calendar pull learned half of that in 1.11.0 (#2620) and the rest was never applied. **(1) A collection without `autoPush` was never in the protected set at all** — `pushAutoCollections` filtered on the flag, so no map entry was created, `unpushedFor` answered the empty set, and the pull overwrote its unsent edits while advancing the shared baseline past them, after which the next push saw a one-sided edit and no conflict to report. No concurrency and no failure were needed; one scheduled sync sufficed. "The push did not run" is now the condition that matters, not why, so the `protectUnsentEdits` path 1.11.0 added for a _failed_ push covers a _never-declared_ one too. **(2) The protected set was a snapshot taken when the push finished**, so an edit made while the window was in flight was invisible to it — and on a full re-walk (`restartFullSync` after a 410, or a first sync) that window is every event and minutes wide, so Google need not have changed anything for the edit to be lost. The apply now decides per event immediately before its own write (`unsentEditGuard`, built once per collection) and reports what it refused through a new `withheld` field, which `heldBack` unions into the baseline holdback — the record write and the baseline write must skip exactly the same events. A withheld event does **not** hold the sync token: it is a decision, not a failure, so re-fetching would only refuse it again; only the baseline holds back, which is what keeps the conflict reportable. The baseline is snapshotted **after** the push and **before** the window is read — after, because the push writes a baseline per record it sends and an earlier snapshot would read those as locally edited; before, because `restartFullSync` clears the baseline and reading it live would answer "no baseline" for every event exactly when the window is widest. `shadowUpdates` also carries the pre-run value forward for held-back events, because omission is enough on an incremental run (the file is merged) but drops the entry for good on a full re-walk, after which the next push read a conflicted record as a create and hit Google's duplicate-id 409 instead of reporting the conflict. **(3) A cancellation in Google deleted the record regardless** — the guard sat in front of the overwrite but not the delete. `applyPlanFor` now asks "is there something local to lose here?" _before_ "what did Google do to it?"; the push-side message dropped its "sync first, then re-create it" advice, which sent people nowhere since Google never resends a cancellation and the sync that _did_ see it was the thing deleting the record. **(4) The feeds ingest replaced records whole** — `upsertItems` wrote the retrieved item straight in, so a note beside an article vanished on refresh, and the `maxItems` prune then deleted annotated records once they aged out. Both now respect content the feed did not produce; which fields belong to the feed is answered by **what it returned this run** as well as its declared `map`, because `registerRetriever` lets a host return fields the map never names and trusting the map alone would mark every record as user-owned and silently switch the cap off. `mergeIntoExisting` moved to `collection/core/project.ts` so both callers share it (the `@mulmoclaude/core/google` surface is unchanged). **The cross-process lock** (#2679) closes the last item: `.sync-state.json` and `.push-state.json` are read-modify-write over a whole file, ordered inside one process by a write queue and by nothing at all between them, so two hosts sharing a workspace each read the same snapshot and the later write dropped the earlier one's entry. The lock spans the **file mutation**, not the sync run — one read plus one atomic write — which is what keeps it cheap: no "another host is busy" result has to reach the routes, and a dead holder is reclaimed on a ten-second timer rather than needing a heartbeat sized against a multi-minute walk. The in-process queue stays, since the lock spans one mutation and two of this process's own would still interleave without it. Staleness is read from the filesystem's **mtime**, never from a timestamp in the payload: one host's wall clock compared against another's breaks it in both directions, and `open("wx")` creates the file empty so every healthy lock is briefly unparsable — reclaiming on sight unlinked live locks. It **fails open** (a workspace that cannot create the lock still syncs), it does **not** prevent two hosts walking the same calendar (API cost, not data), and `O_EXCL` gives **no exclusion in a consumer sync folder** (Dropbox, iCloud, Drive) where the file is replicated after the fact — stated in code rather than hidden. Finally, `assets/helps/error-recovery.md` gains three sections (#2693) keyed by the symptom rather than an error string, because none of these surfaces as a tool failure: the user just says "my edit came back" or "this conflict will not clear". Each names 1.13.0, so checking the host's version is a real first step and a recurrence on 1.13.0 is treated as a new bug. New exports: `pullProtectionFor`, `pushAndProtect`, `PullProtectionDeps`, `unsentEditGuard`, `heldBack`, `applyPlanFor`, `withCalendarStateLock`, `stateLockPath`, `LockClock`, plus `hasLocalContent` / `ingestedFields` on `@mulmoclaude/core/feeds/server`. No state-file migration is needed. All 13 declared ranges swept to `^1.13.0`. **Not verified against a live Google account or a running feed** — unit and end-to-end tests against real temp directories only. Known limits, all deliberate: a workspace in a consumer sync folder cannot be protected; removing a field from a feed's `ingest.map` stops its cap pruning (storage only, and the kept count is logged); duplicate full walks are not prevented.
- **`@mulmoclaude/collection-plugin@1.2.3`** (#2721) — released 2026-08-02. `modalTeleportTarget` can now return a `ShadowRoot`. The record modal teleports into a target the host supplies, and when the host mounts the collection UI inside a shadow DOM that target IS the shadow root — which the previous signature could not express, so the modal escaped the shadow tree and lost the styles scoped to it. Published separately from the range-only wave above because it merged shortly AFTER 1.2.2 went out: the fix sat on main while npm still served 1.2.2, which `yarn audit:releases` reports as code drift rather than manifest drift. The only change to the package since 1.2.2.
- **Range-only maintenance wave** — released 2026-08-02. Sixteen workspaces republished with **no shipped source change**: `yarn audit:releases` reported manifest drift alone for every one of them, so what moved is what they DECLARE, not what they do. The eight `@mulmoclaude/*` plugins had been left pointing at `@mulmoclaude/core` floors as old as `^1.5.0` (`chart`, `mulmoscript`), `^1.7.0` (`collection`), `^1.8.0` (`html`) and `^1.12.0` (`accounting`, `google`, `markdown`) after successive sweeps landed in the tree but never reached a tarball; `email-plugin` carried an `imapflow` floor of `^1.5.0` against a tree at `^1.6.5`. The eight `@mulmobridge/*` packages carried an `express-rate-limit` patch bump. **Nothing an installer resolves changes today** — every one of these is a `1.x` caret, so `^1.5.0` already floated to core 1.13.0 and `^8.6.0` to express-rate-limit 8.6.1. What a publish fixes is the declared **floor**: a consumer pinning an older core could otherwise assemble a combination the plugin's code does not actually support, which is the failure mode the repo's own range rule exists to prevent. All patch bumps, since a dependency-range update is not a behaviour change. `@mulmobridge/webhook-runtime@1.0.3` went first and its range was swept into the six bridges that depend on it (`google-chat`, `line`, `line-works`, `messenger`, `viber`, `whatsapp`) before any of them shipped; the plugins have no inter-dependencies and followed in any order once core 1.13.0 was on npm. The launcher's declared ranges followed to keep the launcher-sync ratchet green, but its OWN version stayed at 1.9.0 — that field belongs to the `/publish-mulmoclaude` flow. Published: `@mulmobridge/webhook-runtime@1.0.3`, `@mulmobridge/{email,google-chat,line,line-works,messenger,viber,whatsapp}@1.0.2`, `@mulmoclaude/accounting-plugin@1.2.1`, `@mulmoclaude/chart-plugin@1.0.4`, `@mulmoclaude/collection-plugin@1.2.2`, `@mulmoclaude/email-plugin@1.0.3`, `@mulmoclaude/google-plugin@1.2.2`, `@mulmoclaude/html-plugin@1.2.1`, `@mulmoclaude/markdown-plugin@1.4.1`, `@mulmoclaude/mulmoscript-plugin@1.1.3` (#2720).
- **`@mulmoclaude/accounting-plugin@1.2.0`** (#2692/PR #2694, #2695/PR #2708) — released 2026-08-02. Two rounds of input-validation hardening on the `/api/accounting` dispatch route, both fixing cases where the route answered with something worse than an error. **A malformed `period` returned a wrong financial statement** (PR #2694): `period` arrived as `unknown` and was cast to the `ReportPeriod` union, so any shape passed straight through and the report layer aggregated it as "no period at all" — `period: "2026-02"` (a string rather than the union object) answered **200 with an all-zero balance sheet for a book holding 500 in assets**, which is harder to notice than a crash, while `{ kind: "month" }` with the field missing reached the report builders and threw on `undefined.split`. Both are 400s now, spelling out the two accepted shapes so an LLM caller can repair its own payload; `bookId: 42` also moved from `book 42 not found` (404) to `bookId is required` (400), and 27 type assertions left the router. **`entries: [null]` / `lines: [null]` returned 500** (PR #2708): the three remaining `as never` casts handed raw request bodies to service functions declared as taking already-validated shapes (`AddEntriesItem[]`, `JournalLine[]`, `Account`), so the validators written to turn bad input into a structured 400 read `item.date` / `line.accountCode` off values that may not be objects and threw — the opaque 500 their own doc comment promised to prevent. The same casts were hiding **three silent 200s that persisted unchecked data**: an opening line with `debit: "abc"` wrote the string into the journal jsonl, an entry with `memo: 42` wrote the number, and `account: {code:"1500"}` wrote an account with `name`/`type` undefined — invisible to every report, which groups its rows by type. Each validator is now a parser (takes `unknown`, narrows internally, returns the narrowed value), so the service signatures are honest and no cast remains; per-field messages are preserved, and the imbalance check reports only when every line was readable, since a line dropped from the sum would otherwise tell a caller that a balanced entry does not balance. **Behaviour to be aware of**: `upsertAccount` now requires `code`, `name` and `type` — the published tool schema already declared all three as required, so this makes the server match the contract it was advertising. Opening balances deliberately still accept a line carrying both debit and credit, matching what the opening form can post. Existing data is not repaired: a book already holding a string `debit` or a typeless account keeps it, so this release stops new corruption only. The launcher's declared range was swept to `^1.2.0`.
- **`@mulmoclaude/core@1.12.0`** (#2678/PR #2680) — released 2026-08-01. A cross-host duplicate-run guard for Google Calendar sync. `googleCalendarSyncTaskDef()` is a factory several hosts register, yet nothing stopped two of them from syncing one calendar simultaneously — feeds have had a `lastFetchedAt` soft-dedup for exactly this and the calendar had no counterpart. The reason it never surfaced is that only one host registers the task today, not that the hosts cooperated: the Google link is machine-wide (`~/.config/mulmo` carries no app name, so both answer "linked"), the calendar lock is module state ordering only the doors into one process, and interval schedules fire on **wall-clock boundaries**, so two hosts tick in the same minute every hour with no stagger to rely on. Since `autoPush` (1.11.0) such a run also writes to Google and rewrites `.push-state.json`, and two overlapping runs can lose one another's baseline update — the exact failure #2620 was built to avoid, since advancing a baseline while a conflict is unresolved lets the next push overwrite Google with no conflict left to detect. A calendar now records **when a sync of it started**, next to its sync token, and a scheduled run takes a calendar only when nobody claimed it within the interval. Claimed at the start rather than stamped at the end, because a marker written on completion leaves the whole run — minutes for a first full walk — open for the second host; **the check and the stamp are one operation** (`claimCalendarSyncIfDue`, one pass through the store's write queue), because deciding from a snapshot read earlier lets both hosts conclude the calendar is free. Released only when the run could not happen at all: a run that ended with retryable per-collection errors keeps the marker, since it already held the token and baseline back and would replay next tick anyway, while releasing would hand a permanently-failing calendar to both hosts at once. The due window follows the task's **actual** interval (read off the definition at run time, because a host rewrites the schedule from its overrides file after the factory returns) less slack for tick jitter — without the slack a lone host reads its own marker as "not due yet" and syncs every other hour. Manual Refresh and a newly authored collection's first sync still run unconditionally but stamp the marker, so a tick right after a manual refresh is skipped. **The remaining gap is deliberate**: the read→write window between processes needs a real file lock, tracked in #2679, and the marker is workspace state, so it only speaks for hosts sharing a workspace root — the same limit as feeds' `lastFetchedAt`. New exports: `claimCalendarSyncIfDue`, `loadCalendarLastSyncedAt`, `clearCalendarLastSyncedAt`, `isCalendarSyncDue`, `calendarSyncDueWindowMs`, `ClaimGuard`. No state-file migration needed. All 14 declared ranges swept to `^1.12.0`.
- **`@mulmoclaude/google-plugin@1.2.1`** (#2583/PR #2665) — released 2026-08-01. Catches the published tarball up with the dispatch extraction that had been sitting unreleased: the 18-case switch moved from `src/index.ts` (211 lines → 26) into `src/core/dispatch.ts` taking its dependencies through an injected context, with the `GoogleApi` type borrowing its signatures from core rather than restating them, plus new tests pinning "kind → engine function → arguments". Behaviour is unchanged — return shapes, log lines and error messages are identical, so there is nothing to adopt.
- **`@mulmoclaude/spotify-plugin@1.0.3`** (#2583/PR #2667) — released 2026-08-01. The spotify half of the same extraction: the 37-case switch moved into `src/core/dispatch.ts` with response shaping split into `src/core/responses.ts`, taking `src/index.ts` from 654 lines to about a tenth of that. Behaviour is unchanged; this release exists so the tarball matches the source.

Ships `@mulmoclaude/core@1.14.1`, `@receptron/task-scheduler@1.0.3`, `@mulmoclaude/accounting-plugin@1.3.0`, `@mulmoclaude/core@1.14.0`, `@mulmoclaude/markdown-utils@1.3.3`, `@mulmoclaude/core@1.13.0` and `@mulmoclaude/core@1.12.0`, plus the range-only wave above (8 `@mulmobridge/*`, 8 `@mulmoclaude/*-plugin`) and the earlier `@mulmoclaude/accounting-plugin@1.2.0`, `@mulmoclaude/google-plugin@1.2.1`, `@mulmoclaude/spotify-plugin@1.0.3`.

#### The two 2026-08-03 drift waves

Both waves republish packages whose **source** had moved past their last tarball — `yarn audit:releases --code-only` calls this _code drift_, as against the manifest-only drift of the 2026-08-02 wave above. Almost all of it is the `as`-ban and `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes` sweeps landing in package source; the two behaviour changes are named individually.

**Wave 1 — 18 workspaces** (PR #2752). `@mulmobridge/discord@1.0.2`, `@mulmobridge/line-works@1.0.3`, `@mulmobridge/line@1.0.3`, `@mulmobridge/mattermost@1.0.2`, `@mulmobridge/nostr@1.0.2`, `@mulmobridge/slack@1.0.2`, `@mulmobridge/viber@1.0.3`, `@mulmobridge/whatsapp@1.0.3`, `@mulmobridge/chat-service@1.0.2`, `@mulmobridge/relay@1.0.3`, `@mulmoclaude/markdown-utils@1.3.4`, `@mulmoclaude/accounting-plugin@1.2.2`, `@mulmoclaude/collection-plugin@1.2.4`, `@mulmoclaude/form-plugin@1.0.3`, `@mulmoclaude/mulmoscript-plugin@1.1.4`, `@mulmoclaude/spotify-plugin@1.0.4`, `@mulmoclaude/x-plugin@1.0.2`, `@receptron/task-scheduler@1.0.2`. **`@mulmobridge/relay@1.0.3` is the one carrying a behaviour change**: the Google Chat webhook fix described under _Fixed_ above reached users here, not in 1.0.4.

**Wave 2 — 15 workspaces**, published alongside the launcher: `@mulmoclaude/common@1.1.2`, `@mulmoclaude/markdown-utils@1.3.5`, `@mulmoclaude/x-plugin@1.0.3`, `@mulmobridge/client@1.0.2`, `@mulmobridge/chat-service@1.0.3`, `@mulmobridge/mock-server@1.0.2`, `@mulmobridge/{bluesky,chatwork,irc,telegram,zulip}@1.0.2`, `@mulmobridge/{email,google-chat}@1.0.3`, `@mulmobridge/line@1.0.4`, `@mulmobridge/relay@1.0.4`. Each is a strictness-sweep-only patch — `@mulmobridge/mock-server` (96 lines) and `@mulmobridge/telegram`'s router (65) are the largest, and no exported signature changed in any of them.

Wave 1 was tagged but **its 18 GitHub releases were never created**, and it had no changelog entry at all until this section — which is how `relay@1.0.3`'s behaviour change came to be attributed to 1.0.4 on first writing. The releases are backfilled at the wave-1 tags.

## [1.9.0] - 2026-07-31

**Two-way Google Calendar sync, and a pull that stopped deleting columns it was never asked about.**

### Highlights

#### Google Calendar sync now goes both ways on its own (#2620, PR #2666)

A collection mirroring a calendar could already be pushed back to Google — but only by pressing a button, which made the docs warn "push first, then sync", because a pull overwrites a locally edited record as soon as Google reports any change to that event. Keeping that order by hand is not realistic against an hourly automatic pull, so the practical state was "pull is automatic, push is manual" — not two-way sync.

Ask for two-way sync and the collection now sets `googleCalendar.autoPush`: each scheduled run pushes local edits and then pulls Google's changes as one cycle, inside the same calendar lock. The window in which an edit sits unpushed closes, so the ordering trap closes with it. It is opt-in and off by default — a push writes to a calendar other people may be reading, so turning it on stays the user's decision.

The push already resolved conflicts field by field: it patches only the fields you changed, and calls it a conflict only when Google changed one of those same fields. **The pull ignored all of that** and overwrote the whole record, which is the asymmetry that made two-way operation painful. A record the push could not send is now left alone by the pull — **and its baseline is held back with it**. That second half is load-bearing: advance the baseline while a conflict is unresolved and the next push reads a plain one-sided local edit, with no conflict left to detect, and overwrites Google silently. Protection is scoped per collection, so one collection's conflict cannot freeze another that shares the calendar; the baseline holdback stays calendar-wide because the state file keeps one baseline per calendar.

When the push cannot run at all — an access role degraded to `reader`, a revoked grant, an IO failure — the records with unsent edits are protected rather than overwritten, and if even that cannot be determined the collection is not pulled and reports a retryable error, so the window simply replays next run with nothing lost.

**Event notes and location now travel in both directions** alongside title, times and colour, so the two directions finally carry the same fields. `description` keeps Google's limited HTML verbatim — normalising it on the way in would strip your formatting on the way back out.

#### Fixed: syncing a calendar deleted collection columns it did not map (#2620, PR #2666)

A record file is written whole, so each pull rewrote it from the field map alone — silently deleting every column the map did not name. Keeping a personal note beside a mirrored event was therefore impossible; it vanished the next time Google touched that event. Mapped fields are still Google's to own, but everything else now survives. The flip side: a field _removed_ from the map keeps its last synced value rather than disappearing.

#### Attachments keep their original filename (#2308, PRs #2670 / #2672)

The chip in the composer shows the name of the file you actually attached, and the agent is told that name too, instead of only the stored path.

#### Roles that fail to load now say which file and why (#2649 / #2656, PRs #2655 / #2660 / #2662)

A role file that could not be read was previously silent. It is now warned with its name and the reason, and mismatches between filename and `id` — plus duplicate ids — are reported. The follow-up fixed the advice itself: when the `id` was the invalid side, the warning recommended a "fix" that would have made the role unreachable.

#### Sandbox cold boot got shorter (#2233 / #2235, PRs #2668 / #2674 / #2676)

The broker is prebuilt rather than assembled on first use, cutting cold-boot time; CI now measures it, and the availability matrix's residual note was replaced with the measured figure instead of an estimate.

#### Smaller fixes

- **Settings modal** follows the window width instead of staying narrow (#1898, PR #2669).
- **`claudeConfigJson` honours `CLAUDE_CONFIG_DIR`** instead of ignoring it (#2654, PR #2659).
- **`yarn dev`'s vite proxy** follows `PORT` instead of being pinned to 3001 (#2650, PR #2653).
- Three code comments that contradicted the implementation were corrected (#2651, PR #2657); the `google` and `spotify` plugins had their dispatch extracted into `core/dispatch.ts` (#2583, PRs #2665 / #2667).

### Packages published during this cycle

- **`@mulmoclaude/core@1.11.0`** (#2620/PR #2666) — released 2026-07-31. Two-way Google Calendar sync for collections that mirror a calendar. The new **`googleCalendar.autoPush`** schema key (opt-in, off by default) makes each scheduled run push local edits and then pull Google's changes as one cycle inside the same calendar lock, which closes the window in which an unpushed local edit sat waiting for someone to press a button. **`description` and `location`** became mappable on the pull and writable on the push, so the two directions finally carry the same fields; `description` keeps Google's limited HTML verbatim, because normalising it on the way in strips the user's formatting on the way back out. The pull now leaves alone any record the push could not send **and holds that record's baseline back with it** — advancing the baseline while a conflict is unresolved is precisely what would let the next push overwrite Google with no conflict to detect. Protection is scoped per collection, so one collection's conflict cannot freeze another sharing the calendar, while the baseline holdback stays calendar-wide because `.push-state.json` keeps one baseline per calendar. When the push cannot run at all (an access role degraded to `reader`, a revoked grant, an IO failure) the records with unsent edits are protected rather than overwritten, and if even that cannot be worked out the collection is not pulled and reports a retryable error, so the window replays next run with nothing lost. Separately, a **data-loss bug**: a record file is written whole, so the pull rewrote it from `map` alone and silently deleted every column the map did not name — keeping a local note beside a mirrored event was impossible. `withCalendarLock` and the event→record projection moved to leaf modules so the pull can drive the push without the two importing each other; both are still exported from `@mulmoclaude/core/google`. `assets/helps/google-calendar-collection.md` was rewritten — it previously told the agent outright that no automatic write-back exists and not to look for a config key. Also carries the `assets/helps/error-recovery.md` section on hand-placed roles that 1.10.1 was bumped for but never published. No `.push-state.json` migration and no OAuth re-consent are needed. All 13 declared ranges swept to `^1.11.0`.
- The retroactive **`mulmoclaude@1.8.0`** tag was created on the commit that bumped the launcher to that version (`656c2bde`). It had been published without one, so release-drift detection could not measure the launcher at all. Note that `yarn audit:releases` still under-reports the launcher: `packages/mulmoclaude/{server,src,client}/` are gitignored copies made at publish time, so the tool sees no change there and the honest measure is a diff of the repo-root `server/` and `src/` against the tag — 24 files this cycle.

Ships `@mulmoclaude/core@1.11.0`.

## [1.8.0] - 2026-07-29

**The Mac said it was online while the phone saw it offline — and an icon you can start it from.**

### Highlights

#### The host stopped claiming to be online while the phone saw it offline (#2633, PR #2637)

Two facts that must agree were computed on separate paths. A phone decides whether a host is reachable from the freshness of its presence document; the host decided whether it was connected from Firestore **listener** errors alone. So presence writes could fail forever while `onSnapshot` stayed quiet: the host reported itself healthy, retried nothing, and opening a browser tab did not help, because the tab only reconnects once the server admits it is disconnected.

The liveness sensor is now the AGE of the last acknowledged presence write, not a count of failures. Firestore does not reject a write it cannot deliver — it queues it and leaves the promise pending ("if the client is offline, the returned `Promise` will not resolve for a potentially-long time", per the SDK's own typings), so a failure counter reads zero throughout the outage it exists to catch. Three unacknowledged heartbeats and the runner announces offline instead of claiming to be up, which is what finally lets the client's existing 15-second poll re-authenticate from its parked session.

The listener's give-up rule moved from a retry COUNT to a TIME window. Five retries came to roughly 31 seconds of wall clock — shorter than any laptop sleep or network move, after which the host never re-subscribed. It is now five minutes measured from the FIRST failure, so a backoff ladder that keeps failing cannot extend its own deadline, and `unauthenticated` is treated as transient because the SDK refreshes tokens on retry. Presence write failures now reach `onEvent` instead of being swallowed, and the lifecycle's default logger stopped dropping the message that carries the Firestore error code.

On the MulmoClaude side, a recovery ring outside core's (ported from MulmoTerminal) relaunches the whole runner after core gives up and probes the presence document from the SERVER every 90 seconds — the phone's own vantage point, never the cache, which would happily return our own undelivered write. Only when relaunching stops helping for five minutes does the closure reach the lifecycle.

#### One `undefined` in a handler reply no longer costs the whole reply (#2634, PRs #2638 / #2642)

Firestore rejects `undefined` at any depth, and the remote-host runner wrote a handler's return value straight into the command document. One stray value anywhere in a reply made `updateDoc` throw, so `status: "done"` never landed and the phone waited out its timeout — the symptom being "nothing arrives", not "one field is missing". The runner now checks before writing: it reports the offending paths (`result.sessions.11.work`, which Firestore's own error never names) and strips them, because throwing reproduces exactly the outcome the guard exists to prevent. Paths where `undefined` is legitimate are declared per method via `expectedUndefined` and stripped silently, so the report stays worth reading. Only plain objects and arrays are rewritten — a `Date` or `Timestamp` rebuilt from its entries would become `{}` — and a circular reply is reported as `circular reference at left.right.left` rather than recursing until the stack gives out.

#### `presentDocument` and `presentHtml` open any file on disk, and edits write back to it

`presentDocument` only ever created: it took `markdown` inline, saved a fresh file under `artifacts/documents/<YYYY>/<MM>/`, and showed that. Re-displaying an existing document meant reading it and writing a second copy.

It now accepts a `path` instead, and that path is **any** `.md` — a document the agent saved earlier, a repo's `README.md`, `docs/design.md`, an absolute path elsewhere on disk. The file is presented in place with nothing written, and edits the user makes in the document view (Apply, or an inline task-list checkbox) overwrite that same file. The agent and the user work on one document instead of diverging copies. `markdown` and `path` are mutually exclusive.

`presentHtml`'s `path` gets the same widening: it was limited to `artifacts/html/**`, and now takes any `.html` on disk, editable in place through the view's source editor. Pages outside `artifacts/html/` are served to the preview iframe through a new `/htmlfile/<scope>/<segments…>` mount that carries the same guards as the artifact mount — extension allowlist, dotfile refusal, realpath and regular-file checks, the preview CSP, `nosniff` — minus the containment root, since a page the tool was pointed at may legitimately live anywhere. As before, the mount is reachable only from the loopback listener and only same-origin.

Two consequences worth stating plainly. Opening a file outside the workspace means the view can now overwrite files outside the workspace; writes are overwrite-only (neither tool will create a file at a path you name), but they are real writes to real files, so an incorrect path is a destructive path. And a document presented from outside the workspace renders its relative image references against a directory the workspace file server does not serve, so those images will not appear.

For `presentDocument` the file a result renders now travels in its own `docPath` field. `markdown` used to carry either inline content or an `artifacts/documents/**.md` path, distinguished by prefix — a test that cannot survive arbitrary paths, since `README.md` is also a perfectly good one-line markdown body. Results stored before this change keep working through the old prefix rule.

#### Start MulmoClaude from an icon, without a terminal (#2613, PRs #2615 / #2623)

For anyone who does not open a terminal, `npx mulmoclaude@latest` was the whole barrier to entry. One command creates a clickable app:

```bash
npx mulmoclaude@latest create-shortcut
```

On macOS it writes `MulmoClaude.app` to `/Applications` — or `~/Applications` when that is not writable, which is what a non-admin account gets. On Windows it writes a shortcut to the Start Menu, with the launcher's own files under `%LOCALAPPDATA%\MulmoClaude`. `--dir <path>` chooses somewhere else, `--yes` skips the confirmation.

Double-clicking it opens the browser straight to an **already-running** MulmoClaude rather than starting a second one, checks Node.js, `npx` and Claude Code before anything else, and shows a progress page while the server boots — `npx …@latest` looks at the network on every launch, so a silent thirty-second wait was not an option. When a prerequisite is missing, the page names it and gives the commands to run, in whichever of the 8 UI languages the system is set to. The launcher's log is at `~/Library/Logs/MulmoClaude/launcher.log`.

No Electron. A macOS app bundle is a directory with an `Info.plist` and an executable, so this is one of each — no native module rebuilds, no signing, no notarisation, and no Gatekeeper prompt, since a bundle written locally never carries the quarantine attribute that triggers one. A Mac under managed policy can still be told to refuse unsigned apps outright.

**The part that decides whether any of it works is `PATH`.** A GUI launch inherits `/usr/bin:/bin:/usr/sbin:/sbin` and nothing else — `launchctl getenv PATH` is empty — so nodebrew, nvm, fnm, asdf, Volta and even Apple-Silicon Homebrew are all absent. The stub therefore asks the login shell for its `PATH` before looking for anything, and it has to be an **interactive** login shell: version managers and `~/.local/bin` are set up in `.zshrc`, which `-l` alone never reads. Measured on a nodebrew machine, `-l` resolved a different Node than the user's own and could not find `claude` at all — it would have told someone who has Claude Code installed to go install it.

**Windows needed none of that** — a process started from Explorer inherits the user's `PATH` already (measured on a real runner: 73 entries, node found), so there is no shell hop at all. What it needed instead was a `.lnk` written through the `WScript.Shell` COM object, an `.ico` assembled by hand because Windows ships no `iconutil` equivalent, and a `.vbs` stub run through `wscript.exe` so **no console window appears**. The stub walks `%PATH%` itself rather than calling `where node`, because that would flash a black window on every single launch.

**Where your `.env` goes changed for icon launches** (#2621). A GUI launch starts with cwd `/` — measured with a probe bundle, not assumed — and the CLI reads `<cwd>/.env`, so the only `.env` an icon could ever have read was `/.env`, a path you cannot write. The documented way to supply `GEMINI_API_KEY` did nothing for exactly the people who never open a terminal. The server is now started from your home directory, which makes **`~/.env`** the answer, and both READMEs say so.

Re-run `create-shortcut` after upgrading: the shortcut carries its own copy of the launcher.

**The macOS Reminder sink can now be switched off from Settings → Notifications** (#2617). It was previously a CLI flag only, and an icon launch can pass neither a flag nor an environment variable — so the people the launcher exists for had no way to turn it off. The flag still wins when it is set, and the toggle says so rather than pretending to work.

**You can now stop it from the app** (#2616). A server started from the icon outlives the launcher by design, which used to leave `kill $(lsof -ti:3001)` as the only way to stop it — a terminal command, for the people the icon exists to spare from terminals. **Settings → Server → Quit** asks for confirmation, then stops the server and switches the page to a "stopped" screen. The server answers before it stops, because after it is gone the page cannot be navigated anywhere.

Not reachable from a phone: the server binds to `127.0.0.1` and the RemoteHost channel dispatches its own handlers, so remote-stop would be a one-way door with no way to start it again.

#### `yarn dev` no longer reloads the page while the agent is working (#2632)

Running from source, the chat page fully reloaded several times per agent turn — every ten seconds in the worst bursts — closing the Settings modal and losing whatever transient state was on screen. It was reported once before (#1940) and could not be reproduced, because it needs a setup detail nobody had written down: **the workspace has to live inside the checkout**. `MULMOCLAUDE_WORKSPACE_PATH` defaults to `~/mulmoclaude`, so cloning the repo there makes the runtime workspace _be_ Vite's watch root.

Two unrelated things were reaching that watcher.

Every chat append, scheduler tick and artifact write landed in the watch root, where Tailwind v4's automatic source detection — which scans the whole root minus `.gitignore` — saw a scanned file change and broadcast a bare full-reload. This one leaves no `page reload <file>` line in the dev-server log, which is why the first investigation ruled out file watching and went looking elsewhere.

The second is Windows-only, and is why the original report could not be reproduced on macOS at all. Each sandboxed agent spawn bind-mounts every workspace package read-only into the container, and Docker Desktop for Windows bumps the mounted files' mtimes on each mount. `packages/*/dist` sits in the client module graph — yarn's symlinks resolve `@mulmobridge/protocol` and friends there — with no HMR accept boundary, so a bump with **byte-identical content** is enough to reload the page. Nothing was being rebuilt; the mounts alone did it.

`yarn dev` now prunes both from its watcher. The Windows half stops watching `packages/*/dist`, so a real rebuild of a workspace package needs a `yarn dev` restart to show up there — set `MULMOCLAUDE_DEV_WATCH_PACKAGES=1` to trade that back for the reloads. macOS and Linux never mount those packages and keep their rebuild HMR untouched.

The runtime workspace directories are now gitignored too, which keeps personal chat logs and artifacts uncommittable when the workspace is the checkout, and out of Tailwind's gitignore-honouring scan. Inert for a checkout whose workspace lives elsewhere.

### Packages published during this cycle

- **`@mulmoclaude/core@1.10.0`** (#2643/PR #2645) — released 2026-07-29. The host runner's **outer** ring moves into core: `startResilientHostRunner` (relaunches a whole runner with backoff, gives up on a 5-minute budget measured from the first failure, and only then escalates so the client can re-auth) and `createPresenceProbe` (reads this host's presence document back FROM THE SERVER and judges it against the runner's own threshold), plus the browser-safe `RunnerHealth` contract so a host's client and server cannot drift on the state names. Both hosts had near-identical private copies of all this — the arrangement a shared package exists to prevent, since a core-side change to how failure is reported silently changes what each copy reacts to. Recovery now requires the probe's agreement rather than mere survival of the settle window: core takes minutes to report a broken channel, so "it has not complained yet" is not evidence, and treating it as evidence let a host with a dead credential relaunch forever without escalating. Consumers importing the new surface must move to `^1.10.0`; all 13 declared ranges swept.
- **`@mulmoclaude/markdown-utils@1.3.2`** (CodeQL #402) — released 2026-07-29. Ships the polynomial-ReDoS fix in the HTML attribute iterator, which landed in the repository after `1.3.1` was published and had been stranded there since. `ATTR_ITER_RE` opened with `(\s+)`, so a run of N whitespace not followed by an attribute name backtracked through every shorter length from every start position — O(N²), measured at ~1.7s for N=32k. It matches a single whitespace character now, which cannot backtrack; output is unchanged because the `g`-flag scan advances one character at a time regardless. This mattered more than the version gap suggests: **core keeps this package as a runtime dependency rather than bundling it**, so every npm consumer resolving `^1.3.1` — core, `@mulmoclaude/markdown-plugin`, the launcher — had been running the unfixed copy. 3 declared ranges swept to `^1.3.2`.
- **`@mulmobridge/twilio-sms@1.0.2`** — released 2026-07-29. Ships webhook-body hardening that had likewise gone unpublished: the request body is narrowed with the shared `isRecord` guard instead of a cast, and signature computation takes `unknown` and yields `{}` for a non-record — a signature that cannot match the header, failing closed exactly as an absent body does.
- **`@mulmoclaude/core@1.9.0`** (#2633/PR #2637, #2634/PR #2642) — released 2026-07-29. The presence/listener work above, plus the circular-reference bound on the `undefined` guard. New exports for hosts judging presence freshness from outside the runner: `presenceStaleAfterMs(options)`, `PRESENCE_STALE_BEATS`, `DEFAULT_HEARTBEAT_MS`, `LISTEN_RETRY_WINDOW_MS`. All 13 declared `@mulmoclaude/core` ranges swept `^1.7.0`/`^1.8.0` → `^1.9.0`.
- **`@mulmoclaude/core@1.8.0`** (#2634/PR #2638, plus the `presentDocument`/`presentHtml` path work) — released 2026-07-29. Carried the `undefined` guard itself. Its `@mulmoclaude/core@1.8.0` tag was missing and has been created retroactively on the commit the tarball was cut from (`8f6101fc`), verified against the published tarball's contents.

Ships `@mulmoclaude/core@1.10.0`, `@mulmoclaude/markdown-utils@1.3.2`, `@mulmobridge/twilio-sms@1.0.2`, `@mulmoclaude/collection-plugin@1.2.1`, `@mulmoclaude/html-plugin@1.2.0`, `@mulmoclaude/markdown-plugin@1.3.0`, `@mulmoclaude/google-plugin@1.2.0`, `@mulmoclaude/accounting-plugin@1.1.0`, `@mulmoclaude/chart-plugin@1.0.3`, `@mulmoclaude/mulmoscript-plugin@1.1.2`, `@mulmoclaude/form-plugin@1.0.2`, `@mulmoclaude/spotify-plugin@1.0.2`, `@mulmoclaude/x-plugin@1.0.1`, `@mulmoclaude/common@1.1.1`, `@mulmobridge/protocol@1.0.1`, `@mulmobridge/client@1.0.1`, `@mulmobridge/chat-service@1.0.1`, `@mulmobridge/web-push@1.0.1`, `@receptron/task-scheduler@1.0.1`.

---

## [1.7.2] - 2026-07-27

**A `.env` you edit that has no effect, and no way to tell why.**

### Highlights

#### The app says when your shell is overriding `.env` (#2604, PR #2612 — and #2610, PR #2614)

`.env` loses to an exported shell variable. That is dotenv's documented rule and it was working correctly — the problem was that losing was invisible. With a stale `export GEMINI_API_KEY=…` left in `~/.zshrc`, you can correct `.env` as many times as you like, restart every time, and nothing changes, with nothing anywhere pointing at the shell. The report that started this came out of exactly that loop.

A single definition is unambiguous and fine. The failure needs two definitions and no visible precedence.

The launcher already knew which keys had lost — `mergeLaunchEnv` returns them — and turned the fact into one terminal log line that is easy to scroll past. It now hands the key **names** (never values) to the server, which raises a notification in the bell naming them and saying which side won. The entry is de-duplicated by a stable id, so restarting with the conflict unfixed does not stack a second one; fixing one of two keys **replaces** the entry rather than leaving one that still names the key you just fixed; and a boot with nothing shadowed **retracts** the warning entirely.

`yarn dev` reached a `.env` by a second route that got none of this (#2610): the server's own `import "dotenv/config"` read `<cwd>/.env` with the same shell-wins rule and discarded what it skipped — the same dead end with even less to go on, since the launcher's log line is not there either. That import is now a reporting loader, and both routes feed one notification.

Along the way, `error-recovery.md` — the file the agent reads before asking you a clarifying question about a tool failure — gained a section for this state. It needed one: the section already there told the agent to _"add the missing key to `.env` (restart the server)"_, which is precisely the advice that fails silently here. It also corrects two things the obvious guidance gets wrong: an **empty** export (`export GEMINI_API_KEY=`) shadows just as hard, and `echo "$VAR"` cannot detect that case because unset and set-but-empty both print blank.

Ships the same scoped package versions as 1.7.1, except `@mulmoclaude/core@1.7.1` (the `error-recovery.md` addition).

---

## [1.7.1] - 2026-07-27

**Icons that rendered as their own names instead of glyphs.**

### Highlights

#### Action, custom-view and spinner icons draw with the font their names belong to (#2605, #2606, PR #2608)

Both icon fonts resolve a glyph from the element's **text**, via a ligature. A name the font does not carry forms no ligature, so the browser typesets the letters instead — invisible as an icon, but still taking the width. Eleven sites moved from `.material-icons` to `material-symbols-outlined`: six spinners hardcoding `progress_activity` (#2605), and five icons whose name comes from a collection's `schema.json` (#2606), where the docs already told the LLM to write Material Symbols names and the code was the side that disagreed. A static guard pins the regression so it cannot return silently. Nothing is added to the bundle — `material-symbols/outlined.css` was already imported.

**This fix is the whole reason 1.7.1 exists.** It merged while the 1.7.0 release PR was in review, twenty minutes after `mulmoclaude@1.7.0` had already gone to npm, so **1.7.0 on npm does not contain it**. Rather than tag a `v1.7.0` whose tree differs from its own published tarball, the fix ships as 1.7.1 and both versions keep a tag matching exactly what was published.

Ships the same scoped package versions as 1.7.0, except `@mulmoclaude/collection-plugin@1.2.1` (five of the eleven icon sites live there).

---

## [1.7.0] - 2026-07-27

**Google Calendar sync stops being one-way, and a cycle of hardening closes the gaps where external data was trusted without checking.**

### Highlights

#### Push a collection back to Google Calendar (#2598, #2600)

A `googleCalendar` collection could only ever be filled _from_ Google. There was no setting for a write-back, which is why a beta user trying to set up "two-way sync" could not find one — and why the conversation with the agent went in circles: the thing being looked for did not exist.

The collection view now has a **Push to Google** button beside Sync. It creates events for records added locally and updates the fields actually edited, leaving attendees, reminders and recurrence untouched. It deliberately **never deletes** — a Google delete removes the event for every attendee and cannot be undone — and it **skips a record edited on both sides** rather than picking a winner.

**Push before you sync.** A pull overwrites a locally edited record as soon as Google reports any change to that event, so syncing first can discard the edit that was waiting to go out. The help doc the agent reads now says this outright, along with a plain statement that there is no automatic write-back and no config key for one.

Under it sits a per-calendar baseline (`data/calendar/.push-state.json`) holding the raw value Google last reported. The pull deliberately drops the zone offset and flattens all-day into `…T00:00`, so a push cannot rebuild a Google time from the stored value alone — and the same baseline is the only way to tell a local edit from an untouched record. Writes are conditional (`If-Match` on the etag; a 412 is reported as a conflict rather than silently overwriting), and conflict detection is field-level, so Google moving an event you retitled locally is not treated as a clash.

Not yet verified against a live calendar — tracked in #2602.

#### Self-service triage when something looks broken (#2571, #2579, #2586)

"Is this a bug?" now starts with an attempt to _solve_ it rather than to file it. The agent takes the symptom through one form, checks whether settings or documented behaviour already explain it, then searches existing issues — and only files something new if none of that accounted for the behaviour. Diagnostics are masked server-side before they are shown.

#### Security and robustness sweep

- **Dev server no longer exposes your LAN by default** (#2599). `vite dev` bound every interface unconditionally. It now binds loopback unless `MULMOCLAUDE_DEV_LAN=1`; with LAN on, the session token is injected only for loopback callers and the proxied `/api` + `/artifacts` prefixes are refused for everyone else.
- **The CSRF guard stopped assuming its own premise** (#2601). `requireSameOrigin` allowed every `Origin`-less request, justified by a comment saying the server binds 127.0.0.1 — true, but nothing checked it. `isLoopbackPeer` now gates that branch, handling the `::ffff:127.0.0.1` form a dual-stack listener reports.
- **Log injection closed** (#2591, #2595). Every request-derived value reaching `log.*` in the route layer goes through `singleLineForLog`, so CR/LF in a crafted slug or id cannot forge log lines. Classified per site rather than swept blindly — 9 of 28 `slug` sites in `collections.ts` were request-derived.
- **External data validated instead of cast** (#2592/#2596, #2594/#2603). Eight hand-rolled `JsonObject` casts in the remote-host handlers and the unchecked `as` casts on HTML / markdown tool arguments are replaced with real runtime guards, so a malformed payload is refused at the boundary rather than reaching a handler shaped as something it is not.
- **`asyncHandler` types tightened, and it stops swallowing errors** (#2590, #2593/#2597). Structural bounds replace its `Request` / `Response` casts, and `next(err)` is forwarded when headers are already sent instead of being dropped.
- **Polynomial ReDoS fixed** in the HTML attribute iterator (CodeQL #402, #2587).

#### Sessions list got faster (#2588, #2589, #2584, #2585)

`GET /api/sessions` re-read every session's meta sidecar on every scan — 493 sessions in a 90-day window is not unusual, and each one cost a `stat`, an open + read + parse, and another `stat`. The meta is now cached against the diff cursor the client already sends. Separately, returning to a backgrounded tab fired the catch-up twice (a reconnect and a visibility flip landing together), doing all that work twice over.

### Packages published during this cycle

- **`@mulmoclaude/core@1.7.0`** (#2598/PR #2600, #2592/PR #2596, PR #2587) — released 2026-07-27. **Collection → Google Calendar push** (#2598): Google Calendar sync was pull-only and no setting enabled a write-back, which is why a user asking for "two-way sync" could not find one to configure. `pushCalendarForCollection` adds the other direction — creating events for locally added records and patching only the fields actually edited, so attendees / reminders / recurrence stay untouched. It never deletes (a Google delete removes the event for every attendee and is irreversible) and skips a record edited on both sides rather than picking a winner. The substance is a new per-calendar baseline, `<workspace>/data/calendar/.push-state.json`, holding the RAW value Google last reported per event: `toCollectionDateTime` deliberately drops the zone offset and flattens all-day into `…T00:00`, so a push cannot rebuild a Google time from the stored value alone, and the same baseline is the only way to tell a local edit from an untouched record. Pull → push round-trips byte-identically, pinned by test. Conflict detection is field-level (Google moving an event the user retitled locally is not a conflict, because the patch carries only the title) and the write is conditional — `getCalendarEvent` returns the etag, `updateCalendarEvent` sends it as `If-Match`, and 412 is reported as a conflict rather than silently overwriting a version never read. New surface: `toGoogleEventTime`, `planRecord` / `conflictingFields` / `mayAdoptExisting` / `locallyDeletedIds`, the `.push-state.json` accessors, `getCalendar`, `getCalendarEvent`, `CalendarEventTime` / `CalendarEventSpan` (all-day and explicit `timeZone`), `ifMatch` on `UpdateCalendarEventInput`, and `extraHeaders` on `googleRequest`. **Typed remote-host handlers** (#2592): eight hand-rolled `JsonObject` casts replaced with real guards, so a malformed command payload is refused at the boundary. **ReDoS fix** (CodeQL #402): the polynomial backtracking pattern in the HTML attribute iterator is gone. All 11 declared `@mulmoclaude/core` ranges swept `^1.6.0 → ^1.7.0`.
- **`@mulmoclaude/collection-plugin@1.2.0`** (#2598/PR #2600) — released 2026-07-27. The **Push to Google** button, beside Sync on a `googleCalendar` collection. Deliberately a second button rather than making Sync bidirectional: which direction the data moved must never be ambiguous, and this direction writes to a calendar other people may read. Setup problems (unlinked account, read-only calendar) and per-record skips arrive as fields on an HTTP 200, so the new `pushProblems` helper surfaces both in the banner — reporting only the counts would render a setup failure as "0 created" and send the user to audit their records instead of their settings. Labels and result messages translated across all eight locales.
- **`@mulmoclaude/html-plugin@1.1.0`**, **`@mulmoclaude/markdown-plugin@1.1.0`** (#2594/PR #2603) — released 2026-07-27. Export `isHtmlDispatchArgs` / `isPackHtmlArgs` and `isMarkdownDispatchArgs`. Externally supplied tool arguments were narrowed with unchecked `as` casts, so a malformed payload reached the handler shaped as something it was not; the guards reject it at the boundary.
- **`@mulmoclaude/accounting-plugin@1.1.0`** (PR #2590) — released 2026-07-27. Exports `ErrorBody` and `ApiResponse<T>`, and `asyncHandler` takes structural bounds (`RoutePathBearing` / `ErrorSendableResponse`) instead of casting its `Request` / `Response` generics — a handler whose response type cannot carry an error body is now a compile error.
- **`chart` / `google` / `mulmoscript` plugins deliberately NOT republished** — their only drift since their last tag is the `@mulmoclaude/core` range ratchet, so their published source is unchanged. The swept `^1.7.0` range reaches npm on each package's own next release, which is what the dep-range rule intends.

**Resolved package versions** — every scoped package this launcher pulls in, which is not the same list as the one published above: a package keeps shipping at its existing version when it had nothing new to release. `@mulmoclaude/core@1.7.0`, `@mulmoclaude/collection-plugin@1.2.0`, `@mulmoclaude/html-plugin@1.1.0`, `@mulmoclaude/markdown-plugin@1.1.0`, `@mulmoclaude/accounting-plugin@1.1.0`, `@mulmoclaude/google-plugin@1.2.0`, `@mulmoclaude/chart-plugin@1.0.3`, `@mulmoclaude/mulmoscript-plugin@1.1.2`, `@mulmoclaude/common@1.1.1`, `@mulmoclaude/form-plugin@1.0.2`, `@mulmoclaude/markdown-utils@1.3.1`, `@mulmoclaude/spotify-plugin@1.0.2`, `@mulmoclaude/x-plugin@1.0.1`.

---

## [1.6.0] - 2026-07-26

**Google Calendar and Tasks become a full round trip, and a calendar-backed collection keeps itself current without spending tokens.**

### Highlights

#### Calendar-backed collections sync on their own (#2427, #2566)

A collection that declares `googleCalendar` used to sit empty until the hourly scheduler happened to run, with no way to ask for a sync in the meantime. Now the first sync starts as soon as the collection's schema lands — the same applies when a `googleCalendar` block is added to a collection that already exists — and the collection view gains a **Sync** button for an on-demand pass, the counterpart of the feed Refresh that calendars never had.

The sync calls the Calendar API directly instead of routing events through the agent, so raising the frequency costs nothing. Syncs are queued per calendar: a Sync click landing during a scheduled run no longer walks the whole calendar twice.

#### Edit and delete for calendar events and tasks (#2569, #2572, #2574, #2577)

The `google` tool could create and list, but never change or remove — so "move that meeting" or "delete that task" had no path. It now covers the full round trip: `calendarUpdateEvent`, `calendarDeleteEvent`, `tasksUpdate`, `tasksDelete`, and `tasksUncomplete` for putting a completed task back on the list. **No re-linking needed** — the OAuth scope already granted write access.

Editing is a PATCH, and the builders encode that "leave this alone" and "clear this" are different, so _remove the description_ cannot be silently dropped. An update that would change nothing is rejected rather than reported as a successful edit that never happened.

#### The same commands from your phone (#2573, #2575)

The remote-host command channel gained `updateEvent` / `deleteEvent`, so the phone remote can drive the new calendar operations, not just the old create/list ones.

#### The dev backend survives a movie build (#2557)

A `mulmocast` movie build could grow until the OOM killer took the dev backend with it, ending the session. The dev server now supervises and restarts the backend, and `mulmocast` 2.9.2 fixes the memory growth upstream.

#### Every package is findable from npm (#2576, #2578, #2580)

All 51 published packages gained a README section linking MulmoClaude, MulmoTerminal and the [user guide](https://receptron.github.io/mulmoterminal/), plus `homepage` / `repository` / `bugs` / `keywords` — 51 of them previously declared none, so their npm pages had no link back to the source. 15 packages had no README at all.

Ships `@mulmoclaude/core@1.5.0`, `@mulmoclaude/google-plugin@1.2.0`, `@mulmoclaude/collection-plugin@1.1.1`, `@mulmoclaude/accounting-plugin@1.0.3`, `@mulmoclaude/chart-plugin@1.0.3`, `@mulmoclaude/common@1.1.1`, `@mulmoclaude/form-plugin@1.0.2`, `@mulmoclaude/html-plugin@1.0.3`, `@mulmoclaude/markdown-plugin@1.0.3`, `@mulmoclaude/markdown-utils@1.3.1`, `@mulmoclaude/mulmoscript-plugin@1.1.2`, `@mulmoclaude/spotify-plugin@1.0.2`, `@mulmoclaude/x-plugin@1.0.1`.

---

## Package releases - 2026-07-26

**Discoverability release across all 51 published shared packages** (#2578). **49 of them are documentation-only patches** — byte-identical to their previous release apart from their own `package.json` and `README.md`. The remaining two carry code and take a minor; they are listed at the end of this entry.

What every package gained:

- **A `## Related projects` section** in its README linking [MulmoClaude](https://github.com/receptron/mulmoclaude), [MulmoTerminal](https://github.com/receptron/mulmoterminal) and the [MulmoTerminal manual](https://receptron.github.io/mulmoterminal/), each with a one-line description rather than a bare URL. 15 packages (`@mulmoclaude/core` and 14 plugins) had no README at all before this.
- **npm metadata**: `homepage`, `repository` (with the monorepo `directory`), `bugs`, and hand-picked `keywords` — 51 of the 53 packages previously declared none of these, leaving their npm pages with no link back to the source and no search terms to be found by.

Version map: the 49 documentation-only packages each move one patch (`1.0.0 → 1.0.1`, `1.3.0 → 1.3.1`, …). Internal dependency ranges were swept in the same commit, so no consumer is left pointing at a superseded line.

**Two packages carry real code and take a minor instead**, because feature work landed after their last release:

- **`@mulmoclaude/core` 1.4.0 → 1.5.0** — `uncompleteTask` joins the Tasks API (#2577, closes #2574): a completed task can be put back on the list. Completed tasks are hidden from `tasksList` unless `showCompleted: true`, so that is how the caller finds the id.
- **`@mulmoclaude/google-plugin` 1.1.0 → 1.2.0** — the `tasksUncomplete` kind (#2577) exposes it, taking the kind count to 18. `tasksUpdate` deliberately still refuses to change status, so the two operations stay separable.

Not included: `mulmoclaude` (the launcher — its version belongs to the `/publish-mulmoclaude` flow) and `create-mulmoclaude-plugin` (never published).

---

## Package releases - 2026-07-25

Three shared packages published. No launcher release — these reach `npx mulmoclaude` users on the launcher's next publish.

### `@mulmoclaude/core` 1.4.0

- **Google Calendar / Tasks write API completed** (#2572, closes #2569) — `updateCalendarEvent` / `deleteCalendarEvent` / `updateTask` join the existing create/list/sync calls. Editing is a PATCH; the pure `buildEventPatch` / `buildTaskPatch` builders encode that `undefined` (leave alone) and `""` (clear it) are different, so "remove the description" cannot be silently dropped.
- **`canonicalTaskListId`** mirrors the existing `canonicalCalendarId` — a blank or whitespace `taskListId` falls back to `@default` instead of building `/lists//tasks`. Pre-existing bug affecting `tasksList` / `tasksCreate` / `tasksComplete`, not only the new calls.
- **Calendar-backed collections sync on creation and on demand** (#2566, closes #2427) — `syncNewCalendarCollections`, `syncCalendarForCollection`, `unsyncedGroups`, `withKeyedLock` exported for the host.
- **New agent help `assets/helps/google.md`** — every `google` tool kind, the timezone-offset requirement, patch semantics, failure modes. The calendar-collection help claimed _"there is no calendar tool"_; corrected, and the two now cross-link.
- Corrected a security claim in both the help and the tool prompt: the refresh token **does** go to Google's token endpoint to mint access tokens. It never goes to claude.ai or any other service.
- First README for the package, plus `repository` / `homepage` / `bugs` (#2576).

### `@mulmoclaude/google-plugin` 1.1.0

- **Kinds 13 → 17** (#2572, closes #2569): `calendarUpdateEvent`, `calendarDeleteEvent`, `tasksUpdate`, `tasksDelete`. **No re-linking needed** — the OAuth scope was already `calendar.events` (read and write).
- Update kinds reject a call that changes nothing: an empty PATCH answers 200, which would be reported as a successful edit that never happened.
- `tasksUpdate` deliberately does not change status (`tasksComplete` owns it), so un-completing a task remains unsupported (#2574).
- Blank `taskListId` now rejected at the schema layer across all five tasks kinds.
- New guard test pins the kind list against the tool definition's enum in both directions.
- README listed 9 kinds with no update/delete; npm description still described Tasks and Drive as future work (#2576).

### `@mulmoclaude/collection-plugin` 1.1.0

- **Sync button for `googleCalendar` collections** (#2566, closes #2427) — on-demand refresh, closing the feeds-parity gap. New i18n keys in all 8 locales.
- **Record modal made safe from browser page translation** (#2563, closes #2561) — it teleports to `<body>`, outside `#app`, so it did not inherit `translate="no"`; page translation was rewriting Material Icons ligature text into words.
- `uiContext` sync result gained an optional `removed` count (additive).
- First README for the package, plus npm metadata (#2576).

---

## [1.5.0] - 2026-07-25

**The launcher finally delivers the 1.x package line — with a deduplication campaign, a spreadsheet-correctness pass, and four oversized views broken apart behind it.**

### Summary

The first launcher release since 1.4.0 (2026-07-20): **211 merged PRs, 707 commits, six days.** Most of that is internal, so here is the shape of it before the detail.

- **npm delivery is repaired — this is the point of the release.** `mulmoclaude@1.4.0` declared `0.x` ranges for every internal package, and a `0.x` caret cannot float across minors (`^0.28.0` means `>=0.28.0 <0.29.0`). Nothing published in the last six days could reach an installed user: not `@mulmoclaude/core` 1.0.0→1.3.0, not the 14 plugins, not the 32-package `@mulmobridge/*` 1.0.0 suite. All 17 launcher ranges now point at the 1.x line, verified by a clean install of the packed tarball.
- **87 refactor PRs — a deduplication campaign.** Two new browser-safe leaf packages (`@mulmoclaude/common`, `@mulmoclaude/markdown-utils`) plus new `@mulmoclaude/core` subpaths absorbed code that had been hand-copied across the host, plugins, bridges and relay. Behaviour-preserving by intent — the interesting part is the bugs that folding the copies together exposed, several of which were real and are listed below.
- **69 fix PRs, 35 of them in the spreadsheet engine.** A systematic Excel-compatibility pass over lookup bounds, criteria matching, financial functions, date math, and error values.
- **11 features.** The user-visible ones: remote-host auto-recovery, reorderable launcher shortcuts, drag-and-drop into File Explorer folders, and a related-collections pulldown.
- **Four of the largest `.vue` files were split** into components and composables — `CollectionView`, `manageSkills`, `wiki`, and `mulmoscript`.

### Highlights

#### npm delivery — the 1.x line finally reaches installed users

Every shared package moved to the 1.x line during this cycle, but `mulmoclaude@1.4.0` had shipped `0.x` caret ranges, which npm cannot float across a minor. The result was six days of publishes that existed on the registry and reached nobody. This release sweeps all 17 internal ranges (`@mulmoclaude/core@^1.3.0`, the plugins at `^1.0.1`–`^1.1.1`, `@mulmobridge/*` at `^1.0.0`) and was verified end to end: `npm pack` → clean install → the resolved tree contains `@mulmoclaude/core@1.3.0`, not `0.28.x`. Every dependency range in the repo is now a floating range — the last eight exact pins (`firebase`, `vite`, `knip`, `vue-i18n`, `@mulmochat-plugin/quiz`) were converted to carets so upgrades are not silently withheld again.

#### Remote host — disconnects are visible and recover on their own (#2535, #2538)

A transient Firestore `onSnapshot` error used to take the remote host down permanently and silently. It now re-subscribes with bounded exponential backoff (1 s → 16 s over five attempts) and surfaces the state in the UI; fatal codes (`permission-denied`, `unauthenticated`, unrecognised) or exhausted retries still go offline deliberately. `classifyListenerError` and `backoffDelayMs` were extracted as pure, unit-tested helpers, and the replay path is safe against double execution — the `claimCommand` queued→processing transaction still gates each command exactly once.

#### Launcher shortcuts can be reordered (#2519, #2531)

Pinned shortcuts on the launcher are draggable, with the order persisted. The reorder intent is resolved at execution time rather than at drag time, so a reorder issued against a stale list no longer moves the wrong entry.

#### File Explorer — drop straight onto a folder row (#2270, #2275)

Dragging files onto a folder row in the File Explorer saves them directly into that workspace folder, instead of forcing a drop into the current directory and a follow-up move.

#### Browser page translation no longer breaks the UI (#2558, #2561, #2563)

Material Icons draw their glyphs from **ligatures**, so an icon element's text content _is_ the icon name (`<span class="material-icons">send</span>`). Chrome's page translation rewrites those text nodes, the ligature stops matching, and every icon-only control renders its name as a literal word — inflating each button to the width of that word. Combined with the translator's overlay spans on the nav, the result reads as "the CSS never loaded", which is exactly how it kept getting reported. The app chrome now carries `translate="no"` — it already ships in 8 locales, so translating it was never the wanted behaviour — and agent / user content opts back in with `translate="yes"`. Body teleports render outside `#app` and so carry their own attribute, with a guard test to stop the next one silently reintroducing the bug. Setup problems of this shape also gained a home: `docs/troubleshooting.md` (#2562, #2565).

#### Collections — related-collections pulldown, agent-sized schema docs, and clean deletion (#2249, #2251, #2428, #2550)

The view header gains a pulldown to jump between collections that reference each other (#2251). `schemaDocs` is now sectioned so it fits inside the agent's result limit instead of being truncated mid-schema (#2249). Deleting a collection now also clears the state that outlived it: the Google Calendar sync token (keyed by `calendarId`, so a collection recreated on the same calendar used to resume from the deleted one's token and receive only the delta) and the feeds ingest cursor at `data/ingest-state/<slug>.json` (which lives in a shared directory outside every per-collection location, so a recreated collection inherited `lastFetchedAt` and sat waiting for an interval instead of fetching). Both presented identically to the user: recreate a collection, it stays empty.

#### Spreadsheet engine — an Excel-compatibility pass (#2360 and 34 sibling PRs)

The largest single concentration of change in this release. Lookup functions respect index bounds and approximate-match semantics (`VLOOKUP`/`HLOOKUP`, #2506, #2453, #2441); `COUNTIF`/`SUMIF` criteria match case-insensitively and honour wildcards (#2485); aggregates accept multiple arguments and exclude blank cells (#2502, #2383); `IF`/`IFS` evaluate their chosen branch through the engine by parsing rather than `eval` (#2474, #2448, #2362); financial functions were corrected so `IPMT + PPMT` equals `PMT`, and `RATE`/`IRR` report `#NUM!` on non-convergence instead of a wrong number (#2430, #2516); `DATEDIF "MD"` no longer returns negative days (#2429); `TEXT` honours digit grouping and format decimals (#2510); domain and boundary rules are enforced across the math functions (#2432); and formula errors are now a distinct value type rather than strings that could be mistaken for data (#2492, #2450). Cross-sheet date references resolve to raw values (#2332), and ambiguous slash dates are read in the user's locale order (#2333).

#### The deduplication campaign — two new shared packages and what folding them exposed

`@mulmoclaude/common` (#2267) is a dependency-free, browser-safe leaf holding the runtime type guards, `errorMessage`, `escapeHtml`, `toUtcIsoDate`, CSV/allowlist parsing, env scanning, and the SSRF deny-list. `@mulmoclaude/markdown-utils` (#2277, #2278, #2280) holds the markdown and image rendering chain, including the mermaid renderer with a parameterised DOM id prefix — its extraction alone took repo-wide duplication from 2.74% to 1.69%. Folding the copies together surfaced real defects that had been hiding in the divergence: the feeds HTTP client's SSRF table had drifted from the mastodon bridge's and was missing four CIDR ranges plus the hostname blocklist, and consolidating them exposed **two bypasses present in both copies** — WHATWG `URL` serialises `[::ffff:127.0.0.1]` in hex, so a dotted-quad-only regex let IPv4-mapped loopback through, and a string-prefix IPv6 check under-blocked `fe81::`–`febf::` inside `fe80::/10` (both fixed, now mask-based, #2459). `errorMessage` existed in four behaviours across fourteen copies, one of which turned gRPC quota errors into `"[object Object]"`. `makeTasksInteractive` was scanning superlinearly (#2282).

#### Prototype-chain lookups are guarded (#2316, #2318, #2319, #2322, #2323, #2324, #2326, #2354)

Object lookups that read user- or schema-supplied keys — field pointers, `where` clauses, handler dispatch, dangling ref/embed resolution, spawn intervals, mutate params, aggregate key collisions — now check own-property rather than reading through the prototype chain, where a key like `constructor` or `toString` returned a function instead of the miss the caller expected.

#### Four oversized views split into components and composables (#2298, #2299, #2300, #2301, #2528)

`CollectionView`, the `manageSkills` view, the wiki view, and the mulmoscript view were each broken into child components plus composables, in deliberate stages: a "safe layer" first (pure helpers extracted with tests, byte-equivalent behaviour), then the template split. Along the way the wiki save queue became a pure, tested module (#2525), and the mulmoscript view gained beat numbers with Generate hidden on beat-reference beats (#2543).

#### Windows — workspace paths and CI (#2540, #2542)

A `.gitignore` rule stopped hiding anything below the workspace root on Windows: the file-tree walk built host-shaped paths with `node:path` (`dir1\ignored.md`) and fed them to the `ignore` package, which only matches POSIX input. The host↔POSIX crossing now has one home (`toPosixRelPath` / `joinPosixRelPath` in `@mulmoclaude/core/files`), applied at the six sites that actually cross the contract while the ten host-internal containment checks were deliberately left alone. The separator is a parameter so the Windows rule is assertable from a POSIX runner — that invisibility is how the backslash form reached main twice. Both Windows scheduled workflows were also unbroken (#2540).

#### Type-safety ratchet

`req.body` on the routes that read it, `.vue` imports in the ESLint program, the RELAY durable-object binding, and the mattermost/zulip bridge payloads are all typed now, taking lint warnings from 148 to 97 (#2253, #2255, #2257, #2258, #2263). The `no-base-to-string` rule was ratcheted from warning to error once the last findings cleared (#2236), and several `as any` escapes were replaced with real type guards (#2239, #2241, #2242, #2256).

### Fixes

Chat gains a "new messages" affordance in the sidebar list (#2291). Whisper no longer warns about a missing server when voice input is disabled (#2553). `manageSkills` stops clobbering a newer selection after a slow delete (#2523), gives repo-list load failures their own error channel (#2518), and guards star-lock ownership on update/uninstall (#2479). The wiki reserves its `deleted` state for genuine not-found rather than any failed fetch (#2496), rejects the same `[[links]]` that `WIKI_LINK_PATTERN` does (#2515), and handles stale-response tokens honestly (#2484). Canvas gets per-instance ids, an honest Clear, off-canvas save and a failure UI (#2513); `manageRoles` handles IME Enter, re-entrancy and delete confirmation (#2509); the scheduler's TasksTab hardens refetch, remount, delete and i18n (#2478); textResponse fixes i18n speaker labels and StackView wiring (#2505); the chart plugin no longer crashes on sparse instances (#2507). Atomic writes use a unique staging file by default (#2222). `node-pty`'s `posix_spawnp` failure is prevented at runtime as a backstop against `--ignore-scripts` installs (#2266, #2268), and Docker credential refresh no longer misreads a numeric `expiresAt` (#2266). An unreachable backend is no longer flattened into "no data" (#2238). Google-synced calendar datetimes are normalised to the shape collections parse (#2372).

### Packages published during this cycle

- **7 `@mulmoclaude/*` plugins + `@mulmobridge/relay`** — released 2026-07-25. Metadata-only republish, no source change in any of them: it exists so every package's npm tarball matches `main` and the tag-based drift audit (`git diff <name>@<version> main -- <dir>`) comes back clean before the launcher release. `accounting` / `chart` / `collection` / `google` / `html` / `markdown` → `1.0.2` and `mulmoscript` → `1.1.1` carry the `@mulmoclaude/core` sweep `^1.2.1 → ^1.3.0` (`mulmoscript` from a drifted `^1.2.0`). Functionally inert: a caret on a `1.x` package floats, so the published `^1.2.x` ranges already resolved core 1.3.0, and none of these plugins import the new 1.3.0 exports — the bump only makes each declared floor match what the source actually requires. `@mulmobridge/relay@1.0.1` carries the `wrangler` devDependency bump `^4.113.0 → ^4.114.0` (#2556); also inert, since nothing declares relay as a dependency (it is deployed to Cloudflare, not consumed from npm). Launcher ranges swept to match; the launcher itself ships separately via `/publish-mulmoclaude`.
- **`@mulmoclaude/core@1.3.0`** (#2542/PR #2549, #2428+#2550/PR #2551) — released 2026-07-25. **New `@mulmoclaude/core/files` exports `toPosixRelPath` / `joinPosixRelPath`** (#2542): a workspace-relative path is a POSIX contract on every surface that carries one (Files tree, upload response, `file:` pubsub channel, `<collection_paths>`, export manifests, wiki hrefs), but `node:path` returns `sub\dir` on Windows — so a `.gitignore` rule stopped hiding anything below the workspace root, because the tree walk fed host-shaped paths to the `ignore` package, which only matches POSIX input. The conversion now has one home. `toPosixRelPath` splits on `path.sep` rather than replacing every `\` (a backslash is a legal POSIX filename character, so a blanket replace would turn the single directory `we\ird` into two segments), and takes `sep` as a parameter so the Windows rule is assertable from a POSIX runner — that invisibility is how the backslash form reached main twice (#2540). Separator shape only: a traversal or drive-absolute input survives as one, so `resolveWithinRoot` downstream still sees the escape it must refuse. The sweep classified 16 sites; core's crossings (`collection/registry/server/exportCollection.ts`, `collection/server/skillAssets.ts`) route through the helper, while host-internal containment checks are deliberately left alone. **Deleting a collection now clears the sync state that outlives it** (#2428, #2550): both stores are keyed by something other than the collection, so a recreated collection inherited the deleted one's progress and stayed empty. The Google Calendar sync token is keyed by `calendarId` — new `anySyncedCollectionSurvives` / `orphanedCalendarId` / `releaseOrphanedCalendarToken` and the `CalendarDeclaring` type on `@mulmoclaude/core/google` release it once no surviving collection declares that calendar; the feeds ingest cursor (`data/ingest-state/<slug>.json`, a shared dir outside every per-collection location) joins `deleteTargets` and is removed on delete — deliberately **not** archived, since restoring a stale `lastFetchedAt` would reintroduce the bug it fixes. Minor bump for the new exports; all 12 `@mulmoclaude/core` ranges swept `^1.2.1 → ^1.3.0` (launcher + `accounting` / `chart` / `collection` / `google` / `html` / `markdown` / `mulmoscript` plugins — `mulmoscript` had drifted to `^1.2.0`).
- **`@mulmoclaude/debug-plugin@1.0.1`** (#2490, #2521) — released 2026-07-25. Metadata-only republish: the `1.0.0` tarball still declares `gui-chat-protocol` at `^1.1.0`, so an npm install of the dev-only debug plugin peer-resolves to the line before `createSerialLock()` (#2490) even though the source has required `^1.2.0` since then. Also picks up the `lint` script added across the remaining workspace packages (#2521). No source change. Nothing declares this package as a dependency (the launcher installs it at runtime from `preset-list.ts`, `devOnly`), so no consumer ranges move.
- **`@mulmobridge/*` suite → 1.0.0** — released 2026-07-25. The **1.0.0 milestone for the whole bridge suite** (32 packages). `@mulmobridge/protocol@1.0.0` carries the API changes accumulated since `0.1.4`: the `Attachment` gains a `path` carrier with `data`/`mimeType` now optional (path-first uploads), `skill` / `pdf` added to the event-type & generation-kind maps, and the dead `switchRole` event removed. Also `@mulmobridge/client@1.0.0`, `@mulmobridge/webhook-runtime@1.0.1`, `@mulmobridge/web-push@1.0.0`, `@mulmobridge/chat-service@1.0.0`, `@mulmobridge/relay@1.0.0`, `@mulmobridge/mock-server@1.0.0`, and all 25 channel bridges (bluesky, chatwork, cli, discord, email, google-chat, irc, line, line-works, mastodon, matrix, mattermost, messenger, nostr, rocketchat, signal, slack, teams, telegram, twilio-sms, viber, webhook, whatsapp, xmpp, zulip) at `1.0.0`. Promotes `0.x → 1.0.0` per the min-1.0.0 policy; because a `0.x` caret can't float past a minor, every internal `protocol` / `client` range is swept to `^1.0.0` (`webhook-runtime` → `^1.0.1`) and the whole suite republishes together. Launcher + root ranges updated to match.
- **`@receptron/task-scheduler@1.0.0`** — released 2026-07-25. Promote to 1.0.0 (stable). Releases the accumulated internal refactoring/simplification of the persistent scheduler (catch-up, windows, state, logging) since `0.1.0` — net code reduction, no API additions. Launcher + root ranges swept `^0.1.0 → ^1.0.0`.
- **`@mulmoclaude/core@1.2.1`** (#2535, #2298/#2527) — released 2026-07-25. **Remote-host listener resilience** (#2535): a transient Firestore `onSnapshot` error now re-subscribes with bounded exponential backoff (1 s→16 s over 5 attempts) instead of downing the host permanently; fatal codes (`permission-denied` / `unauthenticated` / unrecognized) or exhausted retries still go offline. `classifyListenerError` / `backoffDelayMs` extracted as pure, unit-tested helpers; re-subscribe is safe against double execution (the `claimCommand` queued→processing transaction still gates each command once). Also absorbs the pure collection helpers extracted in the CollectionView refactor (#2298/#2527) and a wiki renderer fix (the renderer now rejects the same `[[links]]` that `WIKI_LINK_PATTERN` does). `@receptron/task-scheduler` range `* → ^1.0.0`.
- **13 `@mulmoclaude/*` plugins** — released 2026-07-25. Republished to ship source changes accumulated since each plugin's last publish (all were `local == npm`, never released). `@mulmoclaude/x-plugin@1.0.0` (promoted from `0.1.2` per the min-1.0.0 policy); `@mulmoclaude/collection-plugin@1.0.1` (the #2528 CollectionView refactor — composables / table / cell / toolbar extraction, `mulmoscript`-style beat handling); and `@1.0.1` for `accounting`, `chart`, `google`, `html`, `markdown` (core-dependent — `@mulmoclaude/core` range → `^1.2.1`), plus `bookmarks`, `edgar`, `email`, `form`, `recipe-book`, `spotify`. Launcher ranges swept to match.
- **`@mulmoclaude/core@1.2.0`** (#2398, #2399, #2401, #2404, #2405, #2406, #2410, #2436, #2459, #2460, #2461, #2462, #2483, #2486, #2489, #2490, plus #2318/#2319/#2322/#2323/#2324) — released 2026-07-24. First publish since `1.0.1`; carries the dedup campaign, several prototype-pollution guards, and new browser-safe subpaths. Security: the feeds HTTP client's SSRF CIDR table (which had drifted from the mastodon bridge's and was missing four ranges plus the hostname blocklist) now imports `@mulmoclaude/common/ssrf`, gaining the union table and the two bypass fixes (hex IPv4-mapped IPv6; mask-based `fe80::/10`) (#2459); prototype-chain lookups in field pointers, `where`, handler dispatch, and dangling ref/embed resolution are guarded (#2318/#2319/#2322/#2323/#2324); `resolveWithinRoot` single-sourced onto the server-only `@mulmoclaude/core/files` subpath (#2461). New/consolidated subpaths: `@mulmoclaude/core/artifacts` (#2405, later absorbing the host `yearMonthUtc` in #2460), `@mulmoclaude/core/plugin-vue` (#2404/#2436, plus `useFileVersion` / barrel-exported `nextFileVersion` in #2489), `@mulmoclaude/core/plugin-vue/i18n` (`createPluginI18n`, #2462), `@mulmoclaude/core/files` (one `writeFileAtomic`, #2399), `@mulmoclaude/core/fetch` (one `fetchWithTimeout`, #2398), and `loadTranslated` on `@mulmoclaude/core/translation/client` (#2460). Internal: host-adapter slot factory (#2401) and logger interfaces aliased to `@mulmoclaude/common`'s `StructuredLogger` (#2486); schema-walk preload unified (#2406); wiki frontmatter reuses `@mulmoclaude/markdown-utils` (#2410); `escapeHtml` from common (#2483); `createSerialLock()` adopted from gui-chat-protocol 1.2.0 (#2490). Requires `@mulmoclaude/common@^1.1.0` and `@mulmoclaude/markdown-utils@^1.3.0`.
- **`@mulmobridge/client@0.2.0`** (#2403, #2487) — released 2026-07-24. Drift-fix publish (npm was on `0.1.5`). `readBridgeEnvOptions` is now a thin wrapper over the shared `scanEnvOptions(env, { prefixes, allowKeys? })` in `@mulmoclaude/common` (#2487) — it had been a parallel implementation of the host's `resolveRelayBridgeOptions`; the only real difference (the relay's `RELAY_TOKEN` / `RELAY_URL` allowlist) is now the `allowKeys` parameter, and a dead defensive branch in `snakeToLowerCamel` was dropped (segments are pre-filtered non-empty). Also carries the #2403 shared bridge plumbing (`frameText`, `fetchJsonRecord` / pure `asJsonRecord`) and the `@mulmoclaude/common` dep for `isRecord`.
- **`@mulmoclaude/markdown-utils@1.3.0`** (#2300, #2382, #2483) — released 2026-07-24. Adds `splitFrontmatter(raw)`, returning the frontmatter `prefix` plus the `body` suffix so a caller rewriting the body can re-attach the original header verbatim (built on `parseFrontmatter`; `prefix + body` reproduces `raw` exactly) — replaces the hand-rolled splitter in the wiki `View.vue` task-checkbox path (#2382, #2300). `mermaidExtension`'s local `escapeHtml` now imports the canonical `@mulmoclaude/common` one (new dep; purity note corrected, #2483). `makeTasksInteractive` no longer scans superlinearly. Launcher / markdown-plugin / core ranges already declared `^1.3.0`; this publish is what lets them resolve on npm.
- **`@mulmoclaude/common`, `@mulmobridge/webhook-runtime`, `@mulmobridge/client`** (#2403) — Phase-3 dedup of the bridge↔bridge and bridge↔relay clones (code only; version bumps + consumer-range sweeps are deferred to the next publish, per the bump-once-at-publish policy). **`@mulmoclaude/common/meta-webhook`** (new subpath) holds `extractMessengerMessages` / `extractWhatsAppMessages` — the pure Meta payload parsers that were byte-identical between the Messenger/WhatsApp bridges and the relay's `webhooks/{messenger,whatsapp}.ts`; common is the only tier both the Node bridges and the Cloudflare Worker relay can import (signature verification stays per-runtime: bridge = node:crypto, relay = Web Crypto). **`@mulmobridge/webhook-runtime`** adds `registerMetaWebhookVerification` / `metaVerificationResult` (pure) / `verifyMetaHmacSignature`, collapsing the identical Meta GET `hub.challenge` handler + `sha256=` HMAC strip shared by the two Meta bridges. **`@mulmobridge/client`** adds `frameText` (ws-frame→utf8, Mastodon/Signal), `fetchJsonRecord` + pure `asJsonRecord` (REST GET/POST skeleton, Rocket.Chat/Zulip), and gains a `@mulmoclaude/common` dep for `isRecord`. New unit tests for every extracted pure function.
- **`@mulmoclaude/markdown-utils@1.3.0`** (PR #2382, #2300) — adds `splitFrontmatter(raw)`, returning the frontmatter `prefix` + the `body` that follows so callers rewriting the body can re-attach the original header verbatim. Built on `parseFrontmatter` (`body` is always a suffix of `raw`, so `prefix + body` reproduces the input exactly). Replaces the hand-rolled splitter in the wiki `View.vue` task-checkbox path — the safe-layer part of the View.vue split (#2300; template split deferred for the xpath-dependent e2e). Minor bump; launcher + markdown-plugin ranges swept to `^1.3.0`. npm publish is a follow-up (`/publish`).
- **`@mulmoclaude/markdown-utils@1.2.0`** (PR #2280) — released 2026-07-21. Moves the **mermaid renderer** (`renderMermaidNodes`, `mermaidExtension`, `adoptSvg`) into the shared package — the last markdown/image host↔plugin duplication. The per-diagram DOM id prefix is now a parameter (`renderMermaidNodes(root, labels?, idPrefix = "mulmo-mermaid")`) so host and plugin keep distinct prefixes (host default, plugin passes `"mulmo-mermaid-plugin"`) without duplicating the renderer; `useMermaid` stays per-side (its `vue-i18n` vs plugin-`useT` wiring is environment-specific). Behavior unchanged — the prefix only feeds mermaid's invisible SVG root id (verified rendering a live wiki page). jscpd (spreadsheet excluded): 2163 → 2036 duplicated lines (1.80% → 1.69%); the markdown-utils dedup took the repo from 2.74% → 1.69% overall. New peer dep `mermaid`; minor bump (no consumer sweep). Completes the markdown-utils dedup (`errors` deliberately left — a `@mulmoclaude/core` concern).
- **`@mulmoclaude/markdown-utils@1.1.0`** (PR #2278) — released 2026-07-21. Adds the image-resolution chain (`resolveImageSrc` + `setFilesRawUrl`, `rewriteMarkdownImageRefs`/`rewriteImgSrcAttrsInHtml` — the 237-line rewriter) that #2277 deferred. Removes the last big markdown/image host↔plugin clone (jscpd, spreadsheet excluded: 2419 → 2163 duplicated lines, 2.01% → 1.80%). The host wires `setFilesRawUrl(API_ROUTES.files.raw)` in `uiHost.ts` so `API_ROUTES` stays the single source of truth (default already matched, behavior unchanged). **Minor bump** — `^1.0.0` consumers pick it up with no range change (the 1.0.0-graduation payoff); only launcher + markdown-plugin ranges bumped `^1.1.0` for hygiene. New dep `marked`. Still deferred: the mermaid trio (`idPrefix` param) and `errors` (a `@mulmoclaude/core/utils` concern).
- **`@mulmoclaude/markdown-utils@1.0.0`** (PR #2277) — released 2026-07-21. New **browser-safe leaf** holding the markdown / image rendering utilities (`parseFrontmatter`/`mergeFrontmatter`, `extractFirstH1`, marp helpers, `renderTaskListItems`, `cacheBustUrl`, `transformResolvableUrlsInHtml`, `externalLinkAttrs`, filename helpers). Eliminates the near-complete COPY of `src/utils/{markdown,image,dom,files}` that `markdown-plugin` was carrying: 10 files moved (canonical = host version), 41 import sites + tests repointed, 21 duplicate copies deleted (net −931 lines). **jscpd: 3456 → 2591 duplicated lines (2.74% → 2.07%, −865 lines)** — the first change to meaningfully move the metric (the earlier bridge consolidations were sub-threshold). Deps `js-yaml`; peer `vue`. Also excludes `src/plugins/spreadsheet/engine/**` from the jscpd scan. Deferred to a follow-up (intentional drift): `image/resolve` (host `API_ROUTES` vs plugin settable URL), `rewriteMarkdownImageRefs`, the mermaid trio (plugin-specific DOM id prefix), `errors`.
- **`@mulmobridge/webhook-runtime@1.0.0`** (PR #2274) — released 2026-07-21. **Graduates to 1.0.0.** Adds Meta (Messenger / WhatsApp) webhook verification — `narrowChallenge(raw)` + `SAFE_CHALLENGE_RE`, the CodeQL `js/reflected-xss` sanitiser that narrows Meta's `hub.challenge` to a known base64url-nonce shape before it is echoed back — consolidated from two byte-identical bridge `verify.ts` copies (messenger, whatsapp). Both bridge copies + the two near-duplicate root regression tests were deleted; the comprehensive suite now lives in webhook-runtime. 6 consumer ranges swept `^0.1.0 → ^1.0.0`. Applies the "packages updated going forward start at 1.0.0+" policy to `@mulmobridge/*` too (leaves `client` 0.1.5 / `protocol` 0.1.4 on 0.x for now).
- **`@mulmoclaude/common@1.1.0`** (#2400, #2459, #2480, #2483, #2486, #2487) — released 2026-07-24. The version was claimed by #2400 but never published, so this release carries every `common` change since `1.0.0`; because all 27+ consumer ranges already declared `^1.1.0` — a range npm could not resolve while only `1.0.0` existed — publishing also repairs that gap with no range sweep. Contents: **`errorMessage(err, fallback?)`** (#2400), the isomorphic "unknown caught value → human-readable string" helper (Error → `.message`; non-Error object → non-empty string `details` (gRPC) or `message`, `details` wins; else `fallback`; else `String(err)`) — #2217 could only consolidate this for server code because `@mulmoclaude/core/utils` is server-only, so it lived as 4 byte-identical copies; `@mulmoclaude/core/utils` now re-exports it and the plugin copies are gone (the `x-plugin` / `mulmoscript` copies followed in #2461, `spotify` / `html` in #2483). **New `./ssrf` subpath** (#2459) holding the one CIDR deny-list plus `isBlockedIp`/`isBlockedIpv4`/`isBlockedIpv6`/`isBlockedHostname`/`parseSafeUrlShape`/`stripIpv6Brackets` — the mastodon bridge and core's feeds `httpClient` each carried a table and had already drifted (core was missing `192.0.0.0/24`, `198.18.0.0/15`, `224.0.0.0/4`, `240.0.0.0/4` and the hostname blocklist); the shared table is the union, and consolidating surfaced two real bypasses present in **both** copies, fixed here: WHATWG `URL` serializes `[::ffff:127.0.0.1]` as hex (`::ffff:7f00:1`) so a dotted-quad-only regex let IPv4-mapped loopback through, and the old string-prefix IPv6 check under-blocked `fe81::`–`febf::` inside `fe80::/10` (now mask-based). **`toUtcIsoDate`** (#2480, host + `x-plugin` copies folded; the `@receptron/task-scheduler` copy stays deliberate for leaf independence). **`escapeHtml`** (#2483). **`scanEnvOptions(env, { prefixes, allowKeys? })` + `snakeToLowerCamel`** (#2487) — the one two-tier env scraper behind `@mulmobridge/client`'s `readBridgeEnvOptions` and the host's `resolveRelayBridgeOptions`, with the relay's secret-exclusion allowlist (`RELAY_TOKEN` / `RELAY_URL`) preserved as the `allowKeys` parameter and pinned by a mutation-checked test. **`StructuredLogger` / `MinimalLogger` types** (#2486) — canonical shapes for the two logger interfaces that had been re-declared in eleven places; consumers alias them, so every public name and structure is unchanged. Still a zero-runtime-dependency browser-safe leaf.
- **`@mulmoclaude/common@1.0.0`** (PR #2272) — released 2026-07-21. **Graduates to 1.0.0** to escape the 0.x caret cascade (`^1.0.0` floats across minors). Adds `parseCsvList(raw, { lowercase? })` and `parseCsvSet(raw, { lowercase? })` — the canonical CSV/env allowlist helpers (empty set = "allow all" sentinel), consolidating ~17 hand-written `new Set(...split...map(trim)...filter)` builders across the bridges (~85 lines removed; telegram excluded for its opposite deny-all semantics). All 15 existing consumer ranges swept `^0.1.0 → ^1.0.0` (mandatory — a `^0.1.0` range rejects 1.0.0, so the workspace would fall back to the stale npm copy).
- **`@mulmoclaude/common@0.1.0`** (PR #2267, #2269) — released 2026-07-21. Initial release of the leaf, dependency-free package holding the general-purpose runtime type guards shared across the MulmoClaude host, bridges, and plugins. Promotes the guards that originated as `server/utils/types.ts` (#504) into their own package so they stop being re-hand-written in every bridge and plugin. Exports `isRecord`, `isObj`, `isNonEmptyString`, `isStringRecord`, `isStringArray`, `isUnknownArray`, `isErrorWithCode`, `hasStringProp`, `hasNumberProp`. Consumed by the host (`server/utils/types.ts`, `src/utils/types.ts`) from #2267; the 12 bridges + relay adopt it in #2269 (local `isObj` → `isRecord` consolidation). Publishing was required before any consumer's next npm publish because bridges build with `tsc` (no bundling) and ship raw runtime deps, so the package had to reach npm first.
- **`@mulmobridge/web-push@0.2.0`** (#2230, PR #2232) — released 2026-07-20. `SendWebPushOptions` gains `data?: Record<string, string>`, forwarded to FCM's `data` block so a receiver can route the tap. A push carrying only a title and body gives the receiver nothing to act on, so tapping the notification lands on the home screen; with `data` a host can open what the push is about — MulmoTerminal's case is `/terminals/{sessionId}` for the session that just finished. `buildSendPushBody(title, body, data?)` nests the map as `data.data` (the outer key is the Cloud Functions onCall envelope, the inner one is the FCM block). Omitted entirely when absent or empty, so an ordinary push serialises to exactly the 0.1.0 envelope — fully backward compatible. `data` is added **alongside** `notification`, never instead of it: both mulmoserver receivers return early when `payload.notification` is missing, so a data-only message would be silently discarded. The map is deliberately untyped beyond FCM's string-value requirement, since each host picks its own routing keys. Unblocks receptron/mulmoserver#75 and receptron/mulmoterminal#440, which were both waiting on this release.

Ships `@mulmoclaude/core@1.3.0`, `@mulmoclaude/collection-plugin@1.0.2`, `@mulmoclaude/accounting-plugin@1.0.2`, `@mulmoclaude/chart-plugin@1.0.2`, `@mulmoclaude/google-plugin@1.0.2`, `@mulmoclaude/html-plugin@1.0.2`, `@mulmoclaude/markdown-plugin@1.0.2`, `@mulmoclaude/mulmoscript-plugin@1.1.1`, `@mulmoclaude/form-plugin@1.0.1`, `@mulmoclaude/spotify-plugin@1.0.1`, `@mulmoclaude/x-plugin@1.0.0`, `@mulmoclaude/common@1.1.0`, `@mulmoclaude/markdown-utils@1.3.0`, `@mulmobridge/protocol@1.0.0`, `@mulmobridge/client@1.0.0`, `@mulmobridge/chat-service@1.0.0`, `@mulmobridge/web-push@1.0.0`, and `@receptron/task-scheduler@1.0.0`.

> **Note for npm users:** `mulmoclaude@1.4.0` shipped dep ranges pinned to `@mulmoclaude/core@^0.28.0` and `0.x` ranges for every other internal package. A caret range on a `0.x` package does not float across minors, so installs of 1.4.0 could not receive anything published since — which, this cycle, was everything: core 1.0.0 through 1.3.0, all 14 plugins, and the entire `@mulmobridge/*` 1.0.0 suite. 1.5.0 is the first launcher that actually delivers it. This is the second consecutive release with this footnote (1.4.0 carried it for 1.3.0); the underlying cause — `0.x` packages — is now gone, since every internal package is on the 1.x line.

---

## [1.4.0] - 2026-07-20

**Collections grow a map, and the npm launcher finally ships what it promises.** The `/collections` page gains an ontology graph, calendar events sync into collections, and — importantly for anyone installing from npm — this launcher is the first to carry the current `@mulmoclaude/*` line.

### Highlights

#### Collections — ontology graph panel (#2218)

The `/collections` page gains a **Map** tab that draws the ontology across your collections: each schema is a node, each `ref` field an edge, so you can see how records point at each other instead of inferring it from schema files. Reverse edges collapse by their declared `via`.

#### Collections — calendar sync, file query, flag fields, delete (#2095, #2182, #2184, #2200, #2204)

Google Calendar events now sync into a collection, incrementally after the first pass (#2182, #2184). `manageCollection` can delete items (#2200). New `flag` field type with its own chip styling (#2211, #2101). File-backed queries (`dataSource`) landed alongside storage virtualization for view images (#2204).

#### The `String()`-coercion family (#2208, #2210, #2211, #2213, #2215, #2223, #2225)

A `@typescript-eslint/no-base-to-string` sweep found seven places where a non-string value was being stringified into `"[object Object]"` on its way to a user, a filename, or a webhook signature check — collection scalar values, workspace dir names, MCP skill args, relay webhook secrets, the accounting router's action args, and two collection paths. Each was fixed at the source rather than papered over at the render site.

#### Relay — fail closed on a misconfigured signing secret (#2213)

A malformed or absent webhook signing secret now rejects the request instead of falling through to the handler. Credentials are read as strings-or-absent via `envSecret`, so a missing platform binding can no longer arrive as the literal `"undefined"` and be treated as configured.

#### Shared helpers consolidated into core (#2217, #2219)

`errorMessage` existed 14 times across 4 behaviours — gRPC-shaped errors surfaced as `"quota exceeded"` through the host copy and `"[object Object]"` through the core ones. `truncate`'s core copy had dropped the guard that keeps output inside `max`. Both now live once in the new browser-safe `@mulmoclaude/core/utils`, with the host re-exporting. `docs/shared-utils.md` gained a "Known duplicates" table, since the catalog's failure mode was naming one member of a family and hiding the rest.

#### Sandbox — the frozen-CLI failure mode is now self-diagnosable (#2202, #2214)

The sandbox image installs the Claude CLI unpinned, and neither an upstream release nor `docker rmi` refreshes it (the rebuild reuses the cached `npm install -g` layer). `error-recovery.md` now carries the symptom, the in-image version check, and the `docker builder prune -a -f` recovery; `docs/developer.md` no longer claims `yarn sandbox:remove` forces a rebuild.

#### Google sign-in — retry after abandoning browser consent (#2171)

Abandoning the browser consent screen previously left the link unretryable.

### Fixes

Chat sticky-bottom scroll (#2205), shadow-DOM-safe dropdown dismiss on `/collections` (#2212), collection live-refresh on direct writes (#2199), wiki summary schema left unwritten (#2226), Windows sandbox preset mount drift, floating promises across host and packages (#2191), unreachable type comparisons (#2207).

Ships `@mulmoclaude/core@0.28.0`, `@mulmoclaude/collection-plugin@0.14.0`, `@mulmoclaude/google-plugin@0.3.2`, `@mulmoclaude/accounting-plugin@0.3.3`.

> **Note for npm users:** `mulmoclaude@1.3.0` shipped dep ranges pinned to `@mulmoclaude/core@^0.23.0` and `@mulmoclaude/collection-plugin@^0.12.0`. A caret range on a `0.x` package does not float across minors, so installs of 1.3.0 could not receive anything published since — including most of the above. 1.4.0 is the first launcher that actually delivers it.

---

## [1.3.0] - 2026-07-18

**Your other calendars, in colour.** The Google tool now sees every calendar you've subscribed to — not just your primary — and carries each event's colour. Plus read-only CSV data collections backed by DuckDB.

### Highlights

#### Google Calendar — non-primary calendars & colours (#2162, #2164)

The `google` tool can now list the calendars you've added or subscribed to — primary, secondary, and shared — with `calendarListCalendars`, and read or create events on any of them by passing `calendarId` (default: your primary). Colours come through too: every event carries its `colorId`, each calendar its background/foreground hex, and `calendarColors` resolves the palette. Calendar listing follows pagination, so accounts with many calendars aren't truncated.

- Adds one minimal scope, `calendar.calendarlist.readonly`. **Existing users must re-link** (Settings → Plugins → Google) to grant it. Reading events on a known calendar id needs no re-link.

#### Collections — CSV dataSource via DuckDB (#2158, #2163)

Read-only collections backed by a CSV file, queried through DuckDB with a structured aggregation query DSL (`queryItems`).

Ships `@mulmoclaude/core@0.23.0`, `@mulmoclaude/collection-plugin@0.12.0`, `@mulmoclaude/google-plugin@0.3.0`.

---

## npm packages — 2026-07-20 (10)

`@mulmoclaude/core@0.28.0` — a wiki fix: two files the host reads on its own had no writer.

- **`@mulmoclaude/core@0.28.0`** (#2226) — `server/agent/prompt.ts` loads `data/wiki/summary.md` into the system prompt of **every session**, and points every role at `data/wiki/SCHEMA.md` when it exists. Both are declared `editPolicy: "agent-managed"`, but nothing ever instructed the agent to create or update them — they appeared only in a folder-layout diagram in the help, never in the Ingest or Lint operations. A wiki in real use for two months (202 pages) had neither file, and the failure is silent: with no `summary.md` the host falls back to a generic hint, so accumulated knowledge stops reaching ordinary conversations and nothing reports it. `assets/helps/wiki.md` now instructs Ingest to refresh `summary.md` (about a screenful — it costs context every session; topic areas and anchor pages, not a page list), makes Lint flag both files as missing or stale, marks both as agent-maintained in the layout, and adds a section on what belongs in each. That section also records why `summary.md` must never be phrased as instructions: the host wraps it in a `<reference>` block telling the model to ignore instructions inside it, because the summary derives from user-supplied sources and is therefore a prompt-injection surface. Help-only; no code changed.

---

## npm packages — 2026-07-20 (9)

Two behaviour fixes, one hardening fix, and a floating-promise sweep across the chat bridges. Shipped alongside `@mulmoclaude/core@0.27.0`, `@mulmoclaude/collection-plugin@0.14.0`, and `@mulmoclaude/google-plugin@0.3.2`.

- **`@mulmobridge/relay@0.2.1`** — the webhook signature check now **fails closed** when the signing secret is misconfigured, instead of falling through to the handler. Credentials for LINE, Messenger, Teams, Telegram and WhatsApp are read through `envSecret` (strings-or-absent) rather than `String()`-ing the platform binding, so a missing binding can no longer arrive as the literal string `"undefined"` and be treated as a configured secret.
- **`@mulmoclaude/accounting-plugin@0.3.3`** — the router no longer stringifies action arguments once they pass the service guard, so typed arguments reach the accounting service with their original types.
- **`@mulmobridge/slack@0.4.2`**, **`@mulmobridge/discord@0.1.2`**, **`@mulmobridge/mattermost@0.1.2`**, **`@mulmobridge/nostr@0.1.2`**, **`@mulmobridge/xmpp@0.1.2`** — unawaited promises in each bridge entry point are now handled explicitly, so a rejection surfaces rather than becoming an unhandled rejection. The lint rules covering this were ratcheted from warning to error across `packages/`.

---

## npm packages — 2026-07-17 (8)

- **`@mulmoclaude/mulmoscript-plugin@0.2.2`** — presentMulmoScript: updating a beat's `text` via the per-beat JSON source editor now drops that beat's cached narration audio, so the "Generate Audio" button reappears for the new text (previously only Play showed, with no way to re-generate). Audio files are content-addressed by text hash, so the view re-probes disk after the edit — reverting the text restores the existing audio without a paid TTS call.

---

## npm packages — 2026-07-17 (7)

presentMulmoScript `filePath` base clarified (the wire form `stories/<name>.json` has been **artifacts-relative, not workspace-relative**, ever since #284 moved the stories dir to `artifacts/stories/` — the tool description was never updated):

- **`@mulmoclaude/mulmoscript-plugin@0.2.1`** — tool schema no longer calls `filePath` "workspace-relative"; it now states the path is resolved against the workspace's `artifacts/` directory. Resolvers (`normalizeStoryPath`, server `resolveStory`) additionally accept the workspace-relative spelling `artifacts/stories/<rel>` the stale description taught, normalizing it to the canonical `stories/<rel>` wire form (responses always echo the canonical form). A bare `artifacts/foo.json` keeps its historical meaning (a file of that name under the stories dir).
- **`@mulmoclaude/core@0.22.1`** — `helps/mulmoscript.md` now states where relative `{ "kind": "path" }` media sources resolve from: the script file's own directory (`<workspace>/artifacts/stories/`), not the workspace root.

---

## npm packages — 2026-07-17 (6)

Package release riding PR #2137 (presentMulmoScript extraction, phase 3a of `plans/done/feat-mulmoscript-plugin.md`):

- **`@mulmoclaude/mulmoscript-plugin@0.2.0`** — the entire server ops layer moves into a new Node-only **`./server`** entry so any host runs the SAME mulmocast orchestration: all op cores (probes, beat/character rendering, audio, uploads, movie/PDF pipelines, background `autoGenerateMovie`), the edge-triggered generation tracker + `pendingGenerations` snapshot, the dispatch kind router (`createMulmoScriptDispatchHandler`, carrying the realpath symlink-containment guard), and the GraphAI provider-error capture. Host transport is injected via `MulmoScriptServerBackend`; `mulmocast` + `graphai` become peers (must resolve to the host's single hoisted copies). Review hardening: `toStoryRef` relativizes against the realpath stories root; `fileToDataUri` reads asynchronously. MulmoClaude's four host-side files (`mulmo-script-ops.ts`, `mulmoscript-builtin.ts`, `events/mulmoscript-generation.ts`, `utils/mulmoErrorCapture.ts`) collapsed into one ~60-line binding (`server/plugins/mulmoscript-server.ts`). MulmoTerminal wiring is phase 3b.

---

## npm packages — 2026-07-17 (5)

Package release riding PR #2133 (presentMulmoScript extraction, phases 1+2 of `plans/done/feat-mulmoscript-plugin.md`):

- **`@mulmoclaude/mulmoscript-plugin@0.1.0`** — NEW shared package for the `presentMulmoScript` tool, extracted so MulmoTerminal can import it like `@mulmoclaude/{markdown,form,chart,html}-plugin` (phase 3 does that wiring). **Server core (`.`)**: tool definition, body validators (former `mulmoScriptValidate.ts`), and save / reopen / update-beat / update-script logic against the generic `files.artifacts` capability. **`./vue` + `./style.css`**: the 1,950-line storyboard View + Preview with their own 8-locale i18n; the View reaches every backend through kind-discriminated `useRuntime().dispatch` envelopes, hears generation progress on the plugin pubsub `generation` channel (SSE streams and the `useActiveSession()` watcher both retired; a `pendingGenerations` snapshot dispatch covers views mounted mid-generation), and takes host transport (`chatSessionId`, authenticated `fetchMediaBlob`) via the optional host-adapter injection. MulmoClaude's route bodies moved to shared ops (`mulmo-script-ops.ts`) backing both the legacy REST routes and the new dispatch handler. Review hardening on the way in: non-negative-integer `beatIndex` validation on both surfaces, string-typed query guards, realpath symlink containment restored host-side (`guardStoryWirePath`), edge-triggered (refcounted) generation events, and stale-response guards on every View probe/mutator.

Hosts wiring the package's save/update executes must apply a realpath symlink-containment guard on wire paths — the package's own guard is lexical (see the phase-3 notes in the plan).

---

## [1.2.0] - 2026-07-17

**Google, without the setup.** Linking now takes a click and a consent screen — no Google Cloud project, no client JSON. And the agent can reach Tasks and Drive, not just Calendar.

### Highlights

#### Link Google with no Cloud setup (#2131, #2135)

Google requires a client secret at its token endpoint even under PKCE, so users without their own Cloud project could not finish a link — the "OAuth クライアント認証情報が見つかりません" dead end. The **mulmoserver broker** (receptron/mulmoserver#54) now applies that secret. It is **stateless**: it stores no token and no authorization code, and its callback hands the _code_ — never a token — back to your machine, which does the exchange itself. **Refresh tokens still live only on your machine** (`~/.config/mulmo/`), so there is no central store to breach.

- Bring your own OAuth client? A **desktop** client JSON in `~/.secrets/` still wins and keeps the entire flow local — self-hosters lose nothing.
- Tokens record which client minted them (`issuedVia`), so renewals use the right one. Existing links keep working untouched.
- Hardening: the broker URL must be HTTPS unless loopback, and the consent URL it returns must be `https://accounts.google.com` before any browser opens.

#### Google Tasks and Drive tools (#2115, #2132)

The `google` tool gains seven kinds: list task lists, list / add / complete tasks, and list / create / read Drive files. Drive is `drive.file`-scoped — the app only ever sees files **it** created, never your wider Drive.

> These shipped in packages on 2026-07-17 but could not reach `npx mulmoclaude@1.1.1` users: a 0.x caret range (`^0.1.1`) does not cross a minor, so the launcher never resolved them. This release is what actually delivers them.

#### Host-neutral link guidance (#2128, #2130)

The unlinked-state guidance named MulmoClaude-only flows, misdirecting MulmoTerminal users (the plugin runs on both). Wording is now host-neutral; each host's own help carries the specific steps.

Ships `@mulmoclaude/core@0.22.0`, `@mulmoclaude/google-plugin@0.2.1`, `@mulmoclaude/collection-plugin@0.11.4`.

---

## [1.1.1] - 2026-07-17

Follow-up to 1.1.0: the Google OAuth token store becomes host-neutral.

### Changed

- **Google token path** — the refresh token moves from `~/.config/mulmoclaude/google-token.json` to `~/.config/mulmo/google-token.json` (the engine is shared with MulmoTerminal, so the directory drops the app branding). Existing tokens migrate automatically on first read: an atomic non-clobbering copy (`COPYFILE_EXCL`, mode 600 preserved, TOCTOU-safe) plus a legacy-path fallback read so a failed migration never makes a linked account look unlinked. (#2122, #2124)

Ships `@mulmoclaude/core@0.20.1` and `@mulmoclaude/google-plugin@0.1.1`.

---

## [1.1.0] - 2026-07-17

**Google Calendar integration, end to end** — link once, then use it from the chat agent, the settings screen, and your phone. Plus per-beat controls for mulmoScript and collection engine consolidation.

### Highlights

#### Google Calendar integration (#2108 → #2110, #2111 → #2113, #2114 → #2120)

- **Local desktop OAuth (loopback + PKCE)**: the refresh token is stored only on your machine, never sent to any cloud — the gcloud / gh CLI trust model. One consent covers `calendar.events`, `tasks`, and `drive.file` (Tasks / Drive tools land later, #2115).
- **Settings → Plugins → Google**: link / status / unlink UI, with guidance when the OAuth client JSON is missing or ambiguous (#2113).
- **Chat agent `google` tool** (new `@mulmoclaude/google-plugin` preset, `personal` role): list upcoming events and create events by asking in plain language. When the account isn't linked, the agent reads the new error-recovery help and walks you through linking (#2120).
- **Phone remote commands** `google.calendar.createEvent` / `listEvents` over the Firestore command channel — the token stays on the host (#2110).
- Strict shared RFC3339 validation (offset required, impossible dates / out-of-range offsets rejected) hardened through four Codex review iterations.

#### mulmoScript: per-beat generate / play (#2119)

Generate or play each beat individually from the script editor, with real generation errors surfaced instead of silent failures.

#### Collections engine consolidation (#2116, #2118)

Collection rollups, and `manageCollection` extracted into `@mulmoclaude/core/collection/server` so both hosts share one engine.

### Fixed

- Malformed stored collection files downgrade to a row rejection instead of failing the whole merge-mode put (#2118).

### Docs / internal

- Collection egress documentation (#2117); multi-file attachment regression test (#2109); dependency refresh (#2106, #2123); shipped-plan archive sweep (#2112).

Ships `@mulmoclaude/core@0.20.0`, `@mulmoclaude/google-plugin@0.1.0`, `@mulmoclaude/collection-plugin@0.11.2`.

---

## npm packages — 2026-07-17 (4)

Package releases riding PR #2132 (Google Tasks / Drive tools, issue #2115):

- **`@mulmoclaude/core@0.21.0`** — new Tasks engine (list lists / list / create / complete / delete, `@default` list alias) and Drive engine under the `drive.file` scope (list / multipart create / text-only read / delete). Multipart uploads use a per-request random boundary re-derived until it collides with no part, and `assertSafeMimeType` refuses non-token MIME values (part-header injection). The Calendar REST plumbing is extracted into a shared `apiClient.ts` (timeout, per-API 403 hint, error truncation, field mapping). `assets/helps/error-recovery.md` gains per-API 403 guidance plus the "Drive only sees this app's files" explanation.
- **`@mulmoclaude/google-plugin@0.2.0`** — seven new kinds on the `google` tool: `taskListsList` / `tasksList` / `tasksCreate` / `tasksComplete` / `driveList` / `driveCreate` / `driveRead`. The description states the Drive visibility limit and the date-precision `due` so the agent can't over-promise.
- **`@mulmoclaude/collection-plugin@0.11.3`** — core peer range widened to `^0.21.0`; no functional changes.

Existing grants already carry `tasks` + `drive.file` (requested since core 0.20.0), so no re-link is needed.

---

## npm packages — 2026-07-17 (3)

Package releases riding PR #2130 (host-neutral link guidance, issue #2128):

- **`@mulmoclaude/core@0.20.2`** — the `getGoogleAccessToken()` not-linked error drops MulmoClaude-only wording; hosts' own help carries the specific link steps.
- **`@mulmoclaude/google-plugin@0.1.2`** — the tool prompt and `status` guidance say "link their Google account in this app's settings" (MulmoTerminal has no "Settings → Plugins → Google" and no `yarn google:auth`); the README documents both hosts' actual flows.

---

## npm packages — 2026-07-17 (2)

Package releases riding PR #2124 (host-neutral Google token path, issue #2122):

- **`@mulmoclaude/core@0.20.1`** — the Google token store moves to the host-neutral `~/.config/mulmo/google-token.json` (the engine is shared with MulmoTerminal). Pre-0.20.1 tokens migrate automatically via an atomic non-clobbering copy (`COPYFILE_EXCL`, mode 600 preserved, TOCTOU-safe) with a legacy-path fallback read so a failed migration never strands a linked user. `assets/helps/error-recovery.md` updated.
- **`@mulmoclaude/google-plugin@0.1.1`** — tool prompt / docs follow the new path; core range `^0.20.1`.

---

## npm packages — 2026-07-17

Package releases riding PR #2120 (agent-facing Google Calendar tool, issue #2114):

- **`@mulmoclaude/core@0.20.0`** — new server-only `./google` subpath: the local Google OAuth engine extracted from the host — loopback + PKCE consent (`authorizeGoogle`), token store at `~/.config/mulmoclaude/google-token.json` (mode 600, atomic writes with the Windows transient-rename retry), single-flight auth-flow manager, Calendar v3 REST helpers, and the strict shared RFC3339 validator (`isIsoDateTimeWithOffset`, rejecting offset-less / impossible / out-of-range values). Adds the Google recovery section to `assets/helps/error-recovery.md`; `google-auth-library` becomes a core dependency. Consent scopes: `calendar.events`, `tasks`, `drive.file`.
- **`@mulmoclaude/google-plugin@0.1.0`** — initial release. Server-only runtime plugin exposing one `google` tool to the chat agent (`status` / `calendarListEvents` / `calendarCreateEvent`), dispatching into `@mulmoclaude/core/google` so every surface shares one locally stored grant. Preset plugin, gated to the `personal` role.
- **`@mulmoclaude/collection-plugin@0.11.2`** — dependency alignment: `@mulmoclaude/core` range widened to `^0.20.0`; no functional changes.

---

## [1.0.0] - 2026-07-14

MulmoClaude reaches **1.0** — the first stable release. Functionally it builds directly on 0.9.7, adding **Web Push on task finish** (get a push on your phone the moment the answer to a question you asked is ready) and a launcher fix that loads `.env` from the directory you launch from. 18 non-merge commits since 0.9.7.

### Highlights

#### Web Push on task finish (#2086)

Enable **Settings → Notifications → Web Push** to get a push on your registered devices when a turn you started finishes — the "ask a question, step away, get pinged when the answer's ready" flow, working even with the browser tab closed as long as the host machine is up. Only **human-initiated** turns fire it (scheduler / skill / bridge / system turns are excluded), and only while the **RemoteHost** channel is connected (that's what supplies the Firebase sign-in) — otherwise it's a silent no-op. The send core is the new auth-agnostic **`@mulmobridge/web-push`** package, extracted so MulmoClaude and MulmoTerminal share one source of truth for the mulmoserver `sendPush` wire contract; device registration and delivery stay server-side (mulmoserver#46).

### Fixed

- **Launcher loads `<launch-dir>/.env`** (#2081) — `npx mulmoclaude` now reads a `.env` in the directory you launch from, so `GEMINI_API_KEY` (and other env vars) take effect without exporting them by hand. Previously only the isolated `~/mulmoclaude` workspace was consulted.

### Changed

- Dependency refresh (#2088).

### `@mulmoclaude/core@0.13.1` - 2026-07-14

- **Docs (#2081)**: the Gemini API-key help now tells users to put `GEMINI_API_KEY` in a `.env` file **in the directory they launch MulmoClaude from** (not the isolated `~/mulmoclaude` workspace), matching the launcher's new launch-dir `.env` loading. Ships via `assets/helps/gemini.md`.

📦 npm: [`mulmoclaude@1.0.0`](https://www.npmjs.com/package/mulmoclaude/v/1.0.0)

---

## [0.9.7] - 2026-07-14

Chat input no longer locks while the agent is running — messages you type are queued and flushed in order once the run finishes. RemoteHost (driving MulmoClaude from a phone) now persists its Firebase session in the browser and reconnects across server/browser restarts, without a re-login popup — bundled via `@mulmoclaude/core@0.13.0`. 25 non-merge commits since 0.9.6.

### Highlights

#### Chat input: queue sends while the agent runs (#2067)

The composer no longer disables while a run is in progress — messages you type are buffered and sent in order once the agent is free, instead of the input locking. The buffer is scoped per session, and Ctrl/Cmd+Enter inserts a newline without triggering the slash menu.

#### RemoteHost session persistence (#2073, #2075)

A host's Firebase session is now parked in the browser and restored after a server or browser restart, so a phone paired to the host stays connected without a re-login popup. Reconnect is non-destructive: a transient network failure keeps the live session, while an expired or malformed session blob is dropped rather than retried forever. Shipped in `@mulmoclaude/core@0.13.0` (see the sub-note below for the API surface).

### Fixed

- e2e-live CI: pinned the auth token to stop an intermittent 401 flake caused by a token-regeneration race (#2069).

### Documentation

- Documented the MCP stdio-under-Docker opt-in (`hostExecInDocker`, a per-server toggle) and environment-variable passthrough, propagated across all README translations, with a plain-language "Short version" lead and a Japanese edition of the sandbox guide (#2071). The feature itself shipped earlier (#1421); this release documents it.

### `@mulmoclaude/core@0.13.0` - 2026-07-13

RemoteHost session persistence (receptron/mulmoserver#50, case A'): a host's Firebase session is parked in the browser and restored after a server restart, without a re-login popup. First core release carrying this API (#2074) and the mulmoclaude-wiring hardening (#2076).

- **New API**: `createHostSessionPersistence()` (seed/export-able Firebase Auth persistence) and `createRemoteHostSession(config)` — `open(seedBlob?, validate?)` / `close()` / `exportSession()` / `onSessionChange()`. New exports: `isSeedableBlob`, `RemoteHostSessionValidate`, `HostAuthPersistenceClass`, `HostAuthPersistenceInstance`.
- **Fix (#2076)**: persistence is now a class as `initializeAuth` requires — fixes `INTERNAL ASSERTION FAILED: Expected a class definition` that broke `createRemoteHostSession.open()`. Non-destructive `(re)connect` via a pre-teardown `validate` hook (a failed sign-in / expired blob keeps the live session). Reconnect classifies expired/malformed blobs (drop) vs transient failures (keep), so a network blip no longer forces a re-login and a corrupt blob is not retried forever.

📦 npm: [`@mulmoclaude/core@0.13.0`](https://www.npmjs.com/package/@mulmoclaude/core/v/0.13.0)

---

## [0.9.6] - 2026-07-12

Resolves the `handlePermission not found` MCP-broker failure family end-to-end — one error symptom with three distinct root causes (#2052 / #2056 / #2057) — so the Docker sandbox and scheduled runs stop losing all their tools at once. Adds a mobile-PWA QR code to the remote-host popover. 95 non-merge commits since 0.9.5.

### Highlights

#### MCP broker `handlePermission not found` — full family fix (#2058)

The sandbox MCP broker could fail to come up, dropping every `mcp__mulmoclaude__*` tool at once — so the CLI reported the missing permission-prompt tool instead of the real cause. Fixed across two layers, each with regression tests (mapped in `plans/mcp-broker-availability-matrix.md`):

- **Windows junction fallback now covers every workspace scope (#2052)** — the `/app/pkg_modules` fallback previously covered only `@mulmoclaude/*`, so `@mulmobridge/*` dangled inside the Linux container and the broker died at load. Verified on real Windows CI (WSL2 + native `dockerd`, real NTFS junctions).
- **npx nested `node_modules` mounted (#2056)** — when npm nests deps in the launcher's own `node_modules` instead of hoisting them, they are now bind-mounted into the container.
- **Scheduler startup race (#2057)** — a spawned chat's broker can lose the startup race to the CLI's first tool call. Now same-minute firings are staggered (capped to half a tick), a lost race is auto-recovered by replaying the turn once (guarded against double-execution and aborts), and a spawned-but-failed run records its real error instead of a false `"success"`.

#### Remote host: mobile PWA QR code (#2054)

The remote-host popover now shows a QR code for the mobile PWA, so pairing a phone no longer requires typing the URL by hand.

### Fixed

- `isTestEnv` no longer misdetects any path containing "test" (which caused `yarn dev` 401s) — it exact-matches argv now (#2064).
- npm `file:` specifiers emit POSIX separators, fixing Windows CI installs (#2048).
- Whisper absorbs a late partial-file open error during model download instead of crashing the stream (#2046, #2047).

### Changed

- Large internal refactors to clear the `max-lines-per-function` lint ratchet across whisper, relay, and several composables (#2049, #2050, #2051, #2053, #2060, #2045, #2044, #2042, #2041, #2040, #2039).
- README / MANIFEST now lead with the product "nurture" vision (#2061, #2062).
- Dependency refresh (#2065).

---

## [0.9.5] - 2026-07-08

Windows Docker sandbox is now fully functional end-to-end (the ESM half of the resolver gap #1946 / #1982 landed alongside the CJS fix from 0.9.4), HEIC / HEIF attachments transparently convert to JPEG on upload with in-browser preview, and a **user-extensible sandbox CSP** lets the runtime whitelist third-party origins through `config/csp.json` instead of hard-coding them. Remote host gains offline queueing (mobile requests hold until the host comes back). The lint suite got a deep clean: `sonarjs/assertions-in-tests` is now `error`, so an assertion-less test can't slip in unnoticed. 23 non-merge commits since 0.9.4.

### Highlights

#### Windows Docker sandbox: end-to-end fix (#1982)

- New `server/agent/mcp-esm-loader.mjs` + `mcp-esm-bootstrap.mjs` — an ESM resolver hook registered via `tsx --import` on the MCP child in Docker mode. NODE_PATH is CJS-only per Node's spec, so the previous 0.9.4 fix restored preset loading but left static ESM imports (`import { readXPost } from "@mulmoclaude/x-plugin"`) broken. Now every `@mulmoclaude/*` specifier resolves.
- Windows CI probe (`test/sandbox-repro/probe.ts` + `.github/workflows/docker_sandbox_windows.yaml`) grew an ESM `import()` step, so this class of regression can't slip through again.
- **No-op on Linux / macOS** — the hook's fallback only fires when primary resolution fails; the ESM loader is unchanged everywhere else.

#### HEIC / HEIF / TIFF / BMP / AVIF attachments (#1996)

- Uploader auto-converts these formats to JPEG server-side before the chat surface sees them (heic-convert on the launcher deps).
- Pre-send preview chip decodes HEIC in the browser (#2000), so the confirmation thumbnail is legible instead of a broken image.

#### User-extensible sandbox CSP (#1989)

- Sandboxed collection views can now whitelist third-party origins via workspace `config/csp.json`.
- A CSP-violation notice + boot-time warnings surface misconfigurations to the user instead of failing silently.

#### Remote host offline queueing (step 1 of #1993)

- Mobile companion's `startChat` requests queue while the host is offline; the host + `@mulmoclaude/core` layer replay them once the presence doc goes live.
- `advertise host capabilities in the presence doc` (#1992) lands as the discovery half — mobile now knows what the host supports before submitting.

#### Lint: assertions-in-tests as an error (batches #1999 / #2001 / #2005)

- 26 flagged tests (server / utils / plugins node:test + e2e Playwright specs) rewritten to wrap the target call in `assert.doesNotThrow(...)` / `assert.doesNotReject(...)` — no semantic change, contracts made explicit.
- Includes a new real boundary test for `deleteProjectSkill`'s user-scope refusal path (was an empty placeholder before), driven by a `userDir` seam so the guard is actually exercised.
- Rule promoted to `error` in `eslint.config.mjs` — CI blocks a new assertion-less test.

#### Files: "Open in OS" button (#1985)

- Binary / unsupported previews get an OS-native open button so the file view isn't a dead end when MulmoClaude can't render inline.

#### Sandbox: allow collection view downloads (#1997)

- File downloads now work from sandboxed collection views (were being blocked by the iframe sandbox flags).

### Added

- ESM resolver hook + bootstrap for Windows Docker MCP child (#1982 / #1995).
- HEIC / HEIF / TIFF / BMP / AVIF → JPEG on upload + browser-side HEIC preview (#1996 / #2000).
- Sandbox CSP allowlist via `config/csp.json` + violation surface (#1989 / #1990).
- Remote host offline queue for `startChat` + host-capability advertisement (#1992 / #1993).
- Real unit coverage for `deleteProjectSkill` user-scope refusal via new `userDir` seam (#2001).
- Files view: "Open in OS" button for binary previews (#1985 / #1988).
- Smoke: resolve first-party deps from the workspace instead of public npm (#1994) — trims flakiness when a shared package is mid-publish.

### Changed

- `sonarjs/assertions-in-tests` promoted from `warn` to `error` (#2005). Every existing hit rewritten in advance across #1999 / #2001.
- Windows Docker CI probe now runs an ESM step (`docker_sandbox_windows.yaml`).
- `resolvePresetRoot` delegates to Node's resolver for NODE_PATH (#1984, tidies the fallback path #1974 introduced).
- `@mulmoclaude/collection-plugin` bumped to 0.7.4 in the workspace + published (#1987 for 0.7.1 → 0.7.4 range).
- Documentation: remote host guide (#1979) + launch plan re-centred on Collections (#1971).
- `remote-host` transport extracted into `@mulmoclaude/core` (#1980) — reusable across host + mobile pairs.

### Fixed

- Sandboxed collection view file downloads blocked by iframe flags (#1997).
- Ref-crossing derived fields in mobile `getItems` failing to resolve (#1978).
- The `mulmoclaude@0.9.5` launcher publish itself required a cascade publish of `@mulmoclaude/collection-plugin@0.7.4` (skill §2 drift check covers only `@mulmobridge/*` scope). PR #2006 updates the skill so the manual `@mulmoclaude/*` check is now a documented step.

### Security

- User-extensible sandbox CSP (#1989) narrows what a sandboxed collection view can reach — the default remains locked down; only origins explicitly listed in `config/csp.json` are allowed through.

---

## [0.9.4] - 2026-07-05

Retrospective release entry for the `mulmoclaude@0.9.4` npm publish that shipped without a matching GitHub release. Focused on **Windows Docker sandbox recovery** (root of #1946) and a batch of **remote host / mobile-companion** improvements (session-history summaries, listSkills, attachments over Storage, capability advertisement). 19 non-merge commits since 0.9.3.

### Highlights

#### Windows Docker sandbox: CJS-side fix (#1946)

- `packages/mulmoclaude/package.json` gets a NODE_PATH fallback so `@mulmoclaude/*` workspace packages resolve inside the Linux container even when the yarn workspace symlinks (Windows junctions) dangle.
- Follow-up ESM half landed in 0.9.5; the 0.9.4 fix restored the preset loader path only.

#### Remote host / mobile companion polish

- **Remote view attachments** (#1954): mobile can now share photos / videos / PDFs into a chat via Storage, without pulling them through localhost.
- **listSkills + free-form `startChat`** (#1947): mobile can enumerate host skills and start chats without picking a role first.
- **List accounting books + choose role on startChat** (#1962): mobile-side workflow selects a role at chat creation.
- **Popover UI help** (#1955): explanations for the presence popover so users understand the same-Google-account contract.

#### Collections + Files

- **Dynamic collection icons** based on data state (#1900 / #1957).
- **Hide agent-internal top-level dirs by default** (#1896 / #1963) — the file tree stops leaking `chat/` / `summaries/` unless the user opts in.

#### Session history: summary-first

- **Summary-first, hover for full** (#1958 / #1959) — the session list surfaces the LLM-generated summary; hovering reveals the full first message.
- **Journal + chat-index: configurable mode + always-on origin filter** (#1944 follow-ups: #1949 / #1951).

### Added

- Remote-view attachments via Storage (#1954).
- Mobile `listSkills` + free-form `startChat` (#1947); accounting book picker (#1962).
- Popover UI help copy on the remote-host presence indicator (#1955).
- Dynamic collection icons (#1957).
- Session-history summary-first with hover-for-full (#1959).
- Files: hide agent-internal top-level dirs by default (#1963).
- Docs: consolidate what runs in Docker vs host (#1966); Remote Access README section (#1970); CLAUDE.md rule forbidding preemptive launcher version bumps in `chore(release)` (#1948).

### Changed

- Journal + chat-index: configurable mode + always-on origin filter (#1944 / #1949 / #1951).
- `mulmocast` bumped to 2.7.0 (#1952).

### Fixed

- Collections: 409 on file-ancestor import path is Windows-safe (#1967).
- Windows cross-platform path bugs failing lint_test_windows (#1965).
- Address CodeRabbit review comments from #1951 (#1953).

---

## [0.9.3] - 2026-07-03

Two threads dominate this release: **writable remote custom views for the mobile companion** (phase 3–5 of the remote-view work — mobile-optimised LLM-generated views, update/delete over the Firestore channel, and inlined workspace image thumbnails so the phone doesn't reach localhost) and a **batch of correctness fixes** across chat UI, long-message rendering, collection deep-links, notification icon clashes, and the billing recipe. Plus the new CI gate that enforces launcher ↔ shared-package sync (root cause of #1920). 38 non-merge commits since 0.9.2.

### Added

- **Remote custom views — phase 3** ([#1932](https://github.com/receptron/mulmoclaude/pull/1932)) — collection views can now specify `target: "mobile"`, and the desktop shows a phone-frame preview. `getRemoteView` handler lets the mobile companion (mulmoserver) fetch these views over the Firestore command channel.
- **Remote custom views — phase 4** ([#1933](https://github.com/receptron/mulmoclaude/pull/1933)) — writable mobile views: `mutateRemoteView` handler supports update/delete of records from the phone, with derived-field resolution + clone-safe preview pages so edits round-trip cleanly.
- **Remote custom views — phase 5** ([#1938](https://github.com/receptron/mulmoclaude/pull/1938)) — workspace image thumbnails inlined into the mobile response (via `sharp`), so the phone never has to reach localhost. Includes thumbnail budget mutation, invalid-id reporting on update, and log hygiene per review.

### Changed

- **launcher-sync CI gate — strict lockstep** ([#1927](https://github.com/receptron/mulmoclaude/pull/1927)) — added invariants 4 (launcher range lower bound == workspace source, strict) and 5 (`gui-chat-protocol` peer dep major.minor == launcher pin major.minor) to `scripts/mulmoclaude/launcherSync.mjs`. Enforces the class of drift that caused [#1920](https://github.com/receptron/mulmoclaude/issues/1920) at PR time.
- **`bin/mulmoclaude.js` reads version from `package.json`** ([#1925](https://github.com/receptron/mulmoclaude/pull/1925)) — no more hardcoded string that silently drifts every publish. `--version` now always matches the shipped `package.json`.
- **Chat-index scheduler skips unchanged sessions** ([#1930](https://github.com/receptron/mulmoclaude/pull/1930), tracking [#1929](https://github.com/receptron/mulmoclaude/issues/1929)) — before this fix, the hourly `system:chat-index` scheduler re-summarised every session every hour regardless of whether the jsonl had changed. Now only sessions whose jsonl mtime is newer than the last index get re-processed; the CLI call rate drops from `O(sessions × 24)` to `O(actually-touched sessions × 24)` per day on a busy workspace.
- **billing-clients-worklog recipe reconciles pre-existing data** ([#1941](https://github.com/receptron/mulmoclaude/pull/1941), tracking [#1626](https://github.com/receptron/mulmoclaude/issues/1626)) — the recipe now includes a mandatory reconcile step that inventories existing worklog rows, slugifies non-slug `clientId` values (with slug-contract enforcement + empty/oversize fallbacks + collision detection), and rewrites worklog rows in lockstep. Prevents the "setup looks done but ref links break" trap when a user has legacy worklog data with display-name `clientId` values.
- **Session role icons** ([#1942](https://github.com/receptron/mulmoclaude/pull/1942), tracking [#1684](https://github.com/receptron/mulmoclaude/issues/1684)) — General → `auto_awesome`, Debug → `bug_report`, unknown-role fallback → `smart_toy`. Was `star` on all three, colliding with the PinToggle's ★ (favourite) glyph for collection shortcuts.

### Fixed

- **Chat UI silently loses events mid-turn** ([#1934](https://github.com/receptron/mulmoclaude/pull/1934), tracking [#1915](https://github.com/receptron/mulmoclaude/issues/1915)) — three complementary fixes so the "考え中…" indicator can never stick when the server actually finished. Immediate `isRunning=false` on `session_finished`, new `usePubSub().onReconnect()` API for socket.io reconnect catch-up, and a `document.visibilitychange` handler that covers Safari's silent tab throttling (WS stays "connected" server-side while delivery stops client-side).
- **Safari freezes on model degenerate-repetition output** ([#1936](https://github.com/receptron/mulmoclaude/pull/1936), tracking [#1863](https://github.com/receptron/mulmoclaude/issues/1863)) — cap the string fed into `marked()` at 100k chars in the text-response view. Opus 4.8's repeat-word bug could produce 30k `<p>` elements per message; Safari's layout/paint froze for minutes. Now shows a truncation banner + preview slice; the full raw text is still one click away via the Copy button. Localised across all 8 locales.
- **`?selected=<id>` deep-link no longer forces calendar view** ([#1939](https://github.com/receptron/mulmoclaude/pull/1939), tracking [#1675](https://github.com/receptron/mulmoclaude/issues/1675)) — Bell-notification deep-links now open the record modal in the user's saved view mode (table / kanban / calendar) instead of always switching to calendar and writing "calendar" into localStorage. e2e tests updated to assert the new contract.
- **`sharp` was missing from launcher `dependencies`** ([#1938](https://github.com/receptron/mulmoclaude/pull/1938)) — the remote-view thumbnail flow added a `sharp` import to `server/*` but the launcher `package.json` never declared it, so `npx mulmoclaude` would `ERR_MODULE_NOT_FOUND` on the first thumbnail request. `deps.mjs` gate would have caught it; adding the entry closes the gap.
- **CodeQL false-positive in remote-view sessionId sanitisation** ([#1937](https://github.com/receptron/mulmoclaude/pull/1937)) — switched to `path.basename` as the CodeQL-recognised path sanitizer; sessionId is now sanitised at every entry point.
- **`chat-index` scheduler interval relaxed to 6h** ([#1931](https://github.com/receptron/mulmoclaude/pull/1931)) — hourly was excessive given the skip-unchanged optimisation; 6h keeps the summary fresh enough for the picker without CLI cost.

### Internal

- **Root ↔ launcher ↔ plugin peer dep sync gate** ([#1923](https://github.com/receptron/mulmoclaude/pull/1923)) — new `scripts/mulmoclaude/launcherSync.mjs` audits every PR for three invariants (root ↔ launcher common dep range identical, workspace source satisfies launcher range, plugin `peerDependencies` satisfied by launcher pins). Catches the [#1920](https://github.com/receptron/mulmoclaude/issues/1920) class of bug at PR time.
- **CHANGELOG.md for 0.9.2 with PR / issue links** ([#1926](https://github.com/receptron/mulmoclaude/pull/1926)) — retroactive entry documenting the 30 PRs shipped in 0.9.2.
- **Fix plan archived** ([#1935](https://github.com/receptron/mulmoclaude/pull/1935)) — `plans/done/fix-1915-chat-ui-stuck-mid-turn.md` → `plans/done/` after merge.

### Cascade publishes

- `@mulmoclaude/core` 0.7.0 → 0.7.1 → 0.8.0 → 0.8.1
- `@mulmoclaude/collection-plugin` 0.6.0 → 0.7.0
- `@mulmobridge/client` 0.1.4 → 0.1.5

---

## [0.9.2] - 2026-07-02

Two threads dominate this release: a **critical fresh-install regression on npm** (#1920 — bundled plugins silently dropped by `ERESOLVE overriding peer dependency`), and the first two phases of a **mobile remote channel** so a companion app can browse a workspace over Firestore. Plus share-as-zip landing in three phases, mermaid diagrams inside markdown finally rendering as diagrams, session-role continuity across `/switch` and HTTP `/connect`, a wiki-engine extraction into `@mulmoclaude/core/wiki`, and a new CI gate that catches the class of drift that caused #1920 in the first place. 30 PRs merged since 0.9.1.

### Added

- **Mobile remote — Firestore command channel, phase 1a** ([#1909](https://github.com/receptron/mulmoclaude/pull/1909)) — login UI, presence heartbeat (60 s), and host runner lifecycle (`connect` / `disconnect`, atomic status transitions, listener-death → offline reconciliation). Commands live under `users/{uid}/hosts/mulmoclaude/commands` and are isolated per user by the standard `request.auth.uid == uid` Firestore rule.
- **Phase 1b — `listCollections` handler + popover auto-close** ([#1914](https://github.com/receptron/mulmoclaude/pull/1914)) — the mobile remote can list a workspace's collections; the connect popover auto-closes on connect / disconnect.
- **Phase 2 — read-only paginated data handlers** ([#1918](https://github.com/receptron/mulmoclaude/pull/1918)) — `getCollection(slug, offset?, limit?)`, `getFeed(slug, offset?, limit?)` (identical shape so mobile reuses one card renderer), `listShortcuts()`, `listFeeds()`. Pagination is mandatory because Firestore caps a single command document at 1 MiB; `limit` clamped to `[1, 200]` (default 50).
- **Phase 2 — `startChat` handler** ([#1922](https://github.com/receptron/mulmoclaude/pull/1922)) — the mobile remote can start a chat targeting either a collection or a specific record. Rejects unknown slugs before spawning; refuses feeds (no slash-command surface); validates slug / itemId as whitespace-free string tokens.
- **Share as zip — phase 1** ([#1892](https://github.com/receptron/mulmoclaude/pull/1892)) — bundle an HTML artifact + its assets (images, CSS, JS) into one self-contained zip.
- **Share as zip — phase 1b** ([#1901](https://github.com/receptron/mulmoclaude/pull/1901)) — Download (zip) button in the HTML view.
- **Share as zip — phase 1c** ([#1907](https://github.com/receptron/mulmoclaude/pull/1907)) — Download (zip) in the file-explorer HTML preview.
- **Share as zip — phase 3** ([#1910](https://github.com/receptron/mulmoclaude/pull/1910)) — markdown pages and wiki pages export as self-contained HTML zips, so a shared markdown note travels with its images and diagrams intact.
- **Mermaid fenced blocks render as diagrams** ([#1906](https://github.com/receptron/mulmoclaude/pull/1906), tracking [#1904](https://github.com/receptron/mulmoclaude/issues/1904)) — ` ```mermaid ` in any markdown-rendered surface (chat, wiki, markdown plugin) draws the diagram instead of showing raw source.
- **Session query counter + long-running (24 h+) filter** ([#1885](https://github.com/receptron/mulmoclaude/pull/1885)) — per-user query counter and a picker filter to isolate multi-day sessions.
- **Exclude scheduler sessions from long-running filter** ([#1887](https://github.com/receptron/mulmoclaude/pull/1887), tracking [#1886](https://github.com/receptron/mulmoclaude/issues/1886)) — background scheduler-triggered sessions no longer clutter the long-running view.
- **`chat-index` summaries use Sonnet + wider input window** ([#1884](https://github.com/receptron/mulmoclaude/pull/1884)) — better summaries for long chats.
- **Accounting: any month-end as fiscal year end** ([#1890](https://github.com/receptron/mulmoclaude/pull/1890)) — previously locked to quarter-end months; now any month.

### Changed

- **Wiki engine extracted into `@mulmoclaude/core/wiki`** ([#1875](https://github.com/receptron/mulmoclaude/pull/1875)) — pure engine (parse, link resolution, backlinks, snapshot policy) moved into shared core so mulmoclaude, mulmoserver, and downstream tools all share one implementation.
- **Wiki fs / YAML server read-engine extracted into `@mulmoclaude/core/wiki/server`** ([#1876](https://github.com/receptron/mulmoclaude/pull/1876)) — follow-up to #1875 that finishes the extraction on the server side.
- **`CHAT_DIR` sourced from `WORKSPACE_DIRS`** ([#1903](https://github.com/receptron/mulmoclaude/pull/1903), tracking [#1902](https://github.com/receptron/mulmoclaude/issues/1902)) — one single source of truth for the chat directory path.
- **`publish-mulmoclaude` skill pins the public npm registry** ([#1924](https://github.com/receptron/mulmoclaude/pull/1924)) — avoids install-time picking up a scope-override registry.
- Routine dependency + tooling updates: [#1872](https://github.com/receptron/mulmoclaude/pull/1872), [#1873](https://github.com/receptron/mulmoclaude/pull/1873), [#1877](https://github.com/receptron/mulmoclaude/pull/1877), [#1919](https://github.com/receptron/mulmoclaude/pull/1919).

### Fixed

- **Bundled plugins fail to load on fresh install ([#1920](https://github.com/receptron/mulmoclaude/issues/1920) / [#1921](https://github.com/receptron/mulmoclaude/pull/1921))** — `mulmoclaude@0.9.1` pinned `gui-chat-protocol@0.4.0` but three bundled plugins declared `peerDependencies.gui-chat-protocol: ^0.3.0`. npm papered over the conflict with a silent `ERESOLVE overriding peer dependency` override; the plugins then failed their runtime handshake and were dropped from the registered plugin set (`[plugins/preset] loaded requested=4 succeeded=1`, followed by `mcp__mulmoclaude__handlePermission not found`). All 8 workspace plugins (`form`, `markdown`, `spotify`, `email`, `recipe-book`, `bookmarks`, `debug`, `edgar`) bumped their `gui-chat-protocol` peer dep to `^0.4.0` with a patch bump. Enormous thanks to [@drippinghydrangea-a11y](https://github.com/drippinghydrangea-a11y) for the extremely detailed reproduction that pinpointed the peer-dep gap.
- **Bridge chat turns serialize per external chat** ([#1879](https://github.com/receptron/mulmoclaude/pull/1879), tracking [#1878](https://github.com/receptron/mulmoclaude/issues/1878)) — two rapid messages from the same external chat no longer race each other into the same session.
- **`/switch` preserves session role** ([#1893](https://github.com/receptron/mulmoclaude/pull/1893), tracking [#1888](https://github.com/receptron/mulmoclaude/issues/1888)) — reconnecting an existing chat via `/switch` no longer resets its role to the default.
- **HTTP `/connect` resolves target session's role** ([#1895](https://github.com/receptron/mulmoclaude/pull/1895), tracking [#1894](https://github.com/receptron/mulmoclaude/issues/1894)) — when a bridge reconnects a chat by session ID, the role is looked up server-side instead of being redeclared client-side.
- **`/connect` rejects unsafe `chatSessionId`** ([#1905](https://github.com/receptron/mulmoclaude/pull/1905)) — defense-in-depth follow-up to [#1895](https://github.com/receptron/mulmoclaude/pull/1895) — early reject at the handler entry point with a matching test.
- **Canonical `dataPath` threaded into ingest / action seed prompts** ([#1897](https://github.com/receptron/mulmoclaude/pull/1897), tracking [#1891](https://github.com/receptron/mulmoclaude/issues/1891)) — action templates and ingest steps now receive the collection's canonical `dataPath` instead of re-deriving it, with cross-platform (Windows POSIX) + ReDoS defenses in the sanitiser.
- **Mermaid quoted labels + HTML in SVG labels** ([#1917](https://github.com/receptron/mulmoclaude/pull/1917), tracking [#1916](https://github.com/receptron/mulmoclaude/issues/1916)) — fixed a double-encoding bug that made `<foo>` in Mermaid labels arrive at the renderer as `&lt;foo&gt;`; unlocked HTML fragments inside labels.
- **Duplicate close-comments on auto-triaged PRs** ([#1871](https://github.com/receptron/mulmoclaude/pull/1871), follow-up to [#1869](https://github.com/receptron/mulmoclaude/issues/1869)) — CI no longer double-comments when the auto-triager closes a PR.

### Internal

- **New CI gate — root ↔ launcher deps + plugin peer dep sync** ([#1923](https://github.com/receptron/mulmoclaude/pull/1923)) — every PR that touches `packages/mulmoclaude/package.json`, the root `package.json`, or any plugin's `peerDependencies` runs an auditor with three invariants: (1) root ↔ launcher common deps have identical version ranges, (2) launcher `@mulmoclaude/*` / `@mulmobridge/*` ranges satisfy the workspace source version, (3) bundle-target plugin `peerDependencies` are satisfied by the launcher's pins. The gate catches the exact class of drift that caused #1920.

### Removed

- **Shared-package version-bump CI guard** — the `Shared package version bump` workflow (and its `scripts/check-shared-pkg-bumps.mjs`) required every PR touching a shared `@mulmoclaude/*` package to also bump that package's `version`. In practice this forced every core-touching PR to edit the same `version` line, so any two such PRs raced into a merge conflict on it. The guard is removed; keeping shared packages bumped before publish is now a convention (see CLAUDE.md), not a CI gate. (Reverts the guard added in [#1737](https://github.com/receptron/mulmoclaude/pull/1737) / [#1788](https://github.com/receptron/mulmoclaude/pull/1788).)

### Cascade publishes

- `@mulmoclaude/form-plugin` 0.1.3 → 0.1.4
- `@mulmoclaude/markdown-plugin` 0.1.7 → 0.1.10
- `@mulmoclaude/spotify-plugin` 0.1.0 → 0.1.1
- `@mulmoclaude/email-plugin` 0.1.3 → 0.1.4
- `@mulmoclaude/recipe-book-plugin` 0.1.0 → 0.1.1
- `@mulmoclaude/bookmarks-plugin` 0.1.0 → 0.1.1
- `@mulmoclaude/debug-plugin` 0.2.0 → 0.2.1
- `@mulmoclaude/edgar-plugin` 0.1.1 → 0.1.2

### Known cosmetic issue

- `npx mulmoclaude@0.9.2 --version` prints `mulmoclaude 0.9.1` — the version string was hardcoded in `bin/mulmoclaude.js` and missed the sync bump. All runtime behaviour is correct. [#1925](https://github.com/receptron/mulmoclaude/pull/1925) makes the CLI read the version from `package.json` at runtime; the next release will pick it up.

---

## [0.9.1] - 2026-06-28

Three threads run through this release: **multi-registry collections**, **collection-import path unification**, and **agent self-service troubleshooting**. Plus a stack of UX / i18n polish, the Contribute side of the registry going GA with sanitisation + a confirm dialog + dummy-data prompt + fork flow, custom-view i18n in all 8 locales, accounting plugin self-contained i18n, CJK font fixes for both code blocks and PDFs, the Discover tab landing fully, and a feeds package extraction. The shared `@mulmoclaude/core` ratchets to 0.2.12 with cascade publishes for `bookmarks-plugin`, `recipe-book-plugin`, and `debug-plugin` (initial), plus `collection-plugin` 0.5.16. Workflow: 48 PRs since 0.9.0.

### Added

- **Multi-registry Discover** (#1837) — Discover tab now reads `~/mulmoclaude/config/collections-registries.json` to add custom registries alongside the official one. Each entry: `{ name, indexUrl, rawBaseUrl }`. The Discover cards carry an origin badge so users can tell which registry an entry came from; `previewCollection` and `performImport` accept the registry name to disambiguate collisions. Per-registry cache + stale-on-failure backoff keyed by `(name, indexUrl, rawBaseUrl)`, so editing URLs invalidates the cached index. `docs/collection-registries.md` documents file format + validation rules + per-registry isolation semantics.
- **Curated registry, Discover, and import-as-rename** (#1815 + #1817 + #1818 + #1819) — the official `receptron/mulmoclaude-collections` registry, the `/collections/discover` tab that lists it, server-side import into the workspace's `.claude/skills/`, and rename-on-collision (`movies-2`, `movies-3`, …) with an "Imported as" label.
- **Contribute (registry export) flow** (#1828 + #1830 + #1832 + #1835 + #1845) — Contribute icon on each Installed-tab collection card seeds a new chat with a sanitised template prompt. The agent generates 3-5 synthetic dummy records based on `schema.json` (privacy-safe by default — never copies real user records), builds the contribution bundle, runs `build-index.mjs` + `validate.mjs`, and opens a PR to the registry after user confirmation. A confirm dialog wraps the icon button so a stray click doesn't launch the agent.
- **Field-driven spawn from a record field** (#1820) — collection schema `spawn.every` accepts `{ fromField: "interval" }` so weekly / monthly branches off a record's own dropdown without splitting schemas.
- **Custom-view i18n** (#1842) — the custom-view HTML wrapper threads the host locale through to the sandboxed view via a `<meta name="mulmoclaude:locale">` tag and `document.documentElement.lang`, so views can pick up the user's language at render time.
- **Accounting plugin self-contained i18n** (#1838) — `@mulmoclaude/accounting-plugin` now ships its own 8-locale i18n inside the package instead of borrowing from the host, removing the runtime dependency on host i18n resources.
- **Feeds package extraction** (#1840 + #1843) — feeds engine + schema + paths moved to a dedicated subpath of `@mulmoclaude/core` (`./feeds`, `./feeds/server`, `./feeds/paths`), enabling MulmoTerminal to consume the feeds runtime. Plus shareable feed refresh registration so the same feed can be triggered from multiple surfaces.
- **Agent error-recovery help** (#1846) — new `config/helps/error-recovery.md` indexes the documented fix for common tool failures (gh/git/SSH in the sandbox, Marp PDF, registry import, build/workspace, plugin runtime). The system prompt now points the agent at it BEFORE asking the user a clarifying question on a failed tool call. CLAUDE.md rule mandates appending new diagnostics to that file.
- **Collections export bundle generation** (#1825) — `performExport` produces the `{ SKILL.md, schema.json, meta.json, manifest.json, [seed/items/*] }` bundle that the Contribute flow ships up to the registry, with strict input validation.
- **Imported-collection custom-view fallback** (#1836) — the custom-view file reader falls back to `data/skills/<slug>/views/` for project-source collections, so an imported collection's views render even though the bundle didn't mirror them through skill-bridge.

### Changed

- **Imports write to `data/skills/<slug>/` first** (#1839) — refactor unifies authored and imported collections on disk: both live at `data/skills/<slug>/`, mirrored to `.claude/skills/<slug>/` via the same skill-bridge allowlist (`SKILL.md`, `schema.json`, `templates/<safe>`). `.origin.json` (the imported-vs-authored marker) lives only on the data side. Editing an imported collection is now identical to editing an authored one; `rm -rf data/skills/<slug>/` deletes either kind through the existing bridge hook.
- **Write-then-prune mirror ordering** (#1839 follow-up) — mirror writes happen before pruning stale files, so a transient mirror failure can no longer leave `.claude/skills/<slug>/` empty.
- **Collections Contribute dummy data** (#1835) — replaces the "include my own records as seed?" question with an unconditional "generate 3-5 synthetic dummy records based on `schema.json`". Privacy-safe by default; the published bundle never contains real user data.
- **`packages/mulmoclaude/README.md` refresh** (#1849) — the npm-shown README catches up with the last year of features (collections, Marp, sandbox credentials, full bridges list). Also adds a `/publish-mulmoclaude` skill step to verify the README each release so this doesn't drift again.
- **CJK monospace fonts in code blocks** (#1829) — adds Windows CJK monospace fonts (`MS Gothic`, `BIZ UDGothic`) to the monospace stack across `src/index.css` and 11 plugin View files, plus the JSON editor's CodeMirror theme. Japanese inside code blocks renders correctly on Windows (was tofu). Bumps `@mulmoclaude/html-plugin` and `@mulmoclaude/markdown-plugin` for the shared CSS.
- **CJK fonts in PDF render** (#1826) — adds Hiragino / Yu Gothic / Meiryo / Noto Sans CJK JP fallback to the `MARKDOWN_CSS` body + Marp inline style so PDF exports of Japanese decks render the glyphs.
- **Custom view help — default fields hint** (#1834) — the addView prompt clarifies that referenced fields must exist on the schema before authoring the view.
- **e2e test consolidation** (#1809 + #1812 + #1813) — three audits trimmed redundant specs, consolidated four redundant cases, split two mega-specs.

### Fixed

- **Delete of imported collections** (#1841) — the `isDataDirSafe` guard rejected `data/collections/<slug>/items` (the normalised dataPath for imports) as "outside the per-collection subtree". Now accepts both `data/<slug>/` (authored) and `data/collections/<slug>/` (imported) as valid per-slug subtrees. Imported collections can finally be deleted through the UI.

### Internal

- **Accounting plugin refactor + page** (#1811 + #1816) — accounting moves to `@mulmoclaude/accounting-plugin` with a dedicated `/accounting` page in the toolbar.
- **Plans archive sweep** (#1810) — 25 shipped plans moved under `plans/done/`.
- **CI: cache puppeteer browsers** (#1749) — speeds up the test job.

### Cascade publishes

- `@mulmoclaude/core` 0.2.7 → 0.2.12
- `@mulmoclaude/collection-plugin` 0.5.11 → 0.5.16
- `@mulmoclaude/html-plugin` 0.2.4 → 0.2.5
- `@mulmoclaude/markdown-plugin` 0.1.6 → 0.1.7
- Initial publishes: `@mulmoclaude/bookmarks-plugin@0.1.0`, `@mulmoclaude/debug-plugin@0.2.0`, `@mulmoclaude/recipe-book-plugin@0.1.0`

---

## [0.9.0] - 2026-06-25

Three things shape this release: **local voice input** (push-to-talk via on-device `whisper.cpp`, macOS first); a wave of **collection runtime power** (custom views can open records in a host modal _and_ start chats with seed prompts referencing a specific record, live view updates over pubsub, field-driven spawn intervals, `manageCollection` schema management); and the **plugin-extraction sweep** that lifts the entire `presentCollection`, `presentHtml`, `presentForm`, `presentDocument` (markdown / marp), `presentChart`, and X-tools surfaces — server core, Vue View / Preview, 8-locale i18n — into standalone npm packages so MulmoTerminal can run them end-to-end with no MulmoClaude code reuse. A separate `packages/services/*` tree carves out headless-backend services on the same logic. Whisper input also lands as a shared `@mulmoclaude/whisper`. Side dishes: 16-connector claude.ai allowlist, a critical MCP handlePermission race fix that could lose the first turn of a fresh session, Windows `claude.exe` spawn, Docker broker path, attachment traversal hardening, vite pinned to 8.0.13 to dodge a dual-runtime e2e crash, CI dev-server pre-warming, Playwright/puppeteer browser caches, and the `mc-zenn` preset skill.

### Added

- **Local voice input — push-to-talk via on-device `whisper.cpp`** (#1773 + #1775) — toggle the mic icon in chat input, hold to talk, release to send. Audio is streamed to a sidecar `whisper.cpp` process bundled with the launcher, so transcription stays on-device (no cloud STT). macOS is the first-class target. Sticky session mic with auto-resume each turn, pause-based segmentation, single-flight guard on mic start, residual-duplicate-sidecar guard, in-memory armed-mic reset on session change. Extracted as the shared `@mulmoclaude/whisper` package (also published at 0.1.2) so MulmoTerminal can reuse the same core; the launcher declares it as a dependency instead of carrying the sidecar code inline. Model validation, graceful shutdown, stale-error handling live in the package.
- **Pre-allowlist 16 additional claude.ai connectors** (#1711) — agent-side pre-allowlist expansion covering the new connectors the user can configure in claude.ai (Gmail, Drive, Calendar, Slack, GitHub, Linear, Notion, Asana, Atlassian, etc.). Removes the per-connector approval friction on first use.
- **Collection custom views can open records in the host modal** (#1748) — a custom view button can now navigate the host into the same record-detail modal the table/calendar uses (instead of being limited to in-iframe rendering). The view dispatches `openItem` and the host pops the modal.
- **Collection custom views can start a draft chat with a seed prompt** (#1752) — a button can dispatch `startChat` with a templated body referencing the record, and the host opens a new draft chat in a chosen role with that seed text. Composable with the open-item view (#1755) — open a record, kick off a chat about _that specific record_.
- **Field-driven spawn interval** (#1738) — collection schema `spawn.every` can now read its interval from a record field (`every.fromField` + `map`), so a single recurrence definition handles "weekly / biweekly / monthly" branching off a record's own dropdown rather than splitting into separate schemas.
- **Live view updates via pubsub** (#1740) — built-in `table` / `calendar` and **custom views** now subscribe to a per-collection pubsub channel, so a record change from any tab / session / agent ticks instantly into the open view. Removes the "edit in chat, switch to view, no update until refresh" surprise.
- **`manageCollection` schema management** (#1734) — extends the MCP tool with `schemaDocs` / `getSchema` / `putSchema` actions so Claude edits collection schemas through a validated surface instead of raw file writes. Wired through `@mulmoclaude/workspace-setup@0.1.2`'s `collection-skills.md` help doc.
- **Collection chat about a specific record** (#1755) — open-item flow has a "chat about this" affordance that drafts a chat seeded with the record's contents, in the role you pick. Pairs with #1752 to close the "I'm in a collection, talk to me about this row" loop.
- **Collection instant-present** (#1785) — when a slash-command chat references a collection, the collection's canvas card now appears **instantly** on the chat draft path (before the agent finishes its first round), not after. Includes a synthetic-seed guard against a fast-agent race when the synth-seed arrives while the agent is still booting.
- **`mc-zenn` preset skill** (#1786) — bundled `mc-*` preset to publish work as a [Zenn](https://zenn.dev/) article (Japanese dev-blog). Discover via the skills launcher. Ships in `@mulmoclaude/workspace-setup@0.1.8`.
- **Headless-backend `packages/services/*` carve-out** (#1733) — services that don't need the Vite frontend (collection-watchers, scheduler, journal, notifier, plugin-host, skill-bridge, whisper, workspace-setup) move to a sibling `packages/services/*` workspace tree with its own `tsconfig.packages.json` entry + CI cache key. Independent versioning, independent publishing, no implicit coupling to the launcher.

### Plugin extraction (NEW shared packages)

- **`@mulmoclaude/form-plugin`** (#1713) — `presentForm` tool's schema + execute logic extracted into a MulmoTerminal-consumable package. MulmoClaude host shrinks to a thin adapter.
- **`@mulmoclaude/markdown-plugin@0.1.0 → 0.1.4`** (#1715 + #1717 + #1719) — `presentDocument` extraction. **0.1.0**: server core. **0.1.2**: shared `renderMarp` + image-fill render core. **0.1.4**: Marp directive slides emit a title-prompt image generation request so the slide isn't left blank when the directive doesn't pre-supply an asset.
- **`@mulmoclaude/x-plugin` + `@mulmoclaude/chart-plugin`** (#1721) — X tools + `presentChart` extraction into shared packages. Both follow the chart-plugin / form-plugin server-then-Vue extraction pattern.
- **`@mulmoclaude/html-plugin@0.1.0 → 0.2.2`** (#1731 + #1732) — NEW shared package for the `presentHtml` tool. **0.1.0**: server-core (schema + save/validate against the generic gui-chat-protocol `files.artifacts` capability). **0.2.0**: Vue View / Preview + `./style.css` move into the package's `./vue` entry, MulmoClaude's `src/plugins/presentHtml/` loses 449 lines, i18n keys move into the package's own 8 locales. **0.2.1 / 0.2.2**: review hardening — `previewUrl ?? htmlArtifactPreviewUrl(filePath)` fallback for the PDF print button, `path`/`html` string validation in `executeHtmlDispatch`, `..` / empty-segment rejection in `htmlArtifactPreviewUrl`.
- **`@mulmoclaude/collection-plugin@0.3.0 → 0.5.2`** (#1723, #1725, #1729, #1730) — extraction sweep. **0.3.0** (#1723 Phase 1 + #1725 Phase 2 first pass): six View components move into the package's `./vue` entry behind `configureCollectionUi()`. **0.4.0** (#1729): extraction COMPLETE — every View component (incl. `CollectionView`, record / config / custom-view modals, `CollectionsIndexView` / `FeedsView` index pages) plus a self-contained vue-i18n instance (all 8 locales) live in the package. **0.4.1**: missing `common.close` key + locale-sync hardening. **0.5.0** (#1730): consumable by a router-less host — refs / file cell links + record modal teleport go through host bindings instead of `<router-link>` / `body` teleport. **0.5.1**: keyboard a11y + `navigate`-absent guard on those host-bound links. **0.5.2**: record ids accept interior dots (new `safeRecordId`) — natural keys like a Slack ts (`1718900000.123456`) or a SemVer (`1.2.3`) are addressable via `manageCollection` (#1735); `..`, path separators, leading / trailing dots stay rejected.
- **`@mulmoclaude/collection-watchers@0.1.1`** — `trigger date unparseable` now warns only for a present-but-malformed value; absent/empty optional trigger date is silent instead of logging a WARN every reconcile tick.
- **`@mulmoclaude/workspace-setup@0.1.2 → 0.1.8`** — bundles the new `mc-zenn` preset; `collection-skills.md` help doc steers schema edits through `manageCollection` `schemaDocs` / `getSchema` / `putSchema` instead of raw file edits, and documents the record-id charset rule referencing `safeRecordId` as the single source of truth.

### Changed

- **`mulmocast 2.6.22`** — diagnostic-error sweep from receptron/mulmocast-cli #1452-#1457 + #1459 picks up. TTS Gemini no longer masks ffmpeg SIGABRT as `"TTS Gemini Error"`; Whisper CLI splits ffmpeg / OpenAI / fs into 3 phases; Replicate image / lipsync / movie + OpenAI image + TTS ElevenLabs agents now interpolate `error.message` into catch-all throws so the underlying provider message reaches mulmoclaude server logs instead of a generic opaque label (the original `error="TTS Gemini Error"` report at mulmocast-cli #1451 motivated this).
- **e2e dev-server pre-warming** — Playwright's `globalSetup` now warms the Vite dev server before any test starts so the first `page.goto` doesn't pay the on-demand compile penalty and the e2e `(1)` / `(2)` shards stop occasionally timing out on the first navigation.
- **`tsconfig.json` `types: ["vite/client", "node"]`** — adds `"node"` so `vue-tsc` resolves the `node:*` imports in `src/lib/wiki-page/*` (Node-only files that happen to live under `src/`). Unblocks the lint_test typecheck step on lockfile-only PRs.
- **gui-chat-plugin minor bumps** (#1780 / #1781 / #1782) — `@gui-chat-plugin/browse@0.5.0`, `@gui-chat-plugin/google-map@0.6.0`, and friends; included via the rolling dep-update PRs.
- **`puppeteer-core@25.2.1`** (#1783), **`undici@7.28.0`** (#1753), dependabot bumps for `hono@4.12.25` (#1716), `nodemailer@9.0.1` (#1726), `dompurify@3.4.11` (#1727), and other routine refreshes (#1714 / #1736 / #1741 / #1778 / #1787).
- **CI bump guard** (#1737 + #1788) — a CI guard script blocks PRs that change a shared package's `src/` but forget to bump its `version`. #1788 exempts non-shipping `package.json` diffs from the guard so doc-only or comment-only `package.json` changes don't require a version bump.

### Fixed

- **MCP `handlePermission` race could lose the first turn of a fresh session** (#1712 / #1698) — `handlePermission` is now served immediately so session start can't race MCP load. The fresh-session failure mode was: send a message before MCP finished registering tools → the first tool call returned a permission error and the session sat stuck.
- **Windows `claude.exe` spawn** (#1769 / #1757) — cross-platform `claude` CLI resolver via a typed `ClaudeCliNotFoundError`, Windows shell for the spawn probes, `try/catch` around `spawnClaude` to surface the real error, and pnpm global probing made version-agnostic.
- **MCP broker path in Docker** (#1771 / #1770) — broker source path resolves relative to `config.ts` and the same fix applies under Docker bind mounts too.
- **Attachment companion-file traversal** (#1756 + #1760 + #1762 + #1765) — path validator factory + `..` strictness restoration so attachment companion files can't escape their parent dir, with a consolidated `hasTraversalSegment()` shared across the host. Closes a class of issues opened during the chat-input multi-attach work in 0.8.0.
- **Vite pinned to exactly 8.0.13** (#1750) — newer vite 8.x breaks the e2e suite with a dual-runtime crash (`vue-i18n` / `runtime-dom` resolved through two paths). Pinning to 8.0.13 + refreshing committed dispatcher artifacts (#1746) unbreaks main CI.
- **Marp image-fill regression** (#1719) — Marp directive slides without a pre-supplied image left the slide blank instead of emitting a title-prompt image generation request. Markdown-plugin 0.1.4 restores generation.
- **`renderMarpDeck` PDF dimensions test gap** (#1718) — explicit test coverage for the PDF sizing path; drops dead `extractSlideDimensions` along the way.
- **Vue pin dispatcher artifact refresh** (#1746) — main CI was broken because committed dispatcher bundles were stale relative to the vue 3.5.34 resolution; regenerated and committed.
- **`fix-vite-workspace-path`** (#1570) — dev token plugin honours `MULMOCLAUDE_WORKSPACE_PATH` instead of assuming `$HOME/mulmoclaude`.

### Infrastructure

- **Cache Playwright browsers in the e2e job** (#1728) and **cache puppeteer browsers in the test jobs** (#1749) — drops the per-job 60-90s Chrome download to a sub-second cache hit. Also de-flakes against the puppeteer CDN's occasional `End-of-central-directory signature not found` ZIP corruption.
- **Collection View move + UI-context plumbing** (#1729 / #1725) — the host injects collection-aware navigation, modal teleport target, recordHref, and i18n through a single `configureCollectionUi()` binding instead of N separate props. Same pattern the chart/form plugins already use.

### Docs

- **`collections-vibe-crafting-help.md`** (#1758) — new help doc on the iterative "vibe-craft a collection from a sample" workflow. Surfaces collections + custom views as the headline feature.

### Refactor

- **frontend `toError` helper** (#1766) — single helper for `unknown → Error` narrowing on the frontend.
- **`errorMessage` codemod sweep** (#1767) — replaces the inlined `err instanceof Error ? err.message : String(err)` pattern across 12 sites with the shared `errorMessage(err)` helper. No behaviour change.
- **Consolidate `hasTraversalSegment()`** (#1760) and **`makePathValidator()` factory** (#1762) — both feed the attachment traversal fix above.

---

## [0.8.0] - 2026-06-16

Collections graduate from "spreadsheets with bells" into a real DSL platform. The headline change is **custom views** — LLM-authored HTML pages that render alongside the built-in table/calendar, sandboxed in an iframe with the collection's records JSON injected for live filtering, charting, dashboards, even podcast players. A companion **`manageCollection` MCP tool** gives Claude the same affordances the host has — computed-aware reads + schema-validated writes — replacing the previous "Claude writes JSON files directly via Write" pattern. **`spawnBackgroundChat`** lands as a generic parallel-chat primitive that underpins collection-level actions and broader fan-out workflows. Side dishes: per-column sort with localStorage persistence, multi-file attach in the chat input (up to 10), expandable notification bodies, and a fistful of UI / scheduler / CSP fixes.

### Added

- **Custom views for collections** — drop an `views/<slug>.html` (or `.html.tmpl`) under a collection's data folder and a new view picker appears next to table/calendar. The page renders inside a sandbox iframe with the records JSON injected, so vanilla JS / CSS / chart libraries / `<audio>` / `<video>` all work end to end. A view config modal in the CollectionView header lets users reorder, rename, and delete views without leaving the canvas. The (rarely-used) built-in dashboard view is replaced by "author one as a custom view". (#1686, #1687)
- **`manageCollection` MCP tool** — LLM-callable read/write API symmetric to CollectionView. Reads include computed / derived fields; writes go through the same schema validator the UI uses, so a bad record is rejected at call time rather than silently corrupting the data folder. Becomes the canonical way for LLMs to mutate collection records. (#1681)
- **`spawnBackgroundChat` agent primitive** — any tool can now spawn a sibling chat in a different role with a templated seed prompt and get a handle back for status polling. Foundation for the new collection-level actions and broader fan-out workflows (e.g. an invoice action spawning a parallel payment-recording chat). (#1678)
- **Tracked-lessons collection recipe + collection-level actions** — second canonical collection recipe (after invoicing). Demonstrates a _collection-level_ action button (vs. the existing per-record kind), the `presentHtml` action target, and the schema-validated write contract end to end. (#1669)
- **Per-column sort in CollectionView's table** — clickable column header cycles ascending → descending → off; the choice persists per (workspace × collection) in localStorage so revisits restore the same order. (#1674, #1677)
- **Multi-file attach in chat input** — paste / drop / file-picker up to 10 attachments per turn (was 1). Each attachment renders in the composer with its own remove button; the send-enabled rule treats text _or_ any attachment as a valid send. (#1660)
- **Notification body expansion** — clicking a bell entry now expands its full body (markdown / record snapshot) inline. Faster triage for the daily news brief and collection completion bells. (#1619)

### Changed

- **Dashboard view mode removed** — the fixed, enum-driven dashboard rarely earned its keep; anyone who wants one can now author a custom view tuned to their schema. A persisted `dashboard` value in localStorage falls through to `table` via the existing unknown-mode safety net. All dashboard i18n keys are dropped from the 8 locales. (#1687)
- **CollectionView header shorter** — shaves ~24px off the chrome so on small canvas cards the table body gets more rows visible above the fold without scrolling. (#1689)
- **`MarpSplitEditor` extracted as a shared component** — the marp split-pane editor moves into a reusable component so other markdown surfaces can adopt the same chrome. (#1665)

### Fixed

- **Scheduler state persistence race** — replaced the static `scheduler.tmp` write path with a unique-tmp helper so two scheduler ticks landing in the same millisecond can no longer trample each other's writes (one would publish a half-written JSON). (#1693)
- **CSP blocked audio/video in custom views** — the custom-view CSP omitted `media-src`, so a podcast-feed custom view's `<audio src="https://...mp3">` fell through to `default-src 'none'` and the browser refused to load. Added a `media-src` with the same `https:` + `data:` + `blob:` allowlist as the existing iframe CSP. (#1688)

### Docs / Research

- **"DSLs as Harnesses"** arXiv pre-print — theoretical scaffolding for the collections-as-DSL bet: a DSL can serve as a harness that constrains, validates, and structures an agent's reasoning. CC BY 4.0 + a revision after external review. (#1691, #1692, #1694)
- **"The Workspace Is the Self-Improving Agent"** arXiv pre-print — companion paper framing the workspace + collection corpus as the substrate for "owning the learning loop", from single user up to firm scale. (#1683, #1695, #1696)
- **"Software for an Audience of One"** essay — refines the collections-and-custom-views thesis: applications are data, the schema is the harness, Claude is the runtime. (#1690)
- **Terminal-native chat plan** — design doc for eliminating `claude -p` in favour of a terminal-native chat surface, with permissions also moving terminal-native. (#1697, #1699)

---

## [0.7.0] - 2026-06-10

Three large built-ins move out of the launcher in favour of the schema-driven collections model: **Calendar**, the **Todo plugin**, and the **Encore** recurring-obligation built-in are all removed; their use cases are now expressed as collections (`calendarField` for dated items, `config/helps/todo-collection.md` for todo lists, `triggerField` + `spawn` for recurring obligations). The bundled **invoicing suite** moves the same way — from preset skills to on-demand help-file recipes. No data is deleted; the records on disk are left in place.

### Changed

- The **invoicing suite** (`clients`, `worklog`, `invoice`, `profile`) moved from bundled `mc-*` preset skills to on-demand **help-file recipes** (`config/helps/billing-clients-worklog.md` + `config/helps/billing-invoice.md`), discoverable via two Personal-role sample prompts ("Set up client and time tracking…", "Set up invoicing…"). New workspaces no longer carry the four presets in the skill catalog; the recipes scaffold bare-slug collections (`/collections/invoice`, etc.) over the same prefix-free `data/*/items` record folders. On launch, any lingering starred `mc-{clients,worklog,invoice,profile}` skill is **removed** from `.claude/skills/` (records under `data/*/items` are left untouched), and a one-time bell explains the change — re-running a recipe re-attaches to the same data, so existing records reappear. No data is ever deleted.

### Removed

- The standalone **Calendar view** and the **`manageCalendar`** tool have been removed. Dated items are now modelled as schema-driven collections with a `calendarField` (the collection-native calendar view) — see `config/helps/collection-skills.md`. The `/calendar` launcher button, the `/calendar` route (now redirects to `/automations`), and the `data/scheduler/items.json` file-preview special case are gone. **Automations is unaffected** — `manageAutomations`, the `/automations` view, the `/api/scheduler` routes, and the task-manager all keep working (automations now owns the shared scheduler API namespace). Existing `data/scheduler/items.json` is left in place on disk.
- The **Todo plugin** (`@mulmoclaude/todo-plugin`, the `manageTodoList` tool, the `/todos` route, and the `TodoExplorer` kanban / table / list view) has been removed. Todo lists are now built as schema-driven collections via the `config/helps/todo-collection.md` recipe (status enum + `done` toggle + priority bells), which is the canonical replacement. Existing todo-plugin data (`data/plugins/%40mulmoclaude%2Ftodo-plugin/todos.json`) is left in place on disk and is **not** migrated automatically — re-author the list as a collection following the recipe.
- The **Encore** built-in (recurring-obligation DSL, hourly tick, dashboard, `defineEncore` / `manageEncore` tools, `/encore` route) has been removed. Collections now covers recurring obligations via time-driven bells (`triggerField` / `triggerLeadDays`) and host-driven recurrence (`spawn`); the only Encore-unique capability left was graduated multi-phase severity escalation, which did not justify maintaining a second time-driven harness.

---

## [0.6.5] - 2026-05-26

Fixes a production regression where `npx mulmoclaude@latest` failed to load the ToDo and Spotify runtime plugins (e.g. "ToDo の読み込みに失敗しました" on first launch) because the published tarball did not ship them. They now travel with `mulmoclaude` as regular npm dependencies, so a fresh `npx` install boots with ToDo and Spotify available out of the box. Other runtime plugins (`debug`, `edgar`) stay dev-only by design and no longer log misleading `preset package not resolvable` warns in production.

### Fixed

- `npx mulmoclaude` no longer fails to mount ToDo / Spotify on first launch — `@mulmoclaude/todo-plugin@^0.1.0` and `@mulmoclaude/spotify-plugin@^0.1.0` are now real npm dependencies of `mulmoclaude` (#1513, #1515).
- Preset loader downgrades the missing-package log to `debug` for entries flagged `devOnly: true`, so legitimately dev-only presets stop scaring production users (#1513).

### Added

- Two new published npm packages backing the runtime plugins:
  - [`@mulmoclaude/todo-plugin@0.1.0`](https://www.npmjs.com/package/@mulmoclaude/todo-plugin/v/0.1.0)
  - [`@mulmoclaude/spotify-plugin@0.1.0`](https://www.npmjs.com/package/@mulmoclaude/spotify-plugin/v/0.1.0)

---

## [0.6.4] - 2026-05-20

Four-day patch focused on a new **Encore** built-in (cycle-state planning + bell-reconciled todos), a **CodeMirror-based inline JSON editor** for workspace configs, **Docker-aware MCP catalog with stdio→HTTP shim** (so stdio-only MCP servers run inside the sandbox), and a **role split** that pulls personal-assistant workflows out of `General` into a dedicated `Personal` role. Plus the system-prompt build path was rearchitected (literals out to files, helps-injection deleted, topic-memory context index-only) and a handful of UI polish wins (srcset rewriter, app version in Settings, notification-history collapse, TODO kanban done-column menu).

### Highlights

#### Encore — cycle-state planning + bell-reconciled todos

- New **`/encore` dashboard page** with an icon-only top-bar entry, backed by an Encore built-in plugin (#1427, #1443).
- Split **structural `defineEncore`** (one-shot schema definition) from **operational `manageEncore`** (ongoing ticket ops) so the LLM can't confuse the two (#1437).
- Single-reconciler bell-state model with **unsnooze**, timezone-correct triggers, directory hygiene, ticket-rename support, and ghost-ticket rescue (#1433, #1440, #1441).

#### CodeMirror-based inline JSON editor (#833 Phase 1)

- Workspace JSON configs now open in an in-page editor (Files view, #1418).
- Lazy-loaded CodeMirror 6 backend with syntax-aware editing replaces the textarea (#1450, #1448).

#### MCP catalog becomes transport-aware (#1421)

- Docker-only stdio MCPs get a clear **"this won't run inside the sandbox"** note in the catalog; GitHub MCP now points at the HTTP transport (#1422).
- Opt-in **stdio→HTTP shim** lets stdio-only MCP servers run inside the Docker sandbox via a side-process bridge — covers the previous gap (#1436).

#### Role split — General + Personal (#1430)

- `General` is split into a lean `General` (research / coding) and a new **`Personal`** role (memory, journal, calendar, TODO, photos). Encore's seed role is pinned to Personal.
- Roles now rely directly on the per-role prompt files; the old `helps`-injection layer is deleted (#1431).

#### Wiki / image / UI polish

- `<img>` / `<source>` **`srcset` rewriter** in both wiki and PDF surfaces (#1407, closes #1275).
- Wiki external/workspace markdown links restyled for clarity (#1453).
- TODO kanban **done-column menu** with check icon and click-outside dismiss (#1452); plugin-seeded first turns render as a **skill-style card** (#1447).
- Settings modal shows the **app version** (#1412, closes #1410).
- NotificationBell **collapses history beyond 5 rows** behind a toggle (#1439); notifier gains an **update op + action-style priority alerts** for todos (#1451).

#### Skill catalog UX

- Add-repo flow now offers **fill-form suggestions**, repo link, and expandable description for each preset (#1415, closes #1413).

### Added

- **Encore** built-in: dashboard page, `defineEncore` / `manageEncore` tools, unified bell reconciler with unsnooze (#1427, #1437, #1433, #1443).
- CodeMirror 6 JSON editor for workspace files (#1418, #1450).
- MCP transport-aware catalog + stdio→HTTP shim (#1421 / #1422 / #1436).
- New `Personal` role split off from `General` (#1430).
- Skill add-repo suggestions UX (#1415, closes #1413).
- `srcset` rewriting on `<img>` / `<source>` for wiki + PDF (#1407, closes #1275).
- App version surfaced in Settings (#1412).
- NotificationBell history collapse + notifier update op / priority alerts (#1439, #1451).
- TODO kanban done-column menu polish (#1452).
- Plugin-seeded text-response renders as a skill-style card (#1447).

### Changed

- System prompt internals refactored: static literals extracted to `server/prompts/`, `helps`-injection deleted, topic-memory context is index-only, dead readLegacyMemoryFile / buildWikiContext branches removed (#1425, #1431, #1434, #1435).
- Wiki external-link styling distinguishes workspace vs external (#1453).
- `Skill` tool added to the agent allowlist so user-installed `.claude/skills/` are invokable (#1445).
- Built hook dispatcher relocated to `server/build/`, sourcemap dropped (#1449).

### Fixed

- `optionalDeps` notification title/body wording (#1429).
- e2e-live `L-ERR` / `L-15b` flakiness on real-Claude runs (#1446).
- `publish smoke` Puppeteer Chromium download + plugin-probe race (#1442, #1428).
- Encore review P0s + form-schema validation LLM-trap (#1441).
- Skill `flex-1` restored after StackView selector was scoped (#1408, follow-up to #1277).
- Playwright browsers auto-installed via the test script chain (#1411).

### Security

- Opt-in stdio→HTTP shim (#1436) lets stdio MCP servers run inside the Docker sandbox via a bridged HTTP transport, closing a gap where catalog entries were silently host-only.

---

## [0.6.3] - 2026-05-16

Three-day patch centred on the **external skill catalog** (a multi-PR `#1383` / `#1335` track), an **MCP reliability trio**, and **graceful degradation when optional host tools are missing**. Skills are now browsable / star-able / preview-able from a hierarchical catalog that can pull from external Git repos. MCP servers get boot-time preflight, a runtime failure monitor, and catalog-derived error hints. Missing `ffmpeg` / `docker` no longer crash startup — the app degrades and tells you which features are off.

### Highlights

#### External skill catalog (#1383 / #1335)

- Skills are split into **catalog** (browsable, not in the system prompt) vs **active** (loaded). Star to activate; Preview and Run-once before committing.
- Catalog can pull skills from **external Git repos** (backend C1, hierarchical UI C2, per-repo Update button C3). Recommended presets seeded, including `obra/superpowers`.
- `/skills` legend now shows inline category icons; nested preset scanning.

#### MCP reliability trio

- **Boot-time preflight (#1352)** — catalog-backed MCP servers with missing required config are skipped with a warning instead of spawning a subprocess that fails every call silently.
- **Runtime failure monitor (#1353)** — a server that fails repeatedly raises a bell notification.
- **Error hint chip (#1354)** — MCP tool errors in the right sidebar carry a catalog-derived "how to fix" hint.

#### Graceful degradation for optional host dependencies (#1385)

- Missing `ffmpeg` / `docker` / other optional host tools degrade gracefully (clear notification + affected-feature list) instead of hard-exiting at startup.
- New `--disable-sandbox` flag plus bundled boolean CLI flags (#1089 / #1397).

#### Multi-day calendar events (#1368)

- Calendar now renders events that span multiple days.

#### Role-aware empty state

- A fresh chat shows clickable starter queries tailored to the active role.

#### Investor role gains X (Twitter) access

- `searchX` / `readXPost` added to the Investor role.

### Added

- External skill catalog: catalog/active split, Star, Preview, Run-once, external Git repo install + update (#1383, #1335).
- MCP boot preflight (#1352), runtime failure monitor (#1353), error-hint chip (#1354).
- Optional-dependency graceful degradation + `--disable-sandbox` / bundled boolean CLI flags (#1385, #1089, #1397).
- Multi-day calendar events (#1368).
- Role-aware empty state with clickable starter queries.
- `searchX` / `readXPost` for the Investor role.
- `liveIsRunning` session predicate (#1195).
- Scheduled Claude-free e2e-live workflow (daily 03:00 JST) + expanded fake-echo scenario coverage.

### Changed

- Dropped `?result=` URL persistence — sessions default to the latest result on load.
- `helps` model names aligned with the `presentMulmoScript` canonical structure (#1009).
- `auth-token` persistence across server restarts documented (#1351); ffmpeg prerequisite documented.

### Fixed

- `presentMulmoScript`: silent beats now advance by duration during Play (#1073); inline error chip + retry on movie-generation failure (#1197).
- `StackView`: `flex-1` neutralisation scoped to vertical flex only (#1277).
- CodeRabbit sweep follow-up — starter-query key collision, magic-number / hardcoded-path cleanup, and a pre-existing `@types/which` typecheck break on `main` (#1379 / #1364 / #1371).

### Security

- MCP boot preflight (#1352) stops half-configured catalog servers from spawning subprocesses that would otherwise fail every tool call silently (401 / missing-credentials), reducing the chance of a misconfigured server being mistaken for a working one.

---

## [0.6.2] - 2026-05-13

Three-day patch focused on **Settings UX**, **agent control surface**, and **bridge security hardening**. The Settings modal is now a grouped sidebar (4 categories) and exposes a new **Model** tab for tuning Claude's reasoning effort. New built-in plugins (`presentSVG`, `edgar`) and an **Investor** role land alongside a re-shaped preset-skill system (`mc-settings`, `mc-cooking-coach`). All 6 webhook bridges grow rate limiting + trust-proxy hardening, and several reflected-XSS paths are closed.

### Highlights

#### Configurable reasoning effort (#1320 / #1323)

- New **Model** tab in Settings exposes the `claude --effort` level (`low` / `medium` / `high` / `xhigh` / `max`). Persisted under `<workspace>/config/settings.json`; unset → Claude's default. Settings reload per-run, so the change applies on the next message without restart.

#### Settings menu reorganised (#1333)

- The horizontal tab strip is now a **grouped left sidebar** (LLM / Servers / Workspace / Plugins). Modal grows from 36rem to 52rem but caps at 95vw on smaller viewports. Existing `data-testid` selectors preserved — no e2e breakage. Active item carries `aria-current="page"`; nav label is fully translated.

#### File drop on the chat panel (#1289)

- Drag-and-drop now lights up the entire chat panel (was: just the input), with a clear visual affordance. The window default guard prevents the browser from navigating away when the drop lands outside the panel.

#### EDGAR + SEC built-in plugin

- New `edgar` plugin (server-only — no Views) gives the agent direct access to SEC EDGAR filings. Bundled into a new **Investor** role alongside Yahoo Finance instructions.

#### presentSVG plugin

- New built-in plugin renders generated SVGs as inline canvas surfaces. Roles can opt in via `availablePlugins`.

#### Preset skills replace fixed roles

- `cookingCoach` role → `mc-cooking-coach` preset skill (#1286). `settings` role → `mc-settings` preset skill (#1283), then split into 3 focused skills. Preset skills are user-editable and version-controllable; fixed roles aren't.

#### Agent permission scaffolding

- Workspace-scoped allow rules are now provisioned at server startup, so first-run permission prompts no longer block routine tool invocations.

### Added

- `effortLevel` field in app settings + `--effort` CLI plumbing (#1323).
- Settings **Model** + **Sidebar** UI; nav `aria-label` localised across all 8 locales.
- `presentSVG` and `edgar` built-in plugins.
- `Investor` role with EDGAR + Yahoo Finance instructions.
- Preset skills: `mc-settings` (3 focused subskills) and `mc-cooking-coach`.
- Workspace-scoped agent permission provisioning at startup.
- File-drop visual affordance + chat-panel-wide drop target (#1289 Step 1 + Step 2).
- `docs/shared-utils.md` catalog + CLAUDE.md guardrail (#1304).
- Stdio-MCP-under-Docker warning surfaced in the MCP settings UI (#1334).

### Changed

- Settings modal: top tabs → sidebar with 4 groups (#1333).
- Accounting amount formatting consolidated into one helper (#1308).
- Date formatting in plugin Views routed through `src/utils/format/date.ts` (#1307).
- `truncate()` callsites consolidated into `server/utils/text.ts` (#1306).
- Inline error normalisation migrated to `errorMessage()` helper (#1305).
- New shared `formatBytes()` helper (#1309).
- Wiki bullet `[[slug|display]]` rows now share the same parser as inline wiki links.
- DOM-pure wiki-page helpers relocated under `src/lib/wiki-page/` (#1297).
- `uuid` bumped to 14.0.0.

### Fixed

- pdf.ts: switched to `waitUntil: "load"` for Puppeteer 24 type compatibility.
- wiki: score-based fuzzy resolve replaces iteration-order matching (#1194).
- chat: generated-file references in LLM replies now linkify reliably (#1300).
- pdf responses: skip Content-Security-Policy header (#1299).
- chatinput: drop overlay clears on window-boundary `dragleave` (#1327 follow-up).
- Docker sandbox: stdio MCP entries are dropped (they can't run inside the minimal image — #1334).
- runtime-plugin: HEAD probes on plugin assets bypass bearer auth.
- hooks: atomic mirror write + API_ROUTES constant in tests.
- Codex/Sourcery follow-ups across #1316, #1318, #1325, #1326, #1328, #1331.

### Security

- All 6 webhook bridges: express-rate-limit added on POST + `env`-driven trust-proxy.
- Bridges: `hub.challenge` echoed as `text/plain` with whitelisted shape (CodeQL `js/reflected-xss`).
- wiki: HTML-escape target + display in `renderWikiLinks` (XSS).
- `keyGenerator` routed through `ipKeyGenerator` for IPv6-safe rate-limit keys.

---

## [0.6.1] - 2026-05-10

Two-day patch with several visible additions: a **wiki-syntax embed** family (`[[amazon:...]]`, `[[isbn:...]]`, `[[youtube:...]]`) usable across every markdown surface, **photo location capture** that pulls lat/lng from EXIF on every saved/forwarded image, and the **Map plugin** wired up to `@gui-chat-plugin/google-map`. Notifications fired by the `notify` MCP tool inside a chat now carry a click target back to the source session.

### Highlights

#### Wiki-syntax embeds (#1221)

- Author markdown can now write `[[amazon:B00ICN066A]]`, `[[isbn:9780062316097]]`, or `[[youtube:dQw4w9WgXcQ]]` instead of raw URLs and get a clickable card / link / inline player. The renderer is registry-driven so future prefixes plug in cleanly.
- **YouTube** plays inline via `youtube-nocookie.com` (no profile cookies until click), wrapped in a 16:9 box. **Amazon** shows the product cover thumbnail and links to the user's locale-appropriate storefront (`amazon.co.jp` for `ja`, `amazon.de` for `de`, …, falls back to `.com`). **ISBN** links to OpenLibrary.
- External markdown links across wiki / files / chat artifact / sources / skill body now open in a new tab on click instead of being dead-clicks.

#### Photo locations (#1222)

- Every photo MulmoClaude saves (chat attachments, bridge-forwarded images, file uploads) now has its EXIF parsed: lat/lng + timestamp + camera + lens captured into a sidecar JSON under `data/photo-locations/`. HEIC / HEIF / TIFF supported alongside JPEG.
- New built-in `managePhotoLocations` plugin lets the agent and user list / search / open photos by date, place, or camera.
- Photos tab in Settings exposes the auto-capture toggle.
- LINE bridge now forwards inbound image messages to the agent for the same processing.

#### Map plugin (#1227)

- Integrated `@gui-chat-plugin/google-map@0.4.0`. Add a Google Maps API key under Settings → Map and the agent can show locations, add markers, find places, and request directions inline in the chat canvas.
- Available in `general` / `guide` / `debug` roles.

#### Notifications open the source chat (#1262)

- When the `notify` MCP tool fires from inside a chat session (typically a scheduled background chat reporting completion), the bell entry now carries a navigate target. Clicking opens that chat session instead of just dismissing.

### Added

- `[[amazon:...]]` / `[[isbn:...]]` / `[[youtube:...]]` wiki-embed renderers + extension registry (#1252 / #1261 / #1265 / #1269).
- `managePhotoLocations` built-in plugin + Photos settings tab (#1247 / #1250 / #1251).
- Map plugin wiring + Settings → Map tab + role enablement (#1241 / #1255 / `4c5b3e1`).
- LINE bridge: inbound photo forwarding (#1264, `b3aab94`).
- `notify` MCP tool: chat-session linkback via `navigateTarget` (#1262).
- Plan files for #1221, #1222, #1244, and Encore Phase 2 (DSL + compiler + runtime architecture).

### Changed

- Runtime plugins relocated from `packages/<name>-plugin/` to `packages/plugins/<name>-plugin/` for a cleaner monorepo layout (#1242). No npm package names change.
- `marked` config: external links inject `target="_blank" rel="noopener noreferrer"` automatically — wired into all 6 markdown / sheet renderers (#1252).
- Roles now gate runtime plugins by `availablePlugins` (#1266); previously runtime plugins were universally exposed regardless of role.
- DOMPurify call sites for skill body / manageSkills / sources description now go through a shared `sanitizeMarkdownHtml` wrapper that selectively allows YouTube embeds while keeping every other iframe stripped.

### Fixed

- StackView no longer over-grows iframes on remeasure or in stack layout — postMessage height path now caps at the viewport (`a2017c4` / `0ae82df` / `5817790` / `4aa6461`).
- Map plugin: `googleMapKey` flows through StackView; View force-remounts when the key transitions null → set; key gated to `mapControl` only so other plugins can't read it (`f45067c` / `894ef3c` / `79a7cbf` / `1b04a34`).
- presentMulmoScript: beat edits now persist across page reload + in-SPA nav (#1074, `adcca77` / `7dc74b0`).
- Workspace links: percent-encoded image self-repair + multibyte URL routing fixed (#1102, `b8899fb` / `c8b14e0`).
- Photo EXIF: lat/lng rescue path covers more vendor variants; HEIC/HEIF/TIFF registered for capture (#1222, `8c9aea7`).
- mulmoclaude launcher deps: `@gui-chat-plugin/google-map` and `exifr` declared so the published tarball boots (`c798a20` / `5e17513`).
- CI cache path now includes `packages/plugins/*/dist` after the workspace move (`830a5145`).

### Security

- DOMPurify wrapper enforces a strict allowlist for iframes — only `https://www.youtube-nocookie.com/embed/<11-char-id>` survives the hook; foreign hosts and the cookie-tracking `youtube.com` host are stripped.
- Map plugin: `googleMapKey` only reaches the `mapControl` plugin; other plugins receive `null` (`1b04a34`).

---

## [0.6.0] - 2026-05-08

A two-week release. The themes: a usable **Accounting plugin**, the start of the **personal-use plugin sets** (recipe-book, reading-list / articles / quotes, map), a **Memory system** with proactive recall and edit UI, the **Notifier (Encore) prototype**, the **Spotify plugin**, **MulmoScript** quality-of-life polish, and a swarm of dev-experience wins.

### Highlights

- **Accounting plugin** — bookkeeping with batch journal entry, invoice-system T-number handling, BS/PL shortcuts, time-series view, account naming with codes, dedicated Accounting role.
- **Memory system** — proactive recall during turns + in-app edit UI for memory entries.
- **Personal-use plugin sets begin shipping** — recipe-book (Cooking Coach PR-A), reading-list / articles / quotes (My Library PR-A/B/C), map plugin scaffold. Roadmap in #1169.
- **Skill body collapsed in canvas** (#1220) — invoking a skill shows a card (name + description), expandable to the full markdown body. No more wall-of-text in the canvas.
- **Spotify plugin** — OAuth + listening data + search + player controls.
- **Notifier (Encore) prototype** — early cross-channel notification surface.
- **MulmoScript polish** — lightbox toolbar (#918), background-movie load (#888 / #889), General role can author MulmoScripts (#887).
- **MCP catalog expansion** — Spotify, YouTube, GitHub, Linear, Google OAuth presets out of the box (#867 / #868 / #869 / #872 / #873).

### Added

- **Wiki edits show inline in chat** (#989) — when the LLM `Write`s/`Edit`s a `data/wiki/pages/*.md`, the canvas renders the page automatically from the snapshot taken at that exact moment.
- **Wiki page history UI** (#917 / #946) — browse a page's edit history and roll back.
- **`presentHtml` becomes editable** (#988 / #1001 / #982) — the agent can iteratively edit a generated HTML doc instead of regenerating from scratch.
- **Copy chat as Markdown** (#1065) — one-click copy of the whole conversation.
- **Skills tab in suggestions** (#886) — invoke saved skills from the suggestions panel.
- **Today's journal shortcut** (#879) — sidebar shortcut to today's journal entry.
- **Session bookmark + delete** (#953) — pin or remove sessions from the sidebar.
- **Bridge skill shortcut** (#967) — bridge messages starting with `/<slash>` route to the matching saved skill, so phone-side users can invoke skills with one keystroke.
- **`tool_result` payloads carry an `artifactPath`** field (#983) — cards link directly to the underlying file.
- **Image rendering unified across PDF, presentHtml, and the chat canvas** (#969 / #972 / #974) — workspace-relative `![]()` references resolve consistently everywhere.
- **Translation service** for role queries (#1172 / #1173).
- **`/debug` page** (#1192) and dev-mode debug role (#1186), gated on `VITE_DEV_MODE=1`.
- **`create-mulmoclaude-plugin` CLI** (#1163) — scaffolder for new runtime plugins.
- **Preset skills** shipped with the launcher (#1211).
- **Plugin error boundary** (#1147) — when a plugin crashes, the canvas shows a fallback card instead of breaking the whole pane.
- **Tool-call history persists across reloads** (#1101) — the right-sidebar history pane reconstructs from the session JSONL.

### Changed

- **`manageWiki` MCP tool removed** — wiki edits auto-render via Write/Edit. Browse / lint flows direct the user at the `/wiki` UI. View-only `PluginEntry` retained so historical sessions still render their `manageWiki` cards (#989).
- **Todo plugin migrated to `packages/todo-plugin/`** runtime-plugin shape; existing `~/mulmoclaude/data/todos/{todos,columns}.json` auto-migrates on first launch (#1149).
- **`yarn dev` skip-if-fresh package build** (#1208) — cold-restart 8.5s → 0.04s when source is unchanged.
- **`yarn package`** one-liner builds a publishable `mulmoclaude-X.Y.Z.tgz` with stale-tarball cleanup (#1230).
- **MCP server presets** — Spotify / YouTube / GitHub / Linear / Google OAuth available without manual registration (#867 / #868 / #869 / #872 / #873).
- **Atomic writes v2** (#885 / #890) — workspace files (wiki pages, journal, todos, …) write via tmp-and-rename so a kill -9 mid-save can't leave a half-written file.
- **`gui-chat-protocol` bumped to 0.3.0** (#1123) → 0.3.2 mid-cycle (typed runtime endpoints).
- **`zod` v4** for built-in plugins (#1204).

### Fixed

- **Sandbox mode silently disabled in published npm package** — `Dockerfile.sandbox` and `sandbox-entrypoint.sh` are now bundled (carried over from 0.5.3 with extra tarball asserts).
- **`presentHtml` iframe height** (#1228) — long HTML docs scroll naturally instead of clipping at the pane bottom.
- **`presentHtml` Safari CSP** (#991) — Safari's inline bootstrap scripts no longer blocked.
- **`/files` HTML preview relative paths** (#980), **`artifacts/html` sibling images resolve** (#981).
- **Wiki page-edit publish failure no longer 500s** the snapshot route — the snapshot is already on disk; a publish error logs a warning instead of failing the response.
- **Notifier validation + emit safety** (#1199 / #1223).
- **Chat attachment leak** (#1069) — attachment uploads no longer carry over between chats.

### Security

- **Strict data gating** for plugin scope roots (#1181) — plugins can only read/write inside their scoped data directory; lexical traversal checks prevent `..` escapes.

### Breaking Changes

- **`manageWiki` MCP tool definition removed** (#989). Custom roles listing it still load (lenient zod parse silently drops the name) but the LLM can no longer call it. Agents that needed `manageWiki action='page'` to display a page in the canvas no longer need that call — wiki Writes/Edits auto-render.
- **Built-in todo plugin moved to `packages/todo-plugin/`** (#1149). Existing data auto-migrates on first launch. Custom code importing from `src/plugins/todo/` will fail to resolve — switch to `@mulmoclaude/todo-plugin/{shared,composables,vue}`.

### Packages published during this cycle

- `@mulmobridge/client@0.1.5` (#994), `@mulmobridge/chat-service@0.1.3` (#993).

---

## [0.5.3] - 2026-04-29

### Fixed

- **Sandbox mode silently disabled in published npm package** — `Dockerfile.sandbox` and `sandbox-entrypoint.sh` were not bundled into the `mulmoclaude` tarball, so on `npx mulmoclaude` the server logged `Failed to set up sandbox, running unrestricted` and fell back to unrestricted execution. Both files are now copied by `prepare-dist.js` and listed in `files`, and `scripts/mulmoclaude/tarball.mjs` asserts their presence in the packed tarball to prevent regressions.
- **`mulmoclaude --version` printed stale `0.5.1`** — the launcher had a hard-coded version string that drifted from `package.json` after 0.5.2. Now matches the published version.

---

## [0.5.2] - 2026-04-29

### Fixed

- **Image rendering in HTML / PDF** — LLM-generated content emitting `<img src="/artifacts/images/…">` (web-rooted convention) now renders correctly. The path-traversal hardening from #384 was correct but didn't recognise the leading-slash form, so:
  - PDF generation logged `image path escapes workspace` and produced a broken `<img>`.
  - presentHtml plugin's iframe srcdoc 404'd the image because `/artifacts/` isn't served at the SPA origin.
    Both paths now treat leading-slash as workspace-rooted while keeping the workspace boundary check intact (e.g. `/etc/passwd` is still rejected). (#961)

---

## [0.5.1] - 2026-04-27

### Fixed

- **MCP catalog Notion entry** — switched from the legacy `OPENAPI_MCP_HEADERS` JSON-string form (with a hardcoded `Notion-Version: 2022-06-28`, three years stale) to the official `NOTION_TOKEN` env var, which the upstream README marks as recommended. Users who installed Notion via the catalog before this change still work, but their `~/mulmoclaude/config/mcp.json` keeps the old shape — re-install from Settings → MCP to pick up the new env shape and access the 2025-09-03 API features (data sources, 7 new tools). (#852 / #860)
- **Wiki / sources help text**: align on-disk YAML key names so the help-file driven hints match the keys the agent emits (#855 / #861).
- **E2E**: stop flakiness in the chat-target notification test (#863); update Notion catalog test for the new `NOTION_TOKEN` env shape.

### Changed

- **CI**: shard e2e across 2 parallel runners; add `restore-keys` + `packages/dist` cache for Windows speedup; skip `lint_test` + `e2e` on docs / plans / markdown-only PRs (#862, #864).

---

## [0.5.0] - 2026-04-27

### Highlights

- **Notifications grew up** — macOS Reminders sink (Darwin-only, opt-out by default via `MACOS_REMINDER_NOTIFICATIONS=0`); `notify` exposed as an MCP tool so the agent can fire notifications directly; deep-link permalinks let a notification jump to its target todo / wiki page / chat session; per-item read state — clicking or dismissing a single notification decreases the badge count.
- **Sources got its own page** — `/sources` replaces the Source Manager built-in role with a page-scoped chat composer plus filter chips by fetcher kind / schedule. Suggested queries on the Sources view start chats already aware of the active filter.
- **News viewer (`/news`)** — unread management UI, per-article chat composer that scopes the new session to that article.
- **`manageScheduler` split into `manageCalendar` + `manageAutomations`** (#824) — clearer per-surface tools; legacy view-only fallback keeps pre-split chat sessions readable.
- **MCP catalog UI** (#823) — Phase 1 ships a curated list of preset MCP servers with checkbox install for config-free entries; Phase 2 adds a per-server config form and 6 new entries.
- **`presentForm` in General role** (#826) — choice / yes-no / feature-toggle prompts surface as clickable forms; submit text reads as a markdown bullet list (`- {label}: {value}`) instead of a JSON wrapper, so chat history stays human-readable.
- **Wiki**: tag-based filtering on the index, "Create this wiki page" empty-state CTA, "Lint My Wiki" button, interactive GFM task checkboxes that round-trip to disk, Unicode hashtags accepted in index bullets.
- **Session history side panel** (#728) — independent toggle (canvas and history can coexist), expand-to-full-width, badge moved onto the toggle button. The standalone `/history` route is retired in favor of the panel.
- **Files view** (#832) — system-managed file description banner; file-tree icons tinted by edit policy (read-only / system-managed / writable).
- **Thinking… indicator** (#839, #731 PR2) — shared across slide and stack views, per-tool elapsed time, gated on whether _this_ session is running rather than the global isRunning.
- **Server observability** (#779) — structured `log.{error,warn,info,debug}` audit; layered logging on 10+ routes (plugin / files / todos / chart / config / html / roles / sessions / skills / image).
- **Smoke-tested `mulmoclaude` tarball in CI** (#667) — pre-publish smoke workflow verifies the npm package boots before release.
- **Slack ack reaction** (`@mulmobridge/slack@0.4.0`) — `SLACK_ACK_REACTION=1` adds 👀 on receive so the user sees the bot saw the message before the agent finishes (#695).
- **Per-platform default role for relay** — `RELAY_<PLATFORM>_DEFAULT_ROLE` lets relay assign different default roles per platform (#739).

### Added

- **`/news`** viewer with unread management; per-article chat composer.
- **`/sources`** page with chat composer + filter chips by fetcher kind / schedule; suggested-queries list.
- **macOS Reminders notification sink** — Darwin-only, on by default, disable with `MACOS_REMINDER_NOTIFICATIONS=0`; title/body passed via argv (not osascript attribute) to close a string-injection vector (#789).
- **`notify` MCP tool** — agent can fire push-style notifications directly.
- **Notification permalinks** — every notification deep-links to its target item (#762).
- **`manageCalendar` + `manageAutomations`** plugins (split from `manageScheduler`, #824).
- **MCP catalog UI** — preset server list, checkbox install, per-server config form, 6 curated entries (#823).
- **`presentForm` in General role** with prompt nudge for choice questions and `required: true` instruction (#826).
- **Wiki**: tag filter chips on index, "Create this wiki page" CTA on empty pages, "Lint My Wiki" header button, interactive GFM task-checkbox toggle (#775), Unicode hashtag support, per-page chat composer extracted into reusable `PageChatComposer`.
- **Files**: system-managed file description banner, edit-policy-tinted file-tree icons (#832).
- **`fetchWithTimeout` helper** — `AbortController`-based; wired into MCP + X API call sites (#722).
- **Layered logging** on plugin routes / files / todos / chart / config / html / roles / sessions / skills / image (#779).
- **Smoke-test workflow** for the published `mulmoclaude` tarball — dep audit, drift check, tarball smoke, CI artifact upload (#667).
- **Slack ack reaction** — opt-in `SLACK_ACK_REACTION` env (#695).
- **Per-platform default role** — `RELAY_<PLATFORM>_DEFAULT_ROLE` (#739).
- **Artifact directory sharding** by `YYYY/MM` to keep folders manageable (#764).
- **Side-panel expand toggle** — full-width session-history view (#728 follow-up).
- **History filter via URL path param** — `/history/unread`, `/history/scheduler`, … bookmarkable (#677).
- **Suggestions trigger** moved into the composer button column for closer reach.
- **Tab-bar origin badge overlaid on role icon**; bold unread labels.

### Changed

- **`manageScheduler` is now split** into `manageCalendar` + `manageAutomations`. Pre-split sessions render via a legacy view-only fallback (#824). See **Breaking Changes** below.
- **`/history` retired** — history is now the side panel only; the route + entrance composable were removed.
- **Source Manager and Role Manager built-in roles removed** — sources live on `/sources`, roles on `/roles`.
- **`currentRoleId` is user-owned**; `RoleSelector` ownership refactored so role state isn't trapped in a chat composable (#714).
- **`presentForm` submit text** — JSON `{"formSubmission":{...}}` → markdown bullet list (`- {label}: {value}`). Free-form text values use indented continuation; checkbox selections render as a nested sub-list to avoid comma-ambiguity (#826).
- **Slug rule unified** across journal / todos / wiki / files (#732). Single canonical `slugify` (`server/utils/slug.ts`) — non-ASCII deterministically hashed (16-char base64url SHA-256 prefix), ASCII lowercased + hyphenated. `isValidSlug` and the slug-output cap both moved from 64 → 120 chars. **Breaking** — see below.
- **`FilterChip` component** unified across panels — Sources, History, Wiki tag filter all share one chip implementation.
- **Top-bar and panel-header control sizing** standardized (`h-8` square / `h-8 px-2.5 pill` / `flex items-center gap-2 px-3 py-2` row container). Panel-header layouts collapse into one row to match.
- **`@mulmobridge/slack`** v0.3.0 → **v0.4.1** — ack reaction, then a stable-version bump as part of the bridge package sweep.
- **`@mulmobridge/protocol`** → **v0.1.4**, **`@mulmobridge/chat-service`** → **v0.1.2**, **`@mulmobridge/client`** → **v0.1.3** → **v0.1.4** — opaque `options` passthrough from bridge env to the host app, narrower `bridgeOptions` types.
- **`@mulmobridge/cli`** → **v0.1.3**, **`@mulmobridge/telegram`** → **v0.1.3**, all other 22 bridges → **v0.1.1** — workspace-dep range tightening + README catch-up sweep.

### Fixed

- **Wiki**: per-entry tag chips set the filter (no longer toggle the active filter off); index-table images resolve under `data/wiki/`; distinguishes missing vs empty page; route GET `/api/wiki?slug=...` through `buildPageResponse`; backtick-stripped index-table headers; tag filter cleared on Index/Log/Lint navigation; toolbar padding + frontmatter visibility cleaned up.
- **Files**: large audio/video preview in `/files` + audio-file icon; PDF filename derived from content with `yyyy-mm-dd` suffix (#831).
- **Image plugin**: workspace-rooted refs + bridge timeout (#782); legacy `markdowns/` and `spreadsheets/` paths migrated and rejected at the validator (#773).
- **Notifications**: per-item read state — click or dismiss decreases the badge; chat-target test pre-seeds a session to avoid the `/chat` auto-create race; agent-completion bell muted (duplicate of session panel badge).
- **Sessions**: `isRunning` split into global vs active-session scoped; URL query preserved when `activateSession` runs on URL-driven path; current session id cleared off `/chat` so unread doesn't clear on background finish.
- **Skills Run button** routes through `startNewChat` so the user sees the response.
- **Spreadsheet preview cards** simplified; e2e canonical paths under `artifacts/spreadsheets/`.
- **i18n**: 6 user-facing English strings translated (closes #713); German typographic-quote handling rule added (`„` U+201E / `"` U+201C in `de.ts`); aria-labels on send/attach/suggestions buttons.
- **Settings**: reference + workspace dirs auto-save on add/remove (#716); modal-level Save/Cancel dropped (Tools tab keeps its own); MCP form serializes `persistMcp` and updated E2E for new save UX.
- **Wiki self-heal**: `taskPersistChain` recovers when `persistWikiPage` rejects (#795).
- **Build / CI**: i18n cache reset between wiki page-save tests (Windows / Node 24 flake); Playwright runs on dedicated port 45173; ci-stub for Claude Code CLI in launcher pre-flight; smoke-verified mulmoclaude tarball uploaded as workflow artifact.
- Many follow-up commits addressing Codex / CodeRabbit / human review feedback across ~30 PRs.

### Security

- **macOS Reminders sink**: title/body now passed via argv to `osascript` instead of the system attribute, closing a string-injection vector that could land in a Reminder if a notification body contained `osascript`-meta characters (#789).
- **Sandbox + smoke**: smoke driver runs with `DISABLE_SANDBOX=1` on CI (no `~/.claude` available), but ships sandbox-on for end-users.

### Breaking Changes

- **`manageScheduler` is split into `manageCalendar` + `manageAutomations`** (#824). Pre-split chat sessions still render their tool-results via a view-only legacy fallback (`legacyManageSchedulerEntry`), but agents can no longer call `manageScheduler` — new prompts must target the right half (`manageCalendar` for events / `manageAutomations` for recurring tasks).
- **Source Manager and Role Manager built-in roles removed**. Existing chat sessions keep working; new manageSource / manageRoles calls flow through their respective dedicated pages (`/sources`, `/roles`) and any role still on the legacy id falls back to `general`.
- **Slug rule unification (#732)** — same impact as documented in the prior `[Unreleased]`:
  - **Journal topics with non-ASCII names**: `slugify` previously dropped non-ASCII characters and collided distinct Japanese names onto a single `topic.md`. After #732 each distinct name maps to a unique `<hash>.md`. **Migration**: none — old `topic.md` files become orphans under `<workspace>/conversations/summaries/topics/`; the journal regenerates fresh summary files on the next pass and operators may delete the orphans at their own pace.
  - **Todo columns**: default column id `in_progress` becomes `in-progress`, new custom-column ids use the hyphen separator. Existing `data/todos/columns.json` is read as-is so workspaces keep their stored ids; the new defaults apply only to fresh workspaces.

### Packages published during this cycle

- `mulmoclaude@0.5.0` (this release)
- `@mulmobridge/slack@0.4.1`, 0.4.0, 0.3.0
- `@mulmobridge/protocol@0.1.4`
- `@mulmobridge/chat-service@0.1.2`
- `@mulmobridge/client@0.1.4`, 0.1.3
- `@mulmobridge/cli@0.1.3`
- `@mulmobridge/telegram@0.1.3`
- `@mulmobridge/{bluesky,chatwork,discord,email,google-chat,irc,line,line-works,mastodon,matrix,mattermost,messenger,nostr,rocketchat,signal,teams,twilio-sms,viber,webhook,whatsapp,xmpp,zulip}@0.1.1`

---

## [0.4.0] - 2026-04-23

### Highlights

- **13 new messaging bridges** bring the total bridge count to 20+ — bots can now talk to Mastodon, Bluesky, Chatwork, XMPP / Jabber, Rocket.Chat, Signal, Microsoft Teams, Viber, LINE Works, Nostr, plus three generic connectors (Webhook / Twilio SMS / IMAP-SMTP Email).
- **Path-based URLs** for Wiki (`/wiki/index`, `/wiki/pages/<slug>`), Files (`/files/<path>`), History (`/history`), and Chat (`/chat/:id`, lands on the latest session when naked). Back/forward/bookmark work everywhere; the browser history IS the navigation source of truth.
- **Internationalization goes live** — vue-i18n skeleton (#559), auto-detect locale from the browser, and **8 locales** ship out of the box (en, ja, zh, ko, es, pt-BR, fr, de). Dozens of components had hard-coded strings extracted into the locale files across 17 extraction batches.
- **Agent respects the user's timezone** — requests now carry the browser's IANA zone, and the system prompt tells the model to interpret bare times ("15:00") in that zone without re-asking every turn. Scheduler UI mirrors the change — daily triggers render in the viewer's local zone (`Daily 05:00 GMT+9`) instead of UTC.
- **Favicon rebuilt around the mascot** (#470 follow-up): mascot logo in the rounded frame, background color carries state (idle / running / done / error), red dot surfaces **any** unread session, not just the active one.
- **Dev-server port fallback** — `yarn dev` no longer crashes when 3001 is already in use; the walk-forward logic from `npx mulmoclaude` now lives in a shared `server/utils/port.mjs` and drives both entry points.

### Added

- **Bridges** (13 new; all new packages, `v0.1.0` each):
  - `@mulmobridge/mastodon` — subscribes to the user notification stream (WebSocket), handles DMs and optionally public mentions, inherits visibility on reply, forwards image attachments, chained thread replies for long output, proactive direct-visibility push mentions the recipient.
  - `@mulmobridge/bluesky` — polls `chat.bsky.convo.getLog` via the atproto-proxy header, forwards DMs, auto-refreshes the session JWT on 401, cursor-at-startup for missed DMs.
  - `@mulmobridge/chatwork` — Japanese business chat, polls unread messages per room via REST, strips Chatwork markup.
  - `@mulmobridge/xmpp` — XMPP / Jabber over TLS with JID + password.
  - `@mulmobridge/rocketchat` — personal-access-token auth, paginated `im.list` + `im.history`, seeds cursor to `now - pollInterval` on first discovery so the message that created the DM room isn't lost.
  - `@mulmobridge/signal` — talks to a local [signal-cli-rest-api](https://github.com/bbernhard/signal-cli-rest-api) daemon, groups routed to `group.<id>` chatIds (not mixed with DMs), E.164 source validation, module-scoped exponential backoff on reconnect.
  - `@mulmobridge/teams` — Microsoft Teams via Bot Framework (`botbuilder` SDK). Conversation-reference cache for push, AAD object-id allowlist. Requires a public URL.
  - `@mulmobridge/webhook` — generic HTTP bridge; POST JSON, get the AI reply in the response body. Optional `x-webhook-secret`.
  - `@mulmobridge/twilio-sms` — Twilio Programmable Messaging, `X-Twilio-Signature` HMAC-SHA1 verification, number-based allowlist.
  - `@mulmobridge/email` — IMAP poll / SMTP reply with threading preserved (`In-Reply-To` + `References`).
  - `@mulmobridge/line-works` — enterprise LINE via service-account JWT → OAuth, separate from consumer LINE.
  - `@mulmobridge/nostr` — NIP-04 encrypted DMs across multiple relays, periodic resubscribe after relay drops, last-seen cursor persisted to `~/.mulmoclaude/nostr-cursor.json` so restarts don't lose messages, hex / nsec key input with pubkey allowlist.
  - `@mulmobridge/viber` — Viber Public Account bot, `X-Viber-Content-Signature` HMAC-SHA256.
- **Wiki**: per-page chat composer (`pages/<slug>` leaf view) that spawns a new session scoped to the page; back-arrow now walks browser history instead of forcing index; slug path-traversal rejection; empty-slug guard; exact-title lookup for non-ASCII pages.
- **Files view**: path-based URL (`/files/<path>`) with query-form back-compat, internal workspace link router routes markdown-embedded links to the right view.
- **History view**: promoted to `/history`, "unread only" filter pill, session-origin filter (human / scheduler / skill / bridge).
- **Chat**: naked `/chat` lands on the most recent session; MulmoClaude logo/title click resumes the latest session; `/chat/:id` push via `router.push` (no replace).
- **i18n**: vue-i18n skeleton, auto-detect locale from `navigator.language` when `VITE_LOCALE` unset, 7 new locale files (ja, zh, ko, es, pt-BR, fr, de — en remains the source of truth), vue-i18n lint wiring via `batch/i18n-dump.ts`.
- **UI**: MulmoClaude mascot-based favicon with state-colored background + red unread dot, scheduler frequency hints, ChatInput attach-file discoverability, source labels on preview cards.
- **Server**: session-origin tag on every session, chat-index + journal force-run env flags, reference directory mounts into Docker sandbox.
- **Canvas**: PNG file as source of truth so drawings survive reload; POST `/api/canvas` + PUT `/api/images/:filename` endpoints with unit tests.
- **Prompt**: compact plugin bullets, per-section size monitoring with threshold warning, summary-only inlining for large help files.
- **Tests**: E2E right-sidebar hidden on plugin views, `/files/<path>` character coverage, workspace link routing unit + E2E, ChatInput attach discoverability, internal-link-navigation assertion for path-based Files, regression tests for session behavior fixes.

### Changed

- **`@mulmobridge/slack`** (v0.2.0 → **v0.3.0**): `SLACK_SESSION_GRANULARITY=thread` auto-creates a Slack thread on the first bot reply to a top-level channel post; unrelated top-level messages now get one thread per topic. `channel` (default) and `auto` unchanged; DMs unaffected (#661 / closes #658).
- **`@mulmobridge/client`** (v0.1.1 → **v0.1.2**): exports `chunkText` from `./text`; required by every new bridge.
- **`@mulmobridge/mock-server`** (v0.1.0 → **v0.1.1**): internal refactor + README catch-up.
- **`@mulmobridge/relay`** (v0.1.0 → **v0.2.0**): four new platform plugins — WhatsApp, Messenger, Google Chat, Microsoft Teams — plus Durable Object hibernation recovery and subpath exports.
- Dev server port resolution: shared `server/utils/port.mjs` drives both `yarn dev` and the `npx mulmoclaude` launcher; explicit `PORT=3099` exits on conflict, default walks forward through 20 slots.
- Scheduler UI: daily triggers render in viewer's local timezone (e.g. Tokyo sees `Daily 05:00 GMT+9` instead of `Daily 20:00 UTC`).
- Agent prompt: new `## Time & Timezone` section instructs the model to default bare time expressions to the user's browser timezone and only clarify for explicit cross-zone mentions. "Today's date" is now computed in that zone.
- Wiki tabs (Index / Log / Lint) styled to match PluginLauncher; PDF download button aligned with TextResponse view; index rows condensed to single line.
- Bridges moved from `packages/<name>/` into `packages/bridges/<name>/` subdirectory.
- CLAUDE.md: i18n rule — all 8 locales must move in lockstep; `id-length` lint promoted to `error`.
- ChatInput: focus expansion dropped, padding tightened, buttons equalized.
- Tool-results card timestamps overlaid on top border instead of inline.
- Express request-id header normalization (CRLF stripped before multi-paragraph plugin check).

### Fixed

- **Wiki**: back arrow walks browser history instead of resetting to index (#wiki-nav); same-origin markdown links no longer trigger full page reloads; relative links in text-response don't navigate the SPA; cross-route query bleed; redundant mount fetch on `/wiki` cancelled; `navError` hoisted above the immediate URL watcher; originating page retained in history when starting a chat.
- **Session**: role switch from a non-chat page no longer creates a phantom chat session; sidebar preview links don't spawn new sessions; re-selecting the active session from a non-chat page navigates correctly; fall back to a new session when top-session resume fails; URL session id read directly to avoid watcher timing race.
- **Right sidebar**: hidden along with its toggle on non-chat views (#652).
- **Mastodon**: image-only DMs no longer dropped; chunked replies chain into one readable thread; fail loudly on a create-status response missing `id` (previously left stale `prevId` chaining onto the wrong parent).
- **Rocket.Chat**: `im.history` / `im.list` pagination (previously silently trimmed past 50 / 100 entries); cursor rewind on first DM discovery.
- **Signal**: E.164 source check (UUID-only senders would 400 on reply); `backoffMs` hoisted to module scope so reconnect actually backs off; `dataMessage.groupV2.id` / `groupInfo.groupId` routing so group chats don't collapse into the sender's DM.
- **Nostr**: auto-resubscribe every 5 min to survive relay WebSocket drops; last-seen cursor persisted so a >60 s restart doesn't lose DMs.
- **Bluesky**: cursor-at-startup so DMs delivered while the bridge was down still flow in on first poll.
- **Teams (relay)**: webhook auth hardened against SSRF and impersonation — `serviceurl` claim cross-check, `channelId === "msteams"` check, JWK endorsement check for MultiTenant, fail-closed allowlist when `aadObjectId` missing.
- **Scheduler / prompt**: plugin-prompt paragraph detection normalizes CRLF.
- **i18n**: pluginWiki schema drift across pt-BR / fr / de / es / ko / zh fixed in multiple rounds; literal `@` in stdio argsPlaceholder escaped (the Intl linked-message compiler was turning `@modelcontextprotocol/...` into a runtime error); silence vue-i18n HTML warning; missing chatPlaceholder / chatSend / pdf keys aligned across all locales.
- **E2E**: IME Enter test deflaked by collapsing the `compositionstart → compositionend → keydown` dispatches into a single `page.evaluate()` (per-hop latency was blowing past the 30 ms race window on CI webkit).
- **Slack**: session-granularity env invalidation now rejects invalid values up front; id-length lint clean-up across the package.
- **Settings / MCP**: stdio form rendering regression (vue-i18n link-compile error).
- **Roles**: role switch on non-chat pages no longer creates a session.
- **Build**: i18n cache location and `dumpi18n` wired into lint so the rule can see every locale.

### Security

- **`@mulmobridge/relay`**: Teams webhook auth — reject bodies whose `serviceUrl` doesn't match the JWT's `serviceurl` claim (SSRF prevention), enforce `channelId === "msteams"`, require `msteams` in JWK `endorsements` for MultiTenant keys, fail-closed allowlist.
- **`@mulmobridge/nostr`**: Tight IANA regex + `Intl.DateTimeFormat` round-trip validation on any timezone string before it lands in the system prompt, so a hostile client can't inject newlines or instructions via a crafted payload.
- **`@mulmobridge/signal`**: E.164 source validation — the `/v2/send` API requires a phone number, and a UUID-only sender would quietly 400; now we drop instead.
- **Agent prompt**: IANA timezone string sanitisation before it reaches the system prompt.

### Packages published during this cycle

- `mulmoclaude@0.4.0` (this release)
- `@mulmobridge/slack@0.3.0`
- `@mulmobridge/slack@0.2.0`
- `@mulmobridge/client@0.1.2`
- `@mulmobridge/mock-server@0.1.1`
- `@mulmobridge/relay@0.2.0`
- `@mulmobridge/mastodon@0.1.0`
- `@mulmobridge/bluesky@0.1.0`
- `@mulmobridge/chatwork@0.1.0`
- `@mulmobridge/xmpp@0.1.0`
- `@mulmobridge/rocketchat@0.1.0`
- `@mulmobridge/signal@0.1.0`
- `@mulmobridge/teams@0.1.0`
- `@mulmobridge/webhook@0.1.0`
- `@mulmobridge/twilio-sms@0.1.0`
- `@mulmobridge/email@0.1.0`
- `@mulmobridge/line-works@0.1.0`
- `@mulmobridge/nostr@0.1.0`
- `@mulmobridge/viber@0.1.0`

---

## [0.3.0] - 2026-04-22

### Highlights

- **`npx mulmoclaude` one-command launch (#533, #535)** — self-contained npm package that ships server TypeScript + Vite client; runs via `tsx`, opens the browser, auto-falls back to the next free port if 3001 is busy. Prints a ready banner once the HTTP endpoint actually responds.
- **MulmoBridge Relay (#456)** — Cloudflare Workers + Durable Object webhook proxy; server-side WebSocket client with hibernation recovery. `/setup-relay` skill for interactive deploy.
- **Bridge session switching (#489)** — `/sessions`, `/switch`, and `/history` commands from inside a bridge. Session list scales to 200 with pagination.
- **Session origin tracking (#486)** — sessions tagged `human` / `scheduler` / `skill` / `bridge`; origin icons + filter UI in the history sidebar.
- **Scheduler Phase 3+** — task dependencies (`dependsOn` for ordered execution, #465 Phase 3), system task schedule overrides via config file (#493), live-update API for overrides.
- **Source auto-discovery (#469)** — arXiv pipeline keyed off user interests; news notification + concierge prompt (#466).

### Added

- `npx mulmoclaude` launcher: port fallback, ready-banner probe, graceful shutdown, `--port` validation
- `/publish-mulmoclaude` skill: dep audit + workspace drift check + tarball test + cascade publish flow
- `/setup-relay` skill: interactive Cloudflare Workers deploy + MulmoClaude connection
- `/setup-wizard` skill (#474): conversational automation setup via manageScheduler / manageSkills / manageSource
- `@mulmobridge/relay` package: Workers webhook proxy with platform plugin architecture (LINE / Telegram)
- Bridge commands: `/sessions`, `/switch`, `/history`, bridge session pagination
- Session origin field + isSessionOrigin guard; origin icons + history filter UI
- Dynamic favicon reflecting agent state (#470)
- MulmoClaude logo in top-left header
- Canvas entry timestamps (time-only for today, date+time otherwise)
- File tree Name/Recent sort toggle
- Browse reference directories in file explorer (#472)
- User-configurable read-only reference directories (#455)
- manageSource tool in General + Office roles
- Background generation for MulmoScript image / audio / movie
- Create + rename custom roles directly from the manageRoles view
- `presentDocument` requires sanitized filenamePrefix
- `/history` command; session list limit raised to 200

### Changed

- App.vue split into 10+ composables (`useChatScroll`, `useSessionSync`, `useSessionDerived`, `useMergedSessions`, `useFaviconState`, `useViewLayout`, `useDebugBeat`, `useFileTree`, `useFileSelection`, `useMarkdownMode`, `useContentDisplay`, `useMarkdownLinkHandler`)
- 50+ inline type checks migrated to shared guards in `src/utils/types.ts` (#504)
- FilesView extracted into `FileTreePane` + `FileContentHeader` + `FileContentRenderer` (#507)
- id-length lint enabled as warn repo-wide; short identifiers renamed across src / server / packages
- Defer new session tab creation until first message (#533 et al.)
- `mulmoclaude` npm package layout: ships `server/` TS + `client/` dist + `src/` shared; `prepublishOnly` hook runs `prepare-dist.js`
- CI: Windows runner pinned to `windows-2022`, node_modules caching enabled, job-level timeouts

### Fixed

- Express 5 wildcard route (`app.get("*")` → `/{*splat}`) — previously crashed only in NODE_ENV=production
- Session-store: gate storeless publish to generation events only; type-guard generation payloads; await persistHasUnread in storeless drain
- StackView auto-scroll during assistant text streaming
- Role selector reverting to prior session's role on tab switch
- manageRoles rename now deletes the built-in-id override file
- manageRoles hardened against two hostile payload shapes
- Relay client: survive Durable Object hibernation via `getWebSockets()`; response queue + URL builder hardening; try/catch around dispatch
- Generation map key collision fix (delimiter hardening)
- Merge sessions: OR `live.isRunning` into merged summary so active bridge sessions surface correctly

### Packages published during this cycle

- `mulmoclaude@0.3.0` (aligned to app version — initial npm publish with port fallback, ready banner, tsx runtime)
- `@mulmobridge/protocol@0.1.3` (adds `GENERATION_KINDS` export chain)
- `@mulmobridge/chat-service@0.1.1` (catches up with protocol 0.1.3)
- `@mulmobridge/relay@0.1.0` (new)

---

## [0.2.0] - 2026-04-20

### Highlights

- **Unified Scheduler (#357)** — persistence, catch-up after downtime, skill scheduling via SKILL.md frontmatter, user-created tasks with CRUD API + MCP tool + Tasks UI
- **Notification Center (#144)** — bell icon with unread badge, dropdown panel, agent completion triggers, click-to-navigate
- **12 Messaging Bridges** — Slack, Discord, LINE, WhatsApp, Matrix, IRC, Mattermost, Zulip, Messenger, Google Chat (LINE verified)
- **User-Defined Workspace Directories (#239)** — custom data/ and artifacts/ subdirectories via Settings UI
- **Magic Number Elimination** — all time literals and scheduler string literals replaced with named constants

### Added

- Scheduler Phase 1: `@receptron/task-scheduler` pure library with catch-up algorithm + execution logs
- Scheduler Phase 2: `schedule:` frontmatter in SKILL.md for automatic skill execution
- Scheduler Phase 3: user task CRUD API (`POST/PUT/DELETE /api/scheduler/tasks`), MCP tool (`createTask/listTasks/deleteTask/runTask`), Tasks tab UI
- Notification center: `NotificationBell.vue` + `NotificationPayload` type + `publishNotification()` server API
- Agent completion → notification trigger (P0)
- User-defined workspace directories: `config/workspace-dirs.json` + Settings "Directories" tab
- `CANVAS_VIEW` constants for view mode literals
- `NOTIFICATION_KINDS` / `NOTIFICATION_ACTION_TYPES` / `NOTIFICATION_VIEWS` / `NOTIFICATION_PRIORITIES` constants
- `SCHEDULER_ACTIONS` constants for MCP tool actions
- Time constants: `SUBPROCESS_PROBE_TIMEOUT_MS`, `SUBPROCESS_WORK_TIMEOUT_MS`, `CLI_SUBPROCESS_TIMEOUT_MS`
- `CanvasViewMode` extended with `todos` / `scheduler` for URL-driven plugin access (#418)
- `@mulmobridge/mock-server` for bridge integration testing

### Changed

- Minimum Node.js version: 18 → 20 (24 recommended)
- All time literals (`1000`, `60000`, `3600000`) replaced with `server/utils/time.ts` constants across 13 files
- All scheduler string literals (`"interval"`, `"daily"`, `"success"`, etc.) replaced with `@receptron/task-scheduler` constants
- `WORKSPACE_FILES` reunified to shared `src/config/workspacePaths.ts`
- Date/time formatting helpers consolidated into `src/utils/format/date.ts`

### Fixed

- Tool Call History not updating after page reload (#432)
- `?path=` URL param cleanup when file is closed or view changes (#434)
- MCP server crash in Docker — missing require export + packages mount (#429)
- Attachment parsing: count + size limits added (#425)
- Security: `.session-token` blocked from file API, `timingSafeEqual` for token comparison (#447)
- Broken plan links in docs (plans moved to plans/done/)
- LINE bridge status updated to "Verified"

### Security

- Token handling hardened: `timingSafeEqual`, file API blocklist
- Webhook bridges: 1MB body limit, per-IP rate limiting, PII redaction
- Google Chat: JWT/OIDC verification
- Workspace custom dirs: path traversal prevention, reserved dir protection, prompt injection defense

---

## [0.1.2] - 2026-04-19 (package release)

> **Note**: This was a package-only release for `@mulmobridge/*` npm packages. The MulmoClaude app version was v0.1.1 at this time.

### Added

- `@mulmobridge/slack` (v0.1.0) — Slack bot bridge (Socket Mode, no public URL needed)
- `@mulmobridge/discord` (v0.1.0) — Discord bot bridge (Partials.Channel for DMs)
- `@mulmobridge/line` (v0.1.0) — LINE bot bridge (webhook + HMAC signature)
- `@mulmobridge/whatsapp` (v0.1.0) — WhatsApp Cloud API bridge (webhook + HMAC)
- `@mulmobridge/matrix` (v0.1.0) — Matrix bridge (matrix-js-sdk, end-to-end encryption ready)
- `@mulmobridge/irc` (v0.1.0) — IRC bridge (irc-framework, TLS, channel + DM)
- `@mulmobridge/mattermost` (v0.1.0) — Mattermost bridge (WebSocket + REST, auto-reconnect)
- `@mulmobridge/zulip` (v0.1.0) — Zulip bridge (long-polling events API)
- `@mulmobridge/messenger` (v0.1.0) — Facebook Messenger bridge (webhook + x-hub-signature-256 HMAC)
- `@mulmobridge/google-chat` (v0.1.0) — Google Chat bridge (webhook + JWT/OIDC verification)
- `@mulmobridge/mock-server` (v0.1.0) — Lightweight mock server for bridge integration testing

### Fixed

- Google Chat webhook now verifies JWT tokens against Google's JWKS endpoint (iss/aud/exp claims)
- Webhook bridges (Messenger, Google Chat) enforce 1MB body size limit and per-IP rate limiting
- PII redaction in bridge logs — sender IDs are partially masked

---

## [0.1.1] - 2026-04-18

### Highlights

- **Monorepo & npm packages (#360)** — Extracted shared code into publishable `@mulmobridge/*` packages under yarn workspaces:
  - `@mulmobridge/protocol` (v0.1.1) — shared types and constants
  - `@mulmobridge/client` (v0.1.0) — socket.io client library, bearer token reader, MIME utilities
  - `@mulmobridge/chat-service` (v0.1.0) — server-side chat service
  - `@mulmobridge/cli` (v0.1.1) — interactive terminal bridge (`npx @mulmobridge/cli@latest`)
  - `@mulmobridge/telegram` (v0.1.1) — Telegram bot bridge (`npx @mulmobridge/telegram@latest`)
- **Real-time text streaming (#392, #393)** — Claude responses stream token-by-token in the Web UI
- **Workspace restructure (#284, #314)** — layout reorganized into 4 semantic buckets: `config/`, `conversations/`, `data/`, `artifacts/`
- **File I/O consolidation (#366)** — all workspace file operations centralized into domain-specific I/O modules under `server/utils/files/`
- **Telegram bridge (#321, #322, #355)** — full Telegram bot with photo support, allowlist, message chunking, server push

### Added

- Sandbox enhancements: opt-in host credential forwarding (#327), macOS SSH agent support (#347), gh CLI with auth (#353)
- Image & PDF in chat: paste/drag-and-drop image (#379), PDF attachment support (#385)
- Auto-expand chat input (#387), unread session highlights (#343), launcher active highlight + badge tooltips (#362)
- Skills system: render SKILL.md as formatted markdown (#339), direct editing in UI (#342), update via chat (#344)
- Incremental session fetch with server cursor (#338)
- Notification scaffold: time-delayed push fan-out (#331)
- GitHub workspace: standardize github/ directory + .gitignore filter (#358, #365)

### Changed

- Server reorganized into 6 topical dirs (#328)
- Extracted `useImeAwareEnter` composable (#378)
- Attachment protocol: `imageDataUrl` replaced with `Attachment[]` (#383)
- Pre-commit hook + `/precommit` review skill (#388, #389, #391, #398)
- ESLint flat config scoped correctly for all packages

### Fixed

- Bearer token wired to MCP subprocess (#325) and frontend plugin launcher (#326)
- Agent resume failover on stored session ID rejection (#324)
- Wiki path references updated for post-#284 layout (#354, #359)
- PresentDocument images broken by bearer auth + path migration (#372)
- Re-fetch transcript on session_finished to recover missed events (#351)
- Post-#284 workspace paths in markdown + spreadsheet plugins (#348)
- Lock popup overflows left edge of viewport (#356)

### Breaking Changes

- Workspace layout changed (#284) — run migration script before upgrading
- `bridges/` directory removed — use `@mulmobridge/*` packages or `yarn cli` / `yarn telegram`
- `imageDataUrl` field removed from bridge protocol — use `attachments: Attachment[]`

### Test Coverage

- 2400+ unit tests, session-store, image-store, plugin paths, workspace shape, chat-index, markdown-store (#367, #370, #373, #375)

---

## [0.1.0] - 2026-04-14

### Highlights

First tagged release. GUI-chat with Claude Code — chat with Claude and get back not just text but interactive visual tools, persistent knowledge, and a growing library of skills.

### Added

- 9 specialised roles — General / Office / Guide & Planner / Artist / Game / Tutor / Storyteller / Musician / Role Manager
- Personal wiki long-term memory with `[[wiki link]]` cross-references
- Skills (phase 0) — list and invoke `SKILL.md` from the canvas
- Charts — Apache ECharts plugin (bar / line / candlestick / sankey / network / heatmap, PNG export)
- Documents / Spreadsheets / Forms / Mind maps / 3D / Music / HTML plugins
- Image generation — Gemini 3.1 Flash Image
- MulmoScript storyboards — multi-beat presentations with audio + image + movie
- Docker sandbox by default (`--cap-drop ALL`, non-root)
- Web settings UI — manage allowed tools and MCP servers from the browser
- X (Twitter) tools — `readXPost` + `searchX`

### Architecture

- vue-router with history mode for deep-linkable session URLs
- Server-side session state with pub/sub channel (multi-tab sync)
- Per-session pluggable MCP server (role-scoped tool list)
- Tool trace persistence in `chat/<id>.jsonl`
- Wiki backlinks — pages auto-link to originating chat
- Auto-journal — daily summaries under `summaries/`
- Structured server logger with console + rotating file sinks

### Quality

- 1300+ unit tests (node:test) + 140+ E2E tests (Playwright)
- ESLint with cognitive-complexity gate (>15 = error)
- Cross-platform CI (Ubuntu / macOS / Windows x Node 22 / 24)
- TypeScript strict mode end-to-end

### Security

- Localhost-only bind (`127.0.0.1`)
- CSRF guard on state-changing routes
- Path-traversal-safe slug validation
- Sandbox isolation for Claude CLI (Docker mode)

---

[0.1.2]: https://github.com/receptron/mulmoclaude/releases/tag/v0.1.2
[0.1.1]: https://github.com/receptron/mulmoclaude/releases/tag/v0.1.1
[0.1.0]: https://github.com/receptron/mulmoclaude/releases/tag/v0.1.0
