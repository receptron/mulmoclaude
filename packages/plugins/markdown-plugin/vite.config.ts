import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";
import { createVuePluginConfig } from "../../../scripts/lib/pluginViteConfig.ts";
import { noBundledPeers } from "../../../scripts/lib/noBundledPeers.ts";

export default createVuePluginConfig({
  plugins: [noBundledPeers(), vue(), tailwindcss()],
  entry: {
    index: resolve(import.meta.dirname, "src/index.ts"),
    core: resolve(import.meta.dirname, "src/core/index.ts"),
    vue: resolve(import.meta.dirname, "src/vue/index.ts"),
  },
  name: "GUIChatPluginMarkdown",
  // Externalise the host-shared / heavy deps so the host bundles a single copy.
  // gui-chat-protocol MUST be external so the injected PLUGIN_RUNTIME_KEY Symbol
  // matches the host's provider. `@mulmoclaude/markdown-utils` too: it pulls in
  // mermaid and MathJax (its peers), and bundling it here gave a host that also
  // renders markdown a second copy of both.
  external: [
    /^@mulmoclaude\/core/,
    /^@mulmoclaude\/markdown-utils(\/|$)/,
    "vue",
    "gui-chat-protocol",
    "gui-chat-protocol/vue",
    "marked",
    "js-yaml",
    "@marp-team/marp-core",
    // CodeMirror keeps identity in module state (facets, the state field
    // registry), so a host that also uses it must resolve one copy.
    /^@codemirror\//,
  ],
});
