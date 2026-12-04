<template>
  <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" data-testid="welcome-modal" @click.self="emit('close')">
    <div
      ref="dialogRef"
      class="w-full max-w-xl max-h-full overflow-y-auto rounded-lg bg-white shadow-xl p-5 space-y-4"
      role="dialog"
      aria-modal="true"
      :aria-label="t('welcome.title')"
      @keydown="onKeydown"
    >
      <div>
        <h2 class="text-lg font-semibold text-gray-900">{{ t("welcome.title") }}</h2>
        <p class="mt-1 text-sm text-gray-700">{{ t("welcome.intro") }}</p>
      </div>

      <section>
        <h3 class="text-sm font-semibold text-gray-900">{{ t("welcome.rolesTitle") }}</h3>
        <p class="text-xs text-gray-500">{{ t("welcome.rolesHint") }}</p>
        <ul class="mt-2 space-y-1.5" data-testid="welcome-roles">
          <li v-for="role in shownRoles" :key="role.id" class="flex items-start gap-2 text-sm">
            <span class="material-icons text-base text-gray-500" :class="ROLE_ICON_CONTAINMENT" aria-hidden="true">{{ role.icon }}</span>
            <span>
              <span class="font-medium text-gray-900">{{ role.name }}</span>
              <span v-if="describe(role)" class="block text-gray-600">{{ describe(role) }}</span>
            </span>
          </li>
        </ul>
      </section>

      <section v-if="tryQueries.length > 0">
        <h3 class="text-sm font-semibold text-gray-900">{{ t("welcome.tryTitle") }}</h3>
        <div class="mt-1.5 flex flex-wrap gap-1.5" data-testid="welcome-queries">
          <button
            v-for="query in tryQueries"
            :key="query"
            class="text-xs bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-full px-3 py-1 border border-gray-300"
            @click="emit('ask', query)"
          >
            {{ query }}
          </button>
        </div>
      </section>

      <section v-if="setupLoaded">
        <h3 class="text-sm font-semibold text-gray-900">{{ t("welcome.setupTitle") }}</h3>
        <p v-if="setupLevel === 'ok'" class="text-xs text-gray-600" data-testid="welcome-setup-ok">{{ t("welcome.setupOk") }}</p>
        <ul v-else class="mt-1 space-y-1" data-testid="welcome-setup">
          <li v-for="check in setupProblems" :key="check.id" class="text-xs text-gray-700">
            {{ t(`preflight.${check.id}.${check.level}`, { items: check.items.join(", ") }) }}
          </li>
        </ul>
      </section>

      <section>
        <h3 class="text-sm font-semibold text-gray-900">{{ t("welcome.demoTitle") }}</h3>
        <p class="text-xs text-gray-600">{{ t("welcome.demoHint") }}</p>
        <button
          class="mt-1.5 h-8 px-3 rounded border border-gray-300 text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-50"
          data-testid="welcome-demo"
          :disabled="demo.state === 'adding'"
          @click="addDemo"
        >
          {{ t("welcome.demoButton") }}
        </button>
        <p v-if="demo.state === 'added'" class="mt-1 text-xs text-gray-700" role="status" data-testid="welcome-demo-result">
          {{ demoMessage }}
        </p>
        <p v-if="demo.state === 'failed'" class="mt-1 text-xs text-red-700" role="alert" data-testid="welcome-demo-error">{{ demo.error }}</p>
      </section>

      <div class="flex flex-wrap items-center gap-2 pt-1">
        <button ref="startRef" class="h-8 px-3 rounded bg-blue-600 text-sm text-white hover:bg-blue-700" data-testid="welcome-start" @click="emit('close')">
          {{ t("welcome.start") }}
        </button>
        <button class="h-8 px-3 rounded border border-gray-300 text-sm text-gray-700 hover:bg-gray-100" data-testid="welcome-help" @click="emit('openHelp')">
          {{ t("welcome.openHelp") }}
        </button>
        <button
          v-if="setupLoaded && setupLevel !== 'ok'"
          class="h-8 px-3 rounded border border-gray-300 text-sm text-gray-700 hover:bg-gray-100"
          data-testid="welcome-settings"
          @click="emit('openSettings')"
        >
          {{ t("preflight.openSettings") }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// The first-run welcome (#1037 A-1): what MulmoClaude is, what each role is for, what is not set up
// yet, and where the help is. Shown by App.vue through useWelcome.
import { computed, nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { Role } from "../config/roles";
import { ROLE_ICON_CONTAINMENT } from "../utils/role/icon";
import { roleDescription } from "../utils/role/description";
import { usePreflight } from "../composables/usePreflight";
import { API_ROUTES } from "../config/apiRoutes";
import { apiPost } from "../utils/api";
import { isRecord } from "../utils/types";

const props = defineProps<{ open: boolean; roles: Role[]; queries: string[] }>();
const emit = defineEmits<{ close: []; openHelp: []; openSettings: []; ask: [query: string] }>();
const { t, te } = useI18n();

const shownRoles = computed(() => props.roles.filter((role) => !role.isDebugRole));
// A few of the current role's starter questions; clicking one closes the welcome and asks it.
const TRY_QUERY_COUNT = 3;
const tryQueries = computed(() => props.queries.slice(0, TRY_QUERY_COUNT));
const describe = (role: Role): string => roleDescription(role, { has: (key) => te(key), translate: (key) => t(key) });

const { checks, loaded: setupLoaded, level: setupLevel, refresh } = usePreflight();
const setupProblems = computed(() => checks.value.filter((check) => check.level !== "ok"));

// Demo data: ordinary files the user can edit or delete; adding twice changes nothing.
const demo = ref<{ state: "idle" | "adding" | "added" | "failed"; created: number; skipped: number; error: string }>({
  state: "idle",
  created: 0,
  skipped: 0,
  error: "",
});
// All added, some added beside files already there, or nothing to add.
const demoMessage = computed(() => {
  const { created, skipped } = demo.value;
  if (created === 0) return t("welcome.demoAlreadyThere");
  return skipped === 0 ? t("welcome.demoAdded") : t("welcome.demoPartly", { created, skipped });
});
async function addDemo(): Promise<void> {
  demo.value = { state: "adding", created: 0, skipped: 0, error: "" };
  const answer = await apiPost<unknown>(API_ROUTES.welcome.demo);
  if (!answer.ok) {
    demo.value = { state: "failed", created: 0, skipped: 0, error: answer.error };
    return;
  }
  const count = (key: string): number => (isRecord(answer.data) && Array.isArray(answer.data[key]) ? answer.data[key].length : 0);
  demo.value = { state: "added", created: count("created"), skipped: count("skipped"), error: "" };
}

// A modal dialog: focus moves in on open, stays inside while open, and returns where it was on close.
const dialogRef = ref<HTMLDivElement | null>(null);
const startRef = ref<HTMLButtonElement | null>(null);
const returnFocus: { to: HTMLElement | null } = { to: null };

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      void refresh();
      returnFocus.to = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      void nextTick(() => startRef.value?.focus());
    } else {
      returnFocus.to?.focus();
      returnFocus.to = null;
    }
  },
  { immediate: true },
);

const focusables = (): HTMLElement[] => [...(dialogRef.value?.querySelectorAll<HTMLElement>("button:not([disabled]), a[href]") ?? [])];

function keepTabInside(event: KeyboardEvent): void {
  const items = focusables();
  const [first] = items;
  const last = items[items.length - 1];
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.preventDefault();
    emit("close");
  } else if (event.key === "Tab") keepTabInside(event);
}
</script>
