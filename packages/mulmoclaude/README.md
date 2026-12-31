# MulmoClaude

GUI front-end for Claude Code — chat with rich visual output, schema-driven data apps, and long-term memory. AI-native application platform that runs locally on your machine.

## Quick Start

```bash
# Prerequisites: Node.js 24.15+ / 26+, Claude Code CLI
npm install -g @anthropic-ai/claude-code
claude              # one-time OAuth — completes the CLI setup

# Launch MulmoClaude
npx mulmoclaude@latest
```

Your browser opens to `http://localhost:3001`. That's it. A fresh workspace opens with a welcome that lists the roles, shows what is not set up yet, and can add sample data to try; the **?** in the top bar brings it back and opens the help pages.

> Closing the terminal stops the server. Run inside `tmux` / `screen` (macOS / Linux) or a Task Scheduler task (Windows) to keep it up.

## What can you do?

| Ask Claude to…                           | What you get                                                                              |
| ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| "Write a project proposal"               | Rich markdown document in the canvas                                                      |
| "Chart last quarter's revenue"           | Interactive ECharts visualization                                                         |
| "Compare these budgets in a spreadsheet" | Editable workbook with formulas; opens `.xlsx` / `.ods` files                             |
| "Create a trip plan for Kyoto"           | Illustrated guide with images                                                             |
| "Set up a todo list"                     | Schema-driven collection with table / kanban / calendar                                   |
| "Ingest this article: URL"               | Wiki page with `[[links]]` for long-term memory                                           |
| "Schedule a daily news digest"           | Recurring task that runs automatically                                                    |
| "Generate an image of a sunset"          | AI-generated image (Gemini)                                                               |
| "Make slides on …"                       | Marp-rendered slide deck with PDF export                                                  |
| "Make a narrated video about …"          | MulmoScript storyboard previewed in the browser; movie / PDF export (movies need ffmpeg)  |
| "Add this to my calendar"                | Event in your Google Calendar (sign in, no setup)                                         |
| "Put that on my task list"               | Task in Google Tasks, with notes and a due date                                           |
| "Subscribe to this RSS feed"             | Data feed on `/feeds`, fetched on a schedule                                              |
| "Model a chess piece in 3D"              | Interactive ShapeScript scene, exportable to USDZ / GLB / STL                             |
| "Design a bracket I can 3D-print"        | Solid model (`presentBrep`) with STEP / STL files and line drawings — unsandboxed only    |
| "Review my draft, ask me about each fix" | A form showing each passage with the phrase highlighted, the answer fields right under it |

**Pages you can visit directly**: `/wiki` (browse + lint), `/feeds` (data feeds), `/collections` (data apps — Discover tab to import community collections, Contribute to share your own), `/automations` (recurring tasks), `/files` (drop files onto a folder row to save them straight into it), `/skills`, `/roles`. Each page has its own chat composer that spawns a fresh chat already aware of the page context.

**Choosing the model**: chats run on Claude Fable, Opus, Sonnet or Haiku, resolved in that order of precedence — the per-chat override wins, then the role's own pinned model, then the setting. The override is the model chip in the sidebar's role header, which doubles as a display: once a turn has run it names the model that turn actually used, marked `(inherited)` when nothing overrode it. Before the first turn of a new chat there is no reported model yet, so it reads `unknown` until one comes back.

**Editing what Claude wrote**: a markdown document in the canvas opens a source editor — beside the rendered document on wide panes, below it otherwise — with undo/redo, search and replace, ⌘S, an optional live preview, optional auto save, and a bookmark rail for navigating long documents. **Chat** puts what you changed since Claude last saw the document into the message box as a diff, so you can add a line and send it. Every fenced code block in a rendered document carries a copy button.

## Options

```
npx mulmoclaude                              # Default (port 3001, opens browser)
npx mulmoclaude --port 8080                  # Custom port
npx mulmoclaude --no-open                    # Don't open browser
npx mulmoclaude --disable-sandbox            # Run the agent directly on the host
npx mulmoclaude --dev-plugin ./my-plugin     # Load a runtime plugin from a local
                                             # project dir (repeatable; relative or
                                             # absolute path)
npx mulmoclaude --version                    # Show version
npx mulmoclaude --help                       # Full flag list
```

