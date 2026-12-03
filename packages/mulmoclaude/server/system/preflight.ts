// What the top bar's status indicator reports (#1037 A-6), from facts the route gathers. Pure.
import type { PreflightCheck } from "../../src/config/preflight.js";

export interface PreflightFacts {
  workspaceWritable: boolean;
  /** The user's MCP servers left out because a required setting is missing, or null when mcp.json could not be read. */
  mcpSkipped: string[] | null;
  geminiAvailable: boolean;
}

export function buildPreflight(facts: PreflightFacts): PreflightCheck[] {
  const workspace: PreflightCheck = { id: "workspace", level: facts.workspaceWritable ? "ok" : "error", items: [] };
  const mcp: PreflightCheck =
    facts.mcpSkipped === null
      ? { id: "mcp", level: "error", items: [] }
      : { id: "mcp", level: facts.mcpSkipped.length > 0 ? "warn" : "ok", items: [...facts.mcpSkipped].sort() };
  // Gemini is optional (image generation and a few tools), so a missing key is a warning only.
  const gemini: PreflightCheck = { id: "gemini", level: facts.geminiAvailable ? "ok" : "warn", items: [] };
  return [workspace, mcp, gemini];
}
