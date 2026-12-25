// What a click on a rendered task checkbox does to the markdown source.

import { toggleCandidates } from "./taskList.js";

const TASK_SELECTOR = "input.md-task";

export interface TaskClick {
  target: HTMLInputElement;
  /** The element holding the rendered document. */
  root: HTMLElement;
  /** The markdown `root` was rendered from. */
  source: string;
  /** The rendering that filled `root`, with the same arguments. */
  render: (source: string) => string;
}

/** - `toggled` — the edited source to persist.
 *  - `mismatch` — no edit shows up as a change of the clicked checkbox alone;
 *    the caller surfaces the error and reverts the checkbox.
 *  - `skip` — the target is not one of the rendered tasks. */
export type TaskToggleResult = { readonly status: "toggled"; readonly content: string } | { readonly status: "mismatch" } | { readonly status: "skip" };

const renderedTasks = (root: HTMLElement): HTMLInputElement[] => [...root.querySelectorAll<HTMLInputElement>(TASK_SELECTOR)];

// The attribute, not `.checked`: the click has already flipped the property.
const checkedAsRendered = (inputs: HTMLInputElement[]): boolean[] => inputs.map((input) => input.hasAttribute("checked"));

function checkedAfterRendering(html: string, owner: Document): boolean[] {
  // A document of its own loads no images and runs no handlers.
  const { body } = owner.implementation.createHTMLDocument("");
  body.innerHTML = html;
  return checkedAsRendered(renderedTasks(body));
}

const isOnlyChange = (before: boolean[], after: boolean[], changedIndex: number): boolean =>
  before.length === after.length && before.every((checked, index) => (checked !== after[index]) === (index === changedIndex));

/** Toggle the clicked task in the source. An edit is returned only if rendering
 *  it changes the clicked checkbox and no other. */
export function toggleClickedTask({ target, root, source, render }: TaskClick): TaskToggleResult {
  const inputs = renderedTasks(root);
  const taskIndex = inputs.indexOf(target);
  if (taskIndex < 0) return { status: "skip" };

  const before = checkedAsRendered(inputs);
  const content = toggleCandidates(source, taskIndex, inputs.length).find((edited) =>
    isOnlyChange(before, checkedAfterRendering(render(edited), root.ownerDocument), taskIndex),
  );
  return content === undefined ? { status: "mismatch" } : { status: "toggled", content };
}
