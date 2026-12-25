// What a click on a rendered task checkbox does to the markdown source.

import { toggleCandidates } from "./taskList.js";

const TASK_SELECTOR = "input.md-task";

export interface TaskClick {
  target: HTMLInputElement;
  /** The element holding the rendered document. */
  root: HTMLElement;
  /** The markdown `root` was rendered from. */
  source: string;
  /** The rendering that filled `root`, with the same arguments. It must give
   *  the same HTML for the same source, and must not throw. */
  render: (source: string) => string;
}

/** - `toggled` — the edited source to persist.
 *  - `mismatch` — no edit is known to change the clicked checkbox and nothing else;
 *    the caller surfaces the error and reverts the checkbox.
 *  - `skip` — the target is not one of the rendered tasks. */
export type TaskToggleResult = { readonly status: "toggled"; readonly content: string } | { readonly status: "mismatch" } | { readonly status: "skip" };

const tasksIn = (root: ParentNode): HTMLInputElement[] => [...root.querySelectorAll<HTMLInputElement>(TASK_SELECTOR)];

// The attribute, not `.checked`: the click has already flipped the property.
const marksOf = (tasks: HTMLInputElement[]): boolean[] => tasks.map((task) => task.hasAttribute("checked"));

const sameMarks = (left: boolean[], right: boolean[]): boolean => left.length === right.length && left.every((mark, index) => mark === right[index]);

// The page parses the inside of `<noscript>` as text, the document `renderApart`
// uses parses it as markup, so the two can hold different checkboxes.
const PARSED_DIFFERENTLY = /<noscript/i;

interface Rendering {
  /** Which checkboxes are marked, in document order. */
  marks: boolean[];
  /** The page without the clicked checkbox's mark, `<template>` contents included. */
  rest: string;
}

function renderApart(html: string, taskIndex: number, owner: Document): Rendering {
  // A document of its own loads no images and runs no handlers.
  const { body } = owner.implementation.createHTMLDocument("");
  body.innerHTML = html;
  const tasks = tasksIn(body);
  const marks = marksOf(tasks);
  tasks[taskIndex]?.removeAttribute("checked");
  return { marks, rest: body.innerHTML };
}

/** Toggle the clicked task in the source. An edit is returned only if rendering
 *  it changes the mark of the clicked checkbox and nothing else on the page.
 *  Comparing the marks alone would accept an edit that puts another checkbox in
 *  the clicked one's place. */
export function toggleClickedTask({ target, root, source, render }: TaskClick): TaskToggleResult {
  const tasks = tasksIn(root);
  const taskIndex = tasks.indexOf(target);
  if (taskIndex < 0) return { status: "skip" };

  const html = render(source);
  if (PARSED_DIFFERENTLY.test(html)) return { status: "mismatch" };

  const before = renderApart(html, taskIndex, root.ownerDocument);
  if (!sameMarks(marksOf(tasks), before.marks)) return { status: "mismatch" };

  const content = toggleCandidates(source, taskIndex, tasks.length).find((edited) => {
    const after = renderApart(render(edited), taskIndex, root.ownerDocument);
    return after.marks[taskIndex] !== before.marks[taskIndex] && after.rest === before.rest;
  });
  return content === undefined ? { status: "mismatch" } : { status: "toggled", content };
}
