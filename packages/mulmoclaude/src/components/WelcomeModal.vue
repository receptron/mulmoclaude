<template>
  <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" data-testid="welcome-modal" @click.self="emit('close')">
    <div
      class="w-full max-w-xl max-h-full overflow-y-auto rounded-lg bg-white shadow-xl p-5 space-y-4"
      role="dialog"
      aria-modal="true"
      :aria-label="t('welcome.title')"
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
              <span v-if="describe(role)" class="text-gray-600"> — {{ describe(role) }}</span>
            </span>
          </li>
        </ul>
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

      <div class="flex flex-wrap items-center gap-2 pt-1">
        <button class="h-8 px-3 rounded bg-blue-600 text-sm text-white hover:bg-blue-700" data-testid="welcome-start" @click="emit('close')">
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
import { computed, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { Role } from "../config/roles";
import { ROLE_ICON_CONTAINMENT } from "../utils/role/icon";
import { roleDescription } from "../utils/role/description";
import { usePreflight } from "../composables/usePreflight";

const props = defineProps<{ open: boolean; roles: Role[] }>();
const emit = defineEmits<{ close: []; openHelp: []; openSettings: [] }>();
const { t, te } = useI18n();

const shownRoles = computed(() => props.roles.filter((role) => !role.isDebugRole));
const describe = (role: Role): string => roleDescription(role, { has: (key) => te(key), translate: (key) => t(key) });

const { checks, loaded: setupLoaded, level: setupLevel, refresh } = usePreflight();
const setupProblems = computed(() => checks.value.filter((check) => check.level !== "ok"));
watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) void refresh();
  },
  { immediate: true },
);
</script>
