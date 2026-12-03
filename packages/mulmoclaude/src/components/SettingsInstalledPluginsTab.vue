<template>
  <div class="space-y-3" data-testid="settings-installed-plugins-tab">
    <p class="text-sm text-gray-700">{{ t("settingsModal.installedPluginsTab.intro") }}</p>

    <ul v-if="plugins.length" class="divide-y divide-gray-200 rounded border border-gray-200" data-testid="installed-plugins-list">
      <li v-for="row in plugins" :key="row.name" class="flex items-start gap-3 px-3 py-2">
        <span class="flex-1 text-xs text-gray-700">
          <span class="font-mono text-gray-900">{{ `${row.name}@${row.version}` }}</span>
          <span class="text-gray-500"> · {{ row.source ?? t("settingsModal.installedPluginsTab.noSource") }}</span>
          <span v-if="row.toolName" class="block text-gray-500">{{ t("settingsModal.installedPluginsTab.offers", { tool: row.toolName }) }}</span>
          <span v-else class="block text-amber-700">{{ t("settingsModal.installedPluginsTab.notLoaded") }}</span>
        </span>
        <button
          class="h-8 px-2.5 rounded border border-gray-300 text-xs text-gray-700 hover:bg-gray-100 disabled:opacity-50"
          :disabled="busy"
          :data-testid="`installed-plugins-remove-${row.name}`"
          @click="remove(row)"
        >
          {{ t("settingsModal.installedPluginsTab.remove") }}
        </button>
      </li>
    </ul>
    <p v-else-if="loaded" class="text-xs text-gray-500" data-testid="installed-plugins-empty">{{ t("settingsModal.installedPluginsTab.none") }}</p>
    <p v-if="ledgerPath" class="break-all font-mono text-[11px] text-gray-500">{{ ledgerPath }}</p>

    <div class="space-y-1.5 pt-2">
      <p class="text-xs text-gray-700">
        <strong class="block text-gray-900">{{ t("settingsModal.installedPluginsTab.add") }}</strong>
        {{ t("settingsModal.installedPluginsTab.addHint") }}
      </p>
      <div class="flex items-center gap-2">
        <input
          v-model="source"
          class="h-8 flex-1 rounded border border-gray-300 px-2 font-mono text-sm"
          data-testid="installed-plugins-source"
          :disabled="busy"
          placeholder="@scope/name  ·  github:owner/repo#v1.0.0"
          :aria-label="t('settingsModal.installedPluginsTab.add')"
          spellcheck="false"
          @keydown.enter="!busy && source.trim() && check()"
        />
        <button
          class="h-8 px-2.5 rounded border border-gray-300 text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-50"
          data-testid="installed-plugins-check"
          :disabled="busy || !source.trim()"
          @click="check"
        >
          {{ t("settingsModal.installedPluginsTab.check") }}
        </button>
      </div>
    </div>

    <div class="space-y-1.5 pt-2">
      <p class="text-xs text-gray-700">
        <strong class="block text-gray-900">{{ t("settingsModal.installedPluginsTab.create") }}</strong>
        {{ t("settingsModal.installedPluginsTab.createHint") }}
      </p>
      <button
        class="h-8 px-2.5 rounded border border-gray-300 text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-50"
        data-testid="installed-plugins-create"
        :disabled="busy"
        @click="startCreating"
      >
        {{ t("settingsModal.installedPluginsTab.createButton") }}
      </button>
    </div>

    <div v-if="plan" class="rounded border border-gray-200 bg-gray-50 p-3 space-y-1" data-testid="installed-plugins-plan">
      <p class="text-xs text-gray-900">
        <span class="font-mono">{{ `${plan.name}@${plan.version}` }}</span>
        <span class="text-gray-500"> · {{ plan.source }}</span>
      </p>
      <p v-if="plan.replaces" class="text-xs text-gray-700">{{ t("settingsModal.installedPluginsTab.replaces", { version: plan.replaces.version }) }}</p>
      <p class="text-xs text-gray-700">{{ t("settingsModal.installedPluginsTab.notRunNow") }}</p>
      <div class="flex items-center gap-2 pt-1">
        <button
          class="h-8 px-2.5 rounded bg-blue-600 text-sm text-white hover:bg-blue-700 disabled:opacity-50"
          data-testid="installed-plugins-install"
          :disabled="busy"
          @click="install(plan)"
        >
          {{ t("settingsModal.installedPluginsTab.install") }}
        </button>
        <button
          class="h-8 px-2.5 rounded border border-gray-300 text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-50"
          data-testid="installed-plugins-cancel"
          :disabled="busy"
          @click="plan = null"
        >
          {{ t("settingsModal.installedPluginsTab.cancel") }}
        </button>
      </div>
    </div>

    <p v-if="busy" class="text-xs text-gray-500" data-testid="installed-plugins-busy">{{ t("settingsModal.installedPluginsTab.working") }}</p>
    <p v-if="changed" class="text-xs font-semibold text-amber-700" data-testid="installed-plugins-restart">
      {{ t("settingsModal.installedPluginsTab.restart") }}
    </p>
    <p v-if="error" class="text-sm text-red-700" role="alert" data-testid="installed-plugins-error">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