Apart from `--no-open`, each boolean flag that configures the server mirrors an environment variable, so `--disable-sandbox` and `DISABLE_SANDBOX=1` do the same thing. `--help` lists the rest: `--disable-macos-reminders` (skip the macOS Reminder notification sink), `--allow-multiple-instances` (start even when one is already running against this workspace — refused by default), plus the `--journal-force-run`, `--chat-index-force-run`, and `--persist-tool-calls` debugging toggles.

## Start from an icon (macOS / Windows)

```
npx mulmoclaude create-shortcut              # macOS: MulmoClaude.app / Windows: MulmoClaude.lnk
npx mulmoclaude create-shortcut --dir ~/Desktop
npx mulmoclaude create-shortcut --yes        # Skip the confirmation prompt
```

Creates a real app bundle on macOS (no Electron — an `Info.plist` and a shell stub) in `/Applications`, or `~/Applications` when that is not writable. On Windows it creates a Start Menu shortcut pointing at a `.vbs` stub run through `wscript.exe`, so no console window appears; the launcher's files live under `%LOCALAPPDATA%\MulmoClaude`. Double-clicking it:

1. reuses an already-running MulmoClaude by just opening the browser,
2. checks Node.js, `npx`, and Claude Code, and explains in your system language what to do when one is missing,
3. shows a progress page while `npx mulmoclaude@latest` starts, then switches to the app.

On macOS, a GUI launch gets none of your shell's `PATH`, so the bundle asks your login shell for it before looking for anything — this is why a version manager (nodebrew / nvm / asdf / Volta) still works from the icon. On Windows, the shortcut uses the `PATH` it inherits from Explorer.

On both, the server starts from your home directory (macOS would otherwise hand a GUI app `/`), so the `.env` it loads is `~/.env`.

The launcher writes `~/Library/Logs/MulmoClaude/launcher.log` on macOS and `%LOCALAPPDATA%\MulmoClaude\logs\launcher.log` on Windows. It carries its own copy of the launcher code, so re-run the command after upgrading.

## How it works

The npm package ships with the pre-built client (Vite) and the server compiled to JavaScript, started with plain `node`. No cloning, no build step for end users: `npx` downloads the package and starts the Express server.

Open the web UI on the same machine (`localhost`). The page hands the browser its API token only on a direct local load, so it does not work through a tunnel or reverse proxy (ngrok, cloudflared, …); use the remote host for a phone.

Your data lives in `~/mulmoclaude/` (created on first run): conversations, memory, calendar, contacts, wiki, collections, scheduled tasks, generated artifacts. Plain files; the workspace IS the database.

## Sandbox (recommended)

When Docker is available, the Claude Code agent runs inside a credential-free Docker sandbox so it can't see anything outside the workspace. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and the launcher detects it automatically.

The sandbox is off by default for credentials (`gh auth`, SSH keys). Opt into the host's credential flow for the agent's `git` / `gh` commands:

```bash
SANDBOX_SSH_AGENT_FORWARD=1 \
SANDBOX_MOUNT_CONFIGS=gh \
  npx mulmoclaude
```

