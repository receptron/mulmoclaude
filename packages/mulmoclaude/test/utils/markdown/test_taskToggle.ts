import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { Marked } from "marked";
import { mathExtension } from "@mulmoclaude/markdown-utils/markdown/mathExtension";
import { makeTasksInteractive } from "@mulmoclaude/markdown-utils/markdown/taskList";
import { toggleClickedTask, type TaskToggleResult } from "@mulmoclaude/markdown-utils/markdown/taskToggle";

const { document } = new JSDOM("<!doctype html><body></body>").window;

type Render = (source: string) => string;

function renderWith(parser: Marked): Render {
  return (source) => {
    const html = parser.parse(source);
    assert.ok(typeof html === "string");
    return makeTasksInteractive(html);
  };
}

const renderPlain = renderWith(new Marked());

function renderedTasks(source: string, render: Render): { root: HTMLElement; inputs: HTMLInputElement[] } {
  const root = document.createElement("div");
  root.innerHTML = render(source);
  return { root, inputs: [...root.querySelectorAll<HTMLInputElement>("input.md-task")] };
}

function click(source: string, taskIndex: number, render: Render = renderPlain): TaskToggleResult {
  const { root, inputs } = renderedTasks(source, render);
  const target = inputs[taskIndex];
  assert.ok(target, `expected a rendered checkbox at index ${taskIndex}`);
  target.checked = !target.checked;
  return toggleClickedTask({ target, root, source, render });
}

const checks = (source: string, render: Render): boolean[] => renderedTasks(source, render).inputs.map((input) => input.checked);

const pageWithoutMarks = (source: string): string => renderPlain(source).replaceAll('checked="" ', "");

describe("toggleClickedTask", () => {
  it("toggles the clicked task on and off", () => {
    assert.deepEqual(click("- [ ] a\n- [x] b\n", 0), { status: "toggled", content: "- [x] a\n- [x] b\n" });
    assert.deepEqual(click("- [ ] a\n- [x] b\n", 1), { status: "toggled", content: "- [ ] a\n- [ ] b\n" });
  });

  it("skips a target that is not one of the rendered tasks", () => {
    const { root } = renderedTasks("- [ ] a", renderPlain);
    const target = document.createElement("input");
    assert.deepEqual(toggleClickedTask({ target, root, source: "- [ ] a", render: renderPlain }), { status: "skip" });
  });

  it("refuses when the document on screen is not the source", () => {
    const { root, inputs } = renderedTasks("- [ ] a", renderPlain);
    const [target] = inputs;
    assert.ok(target);
    assert.deepEqual(toggleClickedTask({ target, root, source: "- [ ] a\n- [ ] b", render: renderPlain }), { status: "mismatch" });
  });
});

describe("toggleClickedTask — task-shaped lines that render no checkbox", () => {
  const literals = [
    "    - [ ] indented code",
    "    - [\t] indented code with a tab",
    "<div>\n- [ ] inside html\n</div>",
    "<div>\n- [\u3000] wide space\n</div>",
  ];

  literals.forEach((literal) => {
    it(`toggles the task after ${JSON.stringify(literal)}`, () => {
      assert.deepEqual(click(`${literal}\n\ntext\n\n- [ ] real`, 0), { status: "toggled", content: `${literal}\n\ntext\n\n- [x] real` });
    });

    it(`toggles the task before ${JSON.stringify(literal)}`, () => {
      assert.deepEqual(click(`- [ ] real\n\ntext\n\n${literal}`, 0), { status: "toggled", content: `- [x] real\n\ntext\n\n${literal}` });
    });

    it(`does not edit ${JSON.stringify(literal)} in place of a task the walker misses`, () => {
      assert.deepEqual(click(`${literal}\n\ntext\n\n- - [ ] nested on one line`, 0), { status: "mismatch" });
    });
  });
});

describe("toggleClickedTask — markers", () => {
  ["\t", "\f", "\u00a0", "\u3000"].forEach((space) => {
    it(`toggles a task marked with ${JSON.stringify(space)}, and the one after it`, () => {
      const source = `- [${space}] first\n- [ ] second\n`;
      assert.deepEqual(click(source, 0), { status: "toggled", content: "- [x] first\n- [ ] second\n" });
      assert.deepEqual(click(source, 1), { status: "toggled", content: `- [${space}] first\n- [x] second\n` });
    });
  });

  ["- [ ]", "- [ ] ", "- [ ]no-space", "- [ ]\r"].forEach((line) => {
    it(`toggles tasks around ${JSON.stringify(line)}, which renders no checkbox`, () => {
      const source = `- [ ] before\n${line}\n- [ ] after\n`;
      assert.deepEqual(click(source, 0), { status: "toggled", content: `- [x] before\n${line}\n- [ ] after\n` });
      assert.deepEqual(click(source, 1), { status: "toggled", content: `- [ ] before\n${line}\n- [x] after\n` });
    });
  });

  it("toggles a task between two code examples only the wider marker rule counts", () => {
    const source = "    - [\t] code\n\ntext\n\n- [ ] real\n\ntext\n\n    - [\t] code";
    assert.deepEqual(click(source, 0), { status: "toggled", content: source.replace("- [ ] real", "- [x] real") });
  });
});