// Settings → Installed plugins (#3703): the workspace ledger MulmoTerminal shares, what each entry
// offers, and the two-step install — Check shows what would be installed, Install takes exactly that.
// The server reads the ledger again after any change (here, the command, MulmoTerminal), and this list
// follows when told so — a row reads "not loaded" only until then.
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { InstalledPluginRow, InstallPlanView } from "../config/installedPlugins";
import { activatePluginCreateSkill, checkPlugin, installPlugin, listInstalledPlugins, removePlugin } from "../utils/installedPluginsApi";
import { usePubSub } from "../composables/usePubSub";
import { PUBSUB_CHANNELS } from "../config/pubsubChannels";

const { t } = useI18n();
const emit = defineEmits<{ "create-plugin": [] }>();

const plugins = ref<InstalledPluginRow[]>([]);
const ledgerPath = ref("");
const source = ref("");
const plan = ref<InstallPlanView | null>(null);
// What was typed when Check ran. Install sends this back, not the plan's `source`: that is the
// ledger's label (`npm:name@1.2.3`), which core does not parse as an install source.
const checkedInput = ref("");
const busy = ref(false);
// The alert line shows an action's error first; a list read's error stays until a later read
// succeeds, so a successful action never hides that the list is stale.
const actionError = ref<string | null>(null);
const readError = ref<string | null>(null);
const error = computed(() => actionError.value ?? readError.value);
const changed = ref(false);
// Set once a list has been read: an unreadable ledger is an error, not an empty one.
const loaded = ref(false);

// A plan belongs to what was typed when Check ran: editing the field withdraws it, and the field is
// locked while Check runs, so the field and the Install button never name two different packages.
watch(source, (typed) => {
  if (plan.value && typed.trim() !== checkedInput.value) plan.value = null;
});

// Counts list reads, so only the newest one is applied: the read on opening can answer after the
// read that follows an install, and must not put the older list back.
const listReads = ref(0);

/** Reads the list again. A read a newer one overtook changes nothing, not even the read error. */
async function refresh(): Promise<void> {
  const read = ++listReads.value;
  const listed = await listInstalledPlugins();
  if (read !== listReads.value) return;
  if (!listed.ok) {
    readError.value = listed.error;
    return;
  }
  plugins.value = listed.value.plugins;
  ledgerPath.value = listed.value.ledgerPath;
  loaded.value = true;
  readError.value = null;
}

/** Runs one server change with the controls held, keeping its error for the alert line. */
async function run(work: () => Promise<string | null>): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  actionError.value = null;
  actionError.value = await work();
  busy.value = false;
}

const check = () =>
  run(async () => {
    plan.value = null;
    const input = source.value.trim();
    const answer = await checkPlugin(input);
    if (!answer.ok) return answer.error;
    checkedInput.value = input;
    plan.value = answer.value;
    return null;
  });

// A refused install (the plan changed, or another change was running) withdraws the plan, so the next
// Install always follows a fresh Check.
const install = (checked: InstallPlanView) =>
  run(async () => {
    const answer = await installPlugin(checkedInput.value, checked);
    plan.value = null;
    if (!answer.ok) return answer.error;
    source.value = "";
    changed.value = true;
    await refresh();
    return null;
  });

const remove = (row: InstalledPluginRow) =>
  run(async () => {
    if (!window.confirm(t("settingsModal.installedPluginsTab.confirmRemove", { name: row.name }))) return null;
    const answer = await removePlugin(row.name);
    if (!answer.ok) return answer.error;
    changed.value = true;
    await refresh();
    return null;
  });

// Activates the plugin-create skill, then asks the page to start a chat with it.
const startCreating = () =>
  run(async () => {
    const answer = await activatePluginCreateSkill();
    if (!answer.ok) return answer.error;
    emit("create-plugin");
    return null;
  });

onMounted(() => refresh());

// Read again when the server says the ledger changed, and on every reconnect: a change made while
// the socket was down sends no event.
const { subscribe, onReconnect } = usePubSub();
const stopListening = subscribe(PUBSUB_CHANNELS.installedPluginsChanged, () => {
  void refresh();
});
const stopReconnect = onReconnect(() => {
  void refresh();
});
onUnmounted(() => {
  stopListening();
  stopReconnect();
});
</script>
