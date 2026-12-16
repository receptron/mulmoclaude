// Served instead of the app to a browser that has not been paired while the
// Docker sandbox is running (#3855). The app itself would load and then fail
// every request, which says nothing about how to fix it. Static: it carries no
// token and no key.

export const UNPAIRED_PAGE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>MulmoClaude — open from the launcher link</title>
<style>
body { font-family: system-ui, sans-serif; max-width: 36rem; margin: 4rem auto; padding: 0 1rem; line-height: 1.6; color: #1f2937; }
code { background: #f3f4f6; padding: 0.1rem 0.3rem; border-radius: 0.25rem; }
</style>
</head>
<body>
<h1>Open MulmoClaude from its link</h1>
<p>This browser has not been paired with MulmoClaude yet. While the Docker sandbox is on, MulmoClaude only signs in a browser that was opened from the link it printed when it started.</p>
<p>Open the link shown in the terminal where you ran <code>npx mulmoclaude</code> — it ends with <code>?pair=…</code>. This browser then stays signed in, including after a restart.</p>
<p>Opened it from the desktop icon? An icon made before this version opens the app without the link. Recreate it with <code>npx mulmoclaude@latest create-shortcut</code> and open MulmoClaude from the new icon.</p>
</body>
</html>
`;