describe("toggleClickedTask — checkboxes on screen that are not the source's tasks", () => {
  const source = '<template>\n\n- [ ] hidden\n\n</template>\n\n- [ ] visible\n\n<input disabled="" type="checkbox">';

  it("does not edit a task the page does not show", () => {
    assert.equal(renderedTasks(source, renderPlain).inputs.length, 2, "the counts must agree for this case to mean anything");
    const result = click(source, 0);
    assert.notDeepEqual(result, { status: "toggled", content: source.replace("- [ ] hidden", "- [x] hidden") });
  });

  it("does not break a link definition to put another checkbox in the clicked one's place", () => {
    const swap = "- [x]: https://example.org\n\n![<textarea>][x]\n\n- - [x] A\n\n<template>\n</textarea>\n\n- [ ] B";
    assert.equal(renderedTasks(swap, renderPlain).inputs.length, 1);
    assert.deepEqual(click(swap, 0), { status: "mismatch" });
    const inverse = swap.replace("- - [x] A", "- - [ ] A").replace("- [ ] B", "- [x] B");
    assert.deepEqual(click(inverse, 0), { status: "mismatch" });
  });

  it("refuses a click on a checkbox written as raw html", () => {
    assert.deepEqual(click(source, 1), { status: "mismatch" });
  });
});

it("toggleClickedTask judges by the given rendering, not by a default parser", () => {
  const render = renderWith(new Marked(mathExtension));
  const source = "$$\n- [ ] math\n$$\n\n- [ ] real\n\n- - [ ] nested";
  assert.deepEqual(click(source, 1, render), { status: "mismatch" });
  const first = click(source, 0, render);
  assert.ok(first.status !== "toggled" || first.content === source.replace("- [ ] real", "- [x] real"));
});

describe("toggleClickedTask — generated documents", () => {
  const SEED = 3920;
  const DOCUMENT_COUNT = 400;
  const MAX_BLOCKS = 6;
  const BLOCKS = [
    "- [ ] open",
    "- [x] done",
    "- [\t] tab",
    "- [\u00a0] no-break",
    "  - [ ] nested",
    "    - [ ] deep",
    "- - [ ] one line",
    "- [ ]",
    "> - [X] quoted",
    "1. [ ] ordered",
    "text",
    "",
    "```\n- [ ] fenced\n```",
    "<div>\n- [ ] html\n</div>",
    "<template>\n\n- [ ] hidden\n\n</template>\n",
    '<input disabled="" type="checkbox">',
    "- [x]: https://example.org\n",
    "![<textarea>][x]\n",
    "</textarea>\n",
  ];

  const nextRandom = (state: number): number => (Math.imul(state, 1664525) + 1013904223) >>> 0;

  function generateDocuments(): string[] {
    const cursor = { state: SEED };
    const pick = (limit: number): number => {
      cursor.state = nextRandom(cursor.state);
      return Math.floor((cursor.state / 2 ** 32) * limit);
    };
    return Array.from({ length: DOCUMENT_COUNT }, () => Array.from({ length: 1 + pick(MAX_BLOCKS) }, () => BLOCKS[pick(BLOCKS.length)] ?? "").join("\n"));
  }

  it(`changes the clicked checkbox and no other, or refuses (seed ${SEED})`, () => {
    const outcomes = { toggled: 0, mismatch: 0, skip: 0 };
    generateDocuments().forEach((source) => {
      const before = checks(source, renderPlain);
      before.forEach((_, taskIndex) => {
        const result = click(source, taskIndex);
        outcomes[result.status] += 1;
        if (result.status !== "toggled") return;
        const expected = before.map((checked, index) => (index === taskIndex ? !checked : checked));
        assert.deepEqual(checks(result.content, renderPlain), expected, `task ${taskIndex} of ${JSON.stringify(source)}`);
        assert.equal(pageWithoutMarks(result.content), pageWithoutMarks(source), `task ${taskIndex} of ${JSON.stringify(source)}`);
      });
    });
    assert.ok(outcomes.toggled > 0 && outcomes.mismatch > 0, `the documents must reach both outcomes: ${JSON.stringify(outcomes)}`);
  });
});