To hand the agent other host environment variables, name them with `SANDBOX_ENV=NAME1,NAME2`, or point
`SANDBOX_ENV_FILE` at a docker-style env file kept outside the workspace. Values never appear on the docker command line
(see [`docs/sandbox-credentials.md`](https://github.com/receptron/mulmoclaude/blob/main/docs/sandbox-credentials.md)).

While the sandbox is on:

- **Another browser?** MulmoClaude signs in only a browser opened from the link the launcher prints (it ends with `?pair=…`). Open that link once in the other browser and it stays signed in. An older desktop icon needs `npx mulmoclaude@latest create-shortcut` once.
- `config/` in the workspace is read-only to the agent (except `config/scheduler/` and `config/marp-themes/`); change settings through the app.
- A `.env` in the workspace, or in a folder inside it, is ignored at launch with a warning. Keep it outside the workspace, or `export` the variables.

Or run directly on the host (no sandbox, full access):

```bash
npx mulmoclaude --disable-sandbox
```

## Bridges — talk to MulmoClaude from messaging apps

Bridges are separate npx-able processes that connect a messaging platform to the running server via socket.io. CLI and Telegram show the reply while it is being written; the others send it once it is complete. Telegram and Discord pass on files you attach, LINE and Mastodon images only; the other bridges are text only.

```bash
# Run the server first (any terminal)
npx mulmoclaude

# Then in another terminal, any of:
npx @mulmobridge/cli@latest          # interactive CLI on the same machine
npx @mulmobridge/telegram@latest     # Telegram bot (needs TELEGRAM_BOT_TOKEN)
npx @mulmobridge/slack@latest        # Slack
npx @mulmobridge/discord@latest      # Discord
npx @mulmobridge/line@latest         # LINE
npx @mulmobridge/whatsapp@latest     # WhatsApp
npx @mulmobridge/email@latest        # Email (IMAP + SMTP)
# …matrix, mattermost, mastodon, bluesky, signal, teams, zulip, irc, rocketchat,
#   chatwork, xmpp, viber, messenger, google-chat, twilio-sms, webhook, nostr, line-works
```

Full bridge list and platform-specific setup: <https://github.com/receptron/mulmoclaude/blob/main/docs/mulmobridge-guide.md>

**Long turns.** A bridge turn gets 5 minutes by default; after that the server replies with what it has so far. Set the limit on the bridge in milliseconds — `BRIDGE_REPLY_TIMEOUT_MS` for every bridge, `<TRANSPORT>_BRIDGE_REPLY_TIMEOUT_MS` for one (e.g. `DISCORD_BRIDGE_REPLY_TIMEOUT_MS=1800000`). It reaches the server in the handshake, so both sides use the same value; needs `@mulmobridge/client@1.4.0` or later.

### Auth token persistence across server restarts

The server regenerates a fresh bearer token on every startup and writes it to `<workspace>/.session-token` (`$MULMOCLAUDE_WORKSPACE_PATH`, or `~/mulmoclaude` when unset), alongside the port it bound in `.server-port`.

**A bridge follows a restart on its own.** When the connection fails it re-reads both files, and rebuilds its socket if the server came back with a new token, a new port, or both (#3078). Restarting the bridge is not required.

Pinning the token is still useful when the bridge runs on a **different machine** from the server, where it cannot read the workspace at all: set `MULMOCLAUDE_AUTH_TOKEN` to the same long random value on both sides. The server then uses it verbatim instead of regenerating.

The server listens on `127.0.0.1` only, so the bridge's machine also needs a way to reach it, for example an SSH port forward (`ssh -N -L 3001:127.0.0.1:3001 user@server`, with the port from the server's `.server-port`). Set `MULMOCLAUDE_API_URL` to the forwarded address; it is not needed when the bridge runs on the server's machine.

```bash
# Server (one-time setup — pin a strong random value)
MULMOCLAUDE_AUTH_TOKEN=long-random-string npx mulmoclaude

# Bridge (on the other machine — same value, through the port forward)
MULMOCLAUDE_AUTH_TOKEN=long-random-string \
  MULMOCLAUDE_API_URL=http://127.0.0.1:3001 \
  TELEGRAM_BOT_TOKEN=… \
  npx @mulmobridge/telegram@latest
```

Recommended: ≥ 32 characters of random data (shorter values trigger a startup warning).

### A separate token per bridge or script

`npx mulmoclaude token add <name>` prints a token for one client (a bridge, n8n, a script); `token list` shows them and
`token revoke <name>` cuts one off at once, without a restart and without touching the others. These tokens work on the
API and both sockets, but are refused on settings, secrets and other host-management endpoints. Only a hash is stored,
in `~/.mulmoclaude/client-tokens.json`. `--scope read` (GET / HEAD only) and `--scope collection:<slug>` (that
collection only, repeatable) narrow a token further; a scoped token cannot open a socket. **Settings → API tokens**
lists them with when each was last used, and revokes one without a terminal.

## Roles, skills, and collections

- **Roles** (sidebar selector): General, Simple (a much smaller prompt for light conversation), Office, Guide & Planner, Artist, Tutor, Storyteller, Settings. Each one biases Claude toward a workflow and surfaces its sample prompts; point at a role to see what it is for. With `TYPESAFE_API_KEY` set, Tutor can quiz you with a [KenteiScript](https://www.npmjs.com/package/kenteiscript) test you answer in your own words, graded on the server.
- **Skills** (`~/.claude/skills/<name>/SKILL.md`): personal skills shared across every project, plus project skills under `<workspace>/.claude/skills/`. Bundled "preset" skills (`mc-*`) re-seed on each boot. If installed Claude Code plugins carry so many skills that every request gets heavy, **Settings → Model** shows the count from the last turn and can stop loading `~/.claude` skills and plugins (the workspace's own keep working). A skill whose frontmatter has `schedule: daily HH:MM` or `schedule: interval 30m` runs on its own; when MulmoTerminal shares the workspace each window runs once, not once per app, and a skill with `agent: codex` or `agent: antigravity` is left for MulmoTerminal to run.
- **Collections**: schema-driven data apps. Author your own (`data/skills/<slug>/schema.json` declares the model + UI), or use the Discover tab on `/collections` to import community collections from the official registry — or your own org / community registry by dropping `config/collections-registries.json` in the workspace. The Map tab draws the ontology graph across your collections, so you can see how their records reference each other, and the view header has a pulldown to jump straight to a related collection. A custom HTML view can put buttons on your records; give its `views[]` entry `"allowSendChat": true` and a press starts the work instead of leaving the prompt in the composer for you to send.

## Optional features

- **Gemini API key** — enables AI image generation (`generateImage`), audio / video. Free tier suffices for everyday use; get one from [Google AI Studio](https://aistudio.google.com/). Paste it into **Settings → Gemini**: it takes effect immediately, with no restart and no file to find, and it wins over anything in the shell or a `.env`. The older routes still work — `GEMINI_API_KEY` exported in the shell, or in a `.env` — but which `.env` gets read depends on how you started the app (from the icon there is no launch directory, so it reads `~/.env`), which is why the Settings tab names the exact path this launch is reading.
- **Attach any file to a chat** — paste, drop or pick it. Images, PDF, Office documents and text are read by the model; any other type (a `.mpp`, a CAD file, an archive) is saved to `data/attachments/` and handed to the agent by path, so a tool or skill you add can process it.
- **Download any workspace file** — the Files view previews text and renders known media; anything else (and any file too large to preview) offers a direct download of the bytes. This replaces relying on "Open in OS", which spawns a handler on the _server's_ desktop — under Docker, WSL2 or a remote host there is none, so those files used to be unreachable from the UI.
- **Local voice input** (macOS only, opt-in) — `whisper.cpp` for dictating chat messages without sending audio to a cloud API. If it inserts phrases you never said during silence, `WHISPER_SERVER_EXTRA_ARGS="--vad --vad-model <path>"` passes extra flags to `whisper-server`.
- **Marp slides** — `marp: true` frontmatter on any markdown file renders a slide deck in the canvas with PDF export. Custom themes via `config/marp-themes/<name>.css`.
- **Remotion scenes in MulmoScript stories** — with the optional remotion packages installed, ask for a Remotion animation on a story beat: the agent can write the scene component itself, so you can refine it in the conversation, or leave it to mulmocast to generate from a description.
- **Auto memory** — the agent maintains a typed memory layout (`conversations/memory/<type>/<topic>.md`) and reads it ambient-style.
- **Web Push on task finish** — enable in Settings → Notifications to get a push on your phone when the answer to a question you asked is ready, even with the browser closed. Requires the RemoteHost connection + a registered device (see [`docs/remote-host.md`](https://github.com/receptron/mulmoclaude/blob/main/docs/remote-host.md#web-push-on-task-finish-2086)).
- **Google (Calendar / Tasks / Drive)** — link your Google account in Settings → Plugins → Google and consent in the browser; no Google Cloud setup needed. The agent then gets a `google` tool covering the full round trip — list, create, edit and delete calendar events and tasks (including putting a completed task back on the list), plus the Drive files it creates — and the phone remote can trigger the same commands. Events can be timed or **all-day**: ask for a whole day and you get one, rather than a midnight appointment.
- **Google Calendar ↔ collection sync** — a collection can mirror one of your calendars and keep itself current: the first sync starts as soon as you ask for the collection, an hourly pass follows, and a Sync button forces one. It calls the Calendar API directly rather than routing the events through the agent, so keeping it fresh costs no tokens. A **Push to Google** button beside it sends the other way, creating events for records you added and updating ones you edited — it skips anything edited on both sides rather than picking a winner. It does not delete unless you ask it to: a collection can opt in so that removing a record removes the event, and even then it refuses any event with attendees rather than withdrawing it from their calendars. Ask for **two-way sync** and the collection pushes on the same schedule it pulls on, as one cycle, so there is no button to forget; a record the push could not send is then left alone by the pull instead of being overwritten. Without it the pull is automatic and the push is a button, so push before you sync — a pull overwrites a locally edited record as soon as Google reports a change to that event. A record you add can be an **all-day** event: tick **All day** in the record form, or write just the date (`2026-09-28`) in its start and end. Event **notes and location** travel in both directions alongside the title, times and colour, and the mirror can also carry read-only details — your own RSVP, the meeting link, and which recurring series an occurrence came from. **The refresh token stays on your machine** (`~/.config/mulmo/`) — the sign-in service applies the OAuth client secret Google requires and keeps nothing. Prefer your own OAuth client? Drop a _desktop-app_ client JSON in `~/.secrets/` and the whole flow stays local (see [`docs/remote-host.md`](https://github.com/receptron/mulmoclaude/blob/main/docs/remote-host.md)).

## Plugins

Install a [`gui-chat-protocol`](https://www.npmjs.com/package/gui-chat-protocol) plugin into your workspace. A running MulmoClaude picks it up a moment later and offers it from your next message, in every role, and open pages show its card without a reload:

```bash
npx mulmoclaude plugin add @gui-chat-plugin/weather     # an npm package
npx mulmoclaude plugin add github:owner/repo#v1.0.0     # a GitHub release's .tgz
npx mulmoclaude plugin add ./my-plugin-0.1.0.tgz        # a package file from `npm pack`
npx mulmoclaude plugin list
npx mulmoclaude plugin remove @gui-chat-plugin/weather
```

It shows what it is about to install and asks first (`--yes` skips the question). **Settings → Installed plugins** does the same from the browser (npm and GitHub sources). MulmoTerminal on the same workspace reads the same list.

To build your own, **Settings → Installed plugins → Make a plugin** starts a skill that designs, scaffolds, builds and installs one with the agent, under the workspace's `plugins/src/`.

## Plugin authoring (`--dev-plugin`)

`--dev-plugin <path>` is the runtime-plugin author's dev loop. A plugin path inside the workspace is refused unless the sandbox is off (`--disable-sandbox`), since the sandbox can write the workspace and the server runs the plugin's code. Pair with `yarn dev` in the plugin directory (vite watch): edits → vite rebuilds `dist/` → the browser auto-reloads via a debounced watcher on the plugin's `dist/`. The plugin's `package.json#name` + `dist/index.js` must already be present; the launcher refuses to start on missing files or on a name collision with an already-installed plugin.

Server-side `definePlugin` factory edits still require a launcher restart (Node ESM has no cache invalidation API); the launcher log explicitly says so when `dist/index.js` changes.

## For developers

- Repo: <https://github.com/receptron/mulmoclaude>
- Architecture, scripts, and the publish flow live in `docs/developer.md` of the repo.
- Publish flow for this package: see `bin/prepare-dist.js` header comment plus `.claude/skills/publish-mulmoclaude/SKILL.md`.

## Updates

New releases and features are announced on X, **in Japanese**.

- [Singularity Society (@SingularitySoci)](https://x.com/SingularitySoci) — release and feature announcements
- [Satoshi Nakajima (@snakajima)](https://x.com/snakajima) — MulmoClaude's owner

## Related projects

This launcher is published by [Receptron](https://github.com/receptron), who also build MulmoTerminal below.

- **[MulmoClaude on GitHub](https://github.com/receptron/mulmoclaude)** — source, issues, and the full documentation for the app this package launches.
- **[MulmoTerminal](https://github.com/receptron/mulmoterminal)** — a terminal-first cockpit for running many AI coding agents in parallel. One roster showing every session's summary and PR status, tmux-backed session persistence, git-worktree isolation, one-click PRs, and mobile push with remote reply.
- **[MulmoTerminal manual](https://receptron.github.io/mulmoterminal/)** — setup, workflows, feature reference, configuration, mobile notifications, and alternative / local model providers. Available in English and Japanese.

## License

MIT
