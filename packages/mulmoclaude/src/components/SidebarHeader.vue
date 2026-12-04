<template>
  <div class="flex items-center gap-2">
    <button
      type="button"
      class="flex items-center gap-2 -my-1 -ml-1 py-1 pl-1 pr-1 rounded hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
      data-testid="app-home-btn"
      :title="t('sidebarHeader.home')"
      :aria-label="t('sidebarHeader.home')"
      @click="emit('home')"
    >
      <img :src="logoUrl" alt="" class="h-[50px] w-auto -my-3.5 -ml-3 rounded object-contain shrink-0" />
      <!-- span, not h1: `<h1>` inside `<button>` is invalid HTML, and
           the brand label here is a clickable logo, not a page heading. -->
      <span data-testid="app-title" class="text-sm font-semibold text-gray-800" :style="titleStyle">MulmoClaude</span>
    </button>
    <div class="flex gap-0.5">
      <LockStatusPopup
        ref="lockPopup"
        :sandbox-enabled="sandboxEnabled"
        :open="lockPopupOpen"
        @update:open="lockPopupOpen = $event"
        @test-query="(q) => emit('testQuery', q)"
      />
      <NotificationBell :force-close="lockPopupOpen" @update:open="onNotificationOpen" />
      <RemoteHostControl />
      <button
        class="h-8 w-8 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
        data-testid="today-journal-btn"
        :title="t('sidebarHeader.todayJournal')"
        :aria-label="t('sidebarHeader.todayJournal')"
        :disabled="todayJournalLoading"
        @click="openLatestDaily"
      >
        <span class="material-icons">today</span>
      </button>
      <PreflightIndicator @open-settings="emit('openSettings')" />
      <div class="relative">
        <button
          ref="helpButtonRef"
          class="h-8 w-8 flex items-center justify-center rounded text-gray-400 hover:text-gray-700"
          data-testid="help-btn"
          :title="t('sidebarHeader.help')"
          :aria-label="t('sidebarHeader.help')"
          :aria-expanded="helpMenuOpen"
          aria-haspopup="menu"
          @click="toggleHelpMenu"
        >
          <span class="material-icons">help_outline</span>
        </button>
        <div
          v-if="helpMenuOpen"
          ref="helpMenuRef"
          role="menu"
          class="absolute right-0 top-full mt-1 z-50 w-48 bg-white border border-gray-200 rounded-lg shadow-lg py-1"
          data-testid="help-menu"
          @keydown="onHelpMenuKeydown"
        >
          <button
            role="menuitem"
            class="w-full px-3 py-1.5 text-left text-sm text-gray-800 hover:bg-gray-50"
            data-testid="help-menu-welcome"
            @click="openWelcome"
          >
            {{ t("sidebarHeader.helpWelcome") }}
          </button>
          <button role="menuitem" class="w-full px-3 py-1.5 text-left text-sm text-gray-800 hover:bg-gray-50" data-testid="help-menu-pages" @click="openHelp">
            {{ t("sidebarHeader.helpPages") }}
          </button>
        </div>
      </div>
      <button
        class="relative h-8 w-8 flex items-center justify-center rounded text-gray-400 hover:text-gray-700"
        data-testid="settings-btn"
        :title="settingsLabel"
        :aria-label="settingsLabel"
        @click="emit('openSettings')"
      >
        <span class="material-icons">settings</span>
        <span
          v-if="!geminiAvailable"
          class="gemini-missing-badge absolute -top-0.5 -right-0.5 flex items-center justify-center w-3.5 h-3.5 rounded-full bg-yellow-400 text-[9px] font-bold leading-none text-white ring-1 ring-white"
          data-testid="settings-gemini-badge"
          aria-hidden="true"
        ></span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, type CSSProperties } from "vue";
