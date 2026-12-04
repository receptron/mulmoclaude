import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";
import { createVuePluginConfig } from "../../../scripts/lib/pluginViteConfig.ts";
import { noBundledPeers } from "../../../scripts/lib/noBundledPeers.ts";

// Two entries: the server-only `.`/core (executeHtml + dispatch, imported by the
// host server build) and the browser `./vue` (View/Preview). `vue` +
// `gui-chat-protocol/vue` are externalised so the plugin and host share ONE
// instance (the injected PLUGIN_RUNTIME_KEY Symbol must match). Mirrors
// chart-plugin's config.
export default createVuePluginConfig({
  plugins: [noBundledPeers(), vue(), tailwindcss()],
  entry: {
    index: resolve(import.meta.dirname, "src/index.ts"),
    core: resolve(import.meta.dirname, "src/core/index.ts"),
    vue: resolve(import.meta.dirname, "src/vue/index.ts"),
  },
  name: "GUIChatPluginHtml",
  external: [/^@mulmoclaude\/core/, "vue", "gui-chat-protocol", "gui-chat-protocol/vue"],
});
