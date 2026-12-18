// `mermaidRender.ts` deliberately renders with mermaid 13's own appearance
// (#3890), so its `initialize` call may carry ONLY the two options below.
// Anything else — a `theme` / `layout` / `look` pin, a spread, a quoted or
// computed key, or a changed value — is rejected, so restyling every diagram
// users already have has to be a visible change to this test. This also
// rejects some harmless forms; that is the price of failing closed.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import typescript from "typescript";

const SOURCE = join(process.cwd(), "packages", "markdown-utils", "src", "markdown", "mermaidRender.ts");

const PERMITTED_OPTIONS: ReadonlyMap<string, string> = new Map([
  ["startOnLoad", "false"],
  ["securityLevel", '"strict"'],
]);

function isInitializeCall(node: typescript.Node): node is typescript.CallExpression {
  return (
    typescript.isCallExpression(node) &&
    typescript.isPropertyAccessExpression(node.expression) &&
    typescript.isIdentifier(node.expression.expression) &&
    node.expression.expression.text === "mermaid" &&
    node.expression.name.text === "initialize"
  );
}

function initializeCalls(sourceFile: typescript.SourceFile): typescript.CallExpression[] {
  const found: typescript.CallExpression[] = [];
  const visit = (node: typescript.Node): void => {
    if (isInitializeCall(node)) found.push(node);
    typescript.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

/** Each property as `name=value` text, or a description of why it is not a plain `identifier: value`. */
function describeProperties(options: typescript.ObjectLiteralExpression, sourceFile: typescript.SourceFile): string[] {
  return options.properties.map((property) => {
    if (!typescript.isPropertyAssignment(property) || !typescript.isIdentifier(property.name)) {
      return `not a plain property: ${property.getText(sourceFile)}`;
    }
    return `${property.name.text}=${property.initializer.getText(sourceFile)}`;
  });
}

function initializeOptions(): string[] {
  const sourceFile = typescript.createSourceFile(SOURCE, readFileSync(SOURCE, "utf8"), typescript.ScriptTarget.Latest, true);
  const calls = initializeCalls(sourceFile);
  assert.equal(calls.length, 1, "mermaidRender.ts must call mermaid.initialize exactly once");
  const [call] = calls;
  assert.equal(call?.arguments.length, 1, "mermaid.initialize must take a single options argument");
  const options = call?.arguments[0];
  assert.ok(options && typescript.isObjectLiteralExpression(options), "mermaid.initialize must be passed an object literal");
  return describeProperties(options, sourceFile);
}

describe("mermaid appearance", () => {
  it('passes only startOnLoad: false and securityLevel: "strict", leaving the look to mermaid 13', () => {
    const expected = [...PERMITTED_OPTIONS].map(([name, value]) => `${name}=${value}`);
    assert.deepEqual([...initializeOptions()].sort(), [...expected].sort());
  });
});