import { useI18n } from "vue-i18n";
import LockStatusPopup from "./LockStatusPopup.vue";
import NotificationBell from "./NotificationBell.vue";
import RemoteHostControl from "./RemoteHostControl.vue";
import PreflightIndicator from "./PreflightIndicator.vue";
import { useClickOutside } from "../composables/useClickOutside";
import { useLatestDaily } from "../composables/useLatestDaily";
import { useRouter } from "vue-router";
import { HELP_INDEX_PATH } from "../config/workspaceHelp";
import logoUrl from "../assets/mulmo_bw.png";

const { t } = useI18n();

const props = withDefaults(
  defineProps<{
    sandboxEnabled: boolean;
    geminiAvailable?: boolean;
    titleStyle?: CSSProperties;
  }>(),
  { geminiAvailable: true, titleStyle: () => ({}) },
);

const emit = defineEmits<{
  testQuery: [query: string];
  openSettings: [];
  openWelcome: [];
  home: [];
}>();

// Settings button accessible name has to convey the `!` badge's
// meaning (missing API key) to screen-reader users — the badge
// itself is decorative (aria-hidden), so without this the a11y
// tree just announces "Settings" and the whole point of the
// attention signal is lost.
const settingsLabel = computed(() => (props.geminiAvailable ? t("sidebarHeader.settings") : t("sidebarHeader.settingsGeminiMissing")));

const { openLatestDaily, loading: todayJournalLoading } = useLatestDaily();

const router = useRouter();
// The ? menu: the welcome again, or the help pages in the Files page. Focus moves to its first item on
// open; arrows move between items; Escape closes it and returns focus to the button.
const helpMenuOpen = ref(false);
const helpButtonRef = ref<HTMLButtonElement | null>(null);
const helpMenuRef = ref<HTMLDivElement | null>(null);
const { handler: helpMenuOutside } = useClickOutside({ isOpen: helpMenuOpen, buttonRef: helpButtonRef, popupRef: helpMenuRef });
onMounted(() => document.addEventListener("mousedown", helpMenuOutside));
onBeforeUnmount(() => document.removeEventListener("mousedown", helpMenuOutside));

const helpMenuItems = (): HTMLElement[] => [...(helpMenuRef.value?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];

function toggleHelpMenu(): void {
  helpMenuOpen.value = !helpMenuOpen.value;
  if (helpMenuOpen.value) void nextTick(() => helpMenuItems()[0]?.focus());
}

function moveInHelpMenu(step: number): void {
  const items = helpMenuItems();
  const current = items.findIndex((item) => item === document.activeElement);
  items[(current + step + items.length) % items.length]?.focus();
}

function onHelpMenuKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape" || event.key === "Tab") {
    helpMenuOpen.value = false;
    if (event.key === "Escape") helpButtonRef.value?.focus();
  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    moveInHelpMenu(event.key === "ArrowDown" ? 1 : -1);
  }
}

function openHelp(): void {
  helpMenuOpen.value = false;
  router.push(`/files/${HELP_INDEX_PATH}`).catch((err: unknown) => console.warn("[help] navigation failed", err));
}

function openWelcome(): void {
  helpMenuOpen.value = false;
  // The menu item is about to go away: hand focus to the ? button so the welcome returns it there.
  helpButtonRef.value?.focus();
  emit("openWelcome");
}

const lockPopupOpen = ref(false);
const lockPopup = ref<{
  button: HTMLButtonElement | null;
  popup: HTMLDivElement | null;
} | null>(null);
const lockButton = computed(() => lockPopup.value?.button ?? null);
const lockPopupEl = computed(() => lockPopup.value?.popup ?? null);

const { handler } = useClickOutside({
  isOpen: lockPopupOpen,
  buttonRef: lockButton,
  popupRef: lockPopupEl,
});
onMounted(() => document.addEventListener("mousedown", handler));
onBeforeUnmount(() => document.removeEventListener("mousedown", handler));

function onNotificationOpen(isOpen: boolean): void {
  if (isOpen) lockPopupOpen.value = false;
}
</script>

<style scoped>
.gemini-missing-badge::before {
  content: "!";
}
</style>
