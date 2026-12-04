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
  name: "GUIChatPluginChart",
  // Externalized so the plugin and host share ONE instance: `@mulmoclaude/core`
  // + `vue` + `gui-chat-protocol/vue` for the injected PLUGIN_RUNTIME_KEY Symbol,
  // and `echarts` (with the `echarts/lib/…` paths echarts-gl and the word cloud extension
  // import, and both of those) so the host's single charting engine is the one they register with.
  external: [
    /^@mulmoclaude\/core/,
    "vue",
    "gui-chat-protocol",
    "gui-chat-protocol/vue",
    "echarts",
    /^echarts\//,
    "echarts-stat",
    "echarts-gl",
    "@modernized/echarts-wordcloud",
  ],
  globals: { vue: "Vue", echarts: "echarts", "echarts-stat": "ecStat" },
});
