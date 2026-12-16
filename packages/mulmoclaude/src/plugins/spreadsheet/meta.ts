import { definePluginMeta } from "../meta-types.js";

export const META = definePluginMeta({
  toolName: "presentSpreadsheet",
  apiNamespace: "spreadsheet",
  apiRoutes: {
    /** POST /api/spreadsheet — create a spreadsheet, or edit a saved one when the call names its `path`.
     *  The View's own cell edits are saved through its dispatch (server/plugins/spreadsheet-builtin.ts). */
    create: { method: "POST", path: "" },
  },
  mcpDispatch: "create",
});
