// The demo data the welcome offers to add to a fresh workspace (#1037 A-5): a todo collection with a few
// items, a wiki page, and a document — ordinary files the user can edit or delete like any other.
// English only. Pure: the workspace-relative path and the content of each file.

export interface DemoFile {
  /** Workspace-relative, `/`-separated. */
  path: string;
  content: string;
}

export const DEMO_COLLECTION_SLUG = "sample-todos";

const TODO_SCHEMA = {
  title: "Sample todos",
  icon: "checklist",
  dataPath: "data/sample-todos/items",
  primaryKey: "id",
  fields: {
    id: { type: "string", label: "ID", primary: true, required: true },
    done: { type: "toggle", label: "Done", field: "status", onValue: "done", offValue: "todo" },
    text: { type: "string", label: "Task", required: true },
    status: { type: "enum", label: "Status", values: ["todo", "doing", "done"], required: true },
    dueDate: { type: "date", label: "Due" },
  },
  displayField: "text",
  kanbanField: "status",
  calendarField: "dueDate",
  completionField: "status",
  completionDoneValues: ["done"],
};

const TODO_SKILL = `---
name: ${DEMO_COLLECTION_SLUG}
description: A sample todo list added from the welcome, to try collections. Use when the user asks about the sample todos.
---

# Sample todos

A collection added from MulmoClaude's welcome to show what a collection is. Records are in
\`data/sample-todos/items/<id>.json\`; read and write them with the \`manageCollection\` tool.
The user may edit or delete this collection like any other.
`;

const todo = (itemId: string, text: string, status: string) => ({ id: itemId, text, status });

const TODOS = [
  todo("try-a-role", "Pick a role at the top of the chat and ask it something", "todo"),
  todo("open-help", "Open the help from the ? button", "doing"),
  todo("add-sample", "Add the sample data from the welcome", "done"),
];

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

const wikiPage = (date: string): string => `---
title: Welcome to MulmoClaude
created: ${date}
updated: ${date}
tags: [sample, getting-started]
---

# Welcome to MulmoClaude

A sample wiki page. The wiki is a set of Markdown pages that Claude writes and keeps linked as you
add sources and ask questions.

- Ask "add this article to the wiki" with a link, and Claude files it into pages like this one.
- Ask a question, and Claude answers from what the wiki holds.

Edit or delete this page whenever you like.
`;

// The catalog line format of config/helps/wiki.md: link, summary, tags matching the page's frontmatter, date.
const wikiIndex = (date: string): string => `# Wiki Index

- [Welcome to MulmoClaude](pages/welcome-to-mulmoclaude.md) — a sample page #sample #getting-started (${date})
`;

const DOCUMENT = `# A sample document

Claude writes documents like this one into \`artifacts/documents/\` and shows them in the canvas.
Ask for a summary, a plan or a report, and it arrives as a file you can keep, edit and share.

Edit or delete this document whenever you like.
`;

/** Every demo file, dated `date` (YYYY-MM-DD) where a file carries a date. Those already in the workspace
 *  are left as they are, so adding twice changes nothing. */
export const demoFiles = (date: string): readonly DemoFile[] => [
  { path: `data/skills/${DEMO_COLLECTION_SLUG}/SKILL.md`, content: TODO_SKILL },
  { path: `data/skills/${DEMO_COLLECTION_SLUG}/schema.json`, content: json(TODO_SCHEMA) },
  // The host discovers collections in .claude/skills; the agent's bridge hook mirrors staging there, and
  // the server writes the mirror itself since no hook runs for it.
  { path: `.claude/skills/${DEMO_COLLECTION_SLUG}/SKILL.md`, content: TODO_SKILL },
  { path: `.claude/skills/${DEMO_COLLECTION_SLUG}/schema.json`, content: json(TODO_SCHEMA) },
  ...TODOS.map((item) => ({ path: `data/sample-todos/items/${item.id}.json`, content: json(item) })),
  { path: "data/wiki/pages/welcome-to-mulmoclaude.md", content: wikiPage(date) },
  { path: "data/wiki/index.md", content: wikiIndex(date) },
  { path: "artifacts/documents/welcome-sample.md", content: DOCUMENT },
];
