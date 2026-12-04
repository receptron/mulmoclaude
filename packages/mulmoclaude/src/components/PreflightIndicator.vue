<template>
  <div v-if="loaded" class="relative">
    <button
      ref="buttonRef"
      class="h-8 w-8 flex items-center justify-center rounded hover:bg-gray-100"
      data-testid="preflight-btn"
      :data-level="level"
      :title="t(`preflight.level.${level}`)"
      :aria-label="t(`preflight.level.${level}`)"
      :aria-expanded="open"
      aria-controls="preflight-popup"
      @click="toggle"
    >
      <span class="material-icons" :class="ICON_CLASS[level]" aria-hidden="true">{{ ICON[level] }}</span>
    </button>
    <div
      v-if="open"
      id="preflight-popup"
      ref="popupRef"
      role="dialog"
      :aria-label="t('preflight.title')"
      class="absolute right-0 top-full mt-1 z-50 w-80 bg-white border border-gray-200 rounded-lg shadow-lg p-3 space-y-2"
      data-testid="preflight-popup"
    >
      <p class="text-sm font-semibold text-gray-900">{{ t("preflight.title") }}</p>
      <ul class="space-y-1.5">
        <li v-for="check in checks" :key="check.id" class="flex items-start gap-2 text-xs text-gray-700" :data-testid="`preflight-check-${check.id}`">
          <span class="material-icons text-base leading-none" :class="ICON_CLASS[check.level]" aria-hidden="true">{{ ICON[check.level] }}</span>
          <span>{{ t(`preflight.${check.id}.${check.level}`, { items: check.items.join(", ") }) }}</span>
        </li>
      </ul>
      <button
        v-if="level !== 'ok'"
        class="h-8 px-2.5 rounded border border-gray-300 text-xs text-gray-700 hover:bg-gray-100"
        data-testid="preflight-open-settings"
        @click="openSettings"
      >
        {{ t("preflight.openSettings") }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
// The top bar's setup check (#1037 A-6): a green check, or a warning / error mark when something is
// not set up, and on click the list of checks with a way to Settings.
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { PreflightLevel } from "../config/preflight";
import { usePreflight } from "../composables/usePreflight";
import { useClickOutside } from "../composables/useClickOutside";

const emit = defineEmits<{ openSettings: [] }>();
const { t } = useI18n();
const { checks, loaded, level, refresh } = usePreflight();

const ICON: Record<PreflightLevel, string> = { ok: "check_circle", warn: "warning", error: "error" };
const ICON_CLASS: Record<PreflightLevel, string> = { ok: "text-green-600", warn: "text-amber-500", error: "text-red-600" };

const open = ref(false);
const buttonRef = ref<HTMLButtonElement | null>(null);
const popupRef = ref<HTMLDivElement | null>(null);

function toggle(): void {
  open.value = !open.value;
  if (open.value) void refresh();
}

function openSettings(): void {
  open.value = false;
  emit("openSettings");
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || !open.value) return;
  open.value = false;
  buttonRef.value?.focus();
}

// Read again when the tab comes back into view: a fix made in Settings or on disk shows without a reload.
function onVisible(): void {
  if (document.visibilityState === "visible") void refresh();
}

const { handler } = useClickOutside({ isOpen: open, buttonRef, popupRef });
onMounted(() => {
  void refresh();
  document.addEventListener("mousedown", handler);
  document.addEventListener("visibilitychange", onVisible);
  document.addEventListener("keydown", onKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener("mousedown", handler);
  document.removeEventListener("visibilitychange", onVisible);
  document.removeEventListener("keydown", onKeydown);
});
</script>
