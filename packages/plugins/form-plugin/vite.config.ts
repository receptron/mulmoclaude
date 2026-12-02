import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";
import { createVuePluginConfig } from "../../../scripts/lib/pluginViteConfig.ts";

export default createVuePluginConfig({
  plugins: [vue(), tailwindcss()],
  entry: {
    index: resolve(import.meta.dirname, "src/index.ts"),
    core: resolve(import.meta.dirname, "src/core/index.ts"),
    vue: resolve(import.meta.dirname, "src/vue/index.ts"),
  },
  name: "GUIChatPluginForm",
  // gui-chat-protocol is externalized (not bundled) so the plugin and host
  // share ONE module instance — critical for the injected PLUGIN_RUNTIME_KEY
  // Symbol to match the host's provider.
  external: ["vue", "gui-chat-protocol", "gui-chat-protocol/vue"],
});
