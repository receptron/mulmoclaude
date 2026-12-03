<template>
  <div class="flex items-center gap-2 relative" :class="fluid ? 'min-w-0 flex-1' : 'w-56 shrink-0'">
    <button
      ref="button"
      class="flex-1 h-8 flex items-center gap-1 bg-white border border-gray-300 rounded px-2.5 text-sm text-gray-900 hover:bg-gray-50 text-left"
      data-testid="role-selector-btn"
      :data-role="currentRoleId"
      :title="describe(currentRole)"
      :aria-describedby="describe(currentRole) ? 'role-selector-description' : undefined"
      @click="open = !open"
    >
      <span class="material-icons text-base text-gray-500" :class="ROLE_ICON_CONTAINMENT">{{ roleIcon(roles, currentRoleId) }}</span>
      <span class="flex-1 truncate">{{ currentRoleName }}</span>
      <span class="material-icons text-sm text-gray-400">expand_more</span>
      <span id="role-selector-description" class="sr-only">{{ describe(currentRole) }}</span>
    </button>
    <div v-if="open" ref="dropdown" class="absolute left-0 right-0 top-full z-50 bg-white border border-gray-200 rounded-lg shadow-lg overflow-hidden">
      <button
        v-for="role in visibleRoles"
        :key="role.id"
        :data-testid="`role-option-${role.id}`"
        :title="describe(role)"
        :aria-describedby="describe(role) ? `role-option-description-${role.id}` : undefined"
        class="w-full flex items-center gap-1.5 px-3 py-1 text-sm text-gray-900 hover:bg-gray-50 text-left"
        @click="selectRole(role.id)"
      >
        <span class="material-icons text-base text-gray-400" :class="ROLE_ICON_CONTAINMENT">{{ roleIcon(roles, role.id) }}</span>
        {{ role.name }}
        <span :id="`role-option-description-${role.id}`" class="sr-only">{{ describe(role) }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { Role } from "../config/roles";
import { ROLE_ICON_CONTAINMENT, roleIcon, roleName } from "../utils/role/icon";
import { useClickOutside } from "../composables/useClickOutside";
import { useI18n } from "vue-i18n";
import { roleDescription } from "../utils/role/description";

const props = defineProps<{
  roles: Role[];
  currentRoleId: string;
  fluid?: boolean;
}>();

const emit = defineEmits<{
  "update:currentRoleId": [id: string];
  change: [];
}>();

const open = ref(false);
const button = ref<HTMLButtonElement | null>(null);
const dropdown = ref<HTMLDivElement | null>(null);

const currentRoleName = computed(() => roleName(props.roles, props.currentRoleId));
const currentRole = computed(() => props.roles.find((role) => role.id === props.currentRoleId) ?? { id: props.currentRoleId });

const { t, te } = useI18n();
// The hover text: the role's own description, or a built-in role's line in the locale file.
const describe = (role: Pick<Role, "id" | "description">): string => roleDescription(role, { has: (key) => te(key), translate: (key) => t(key) });

// Hide `isDebugRole` entries from the dropdown unless dev mode is
// on. Set `VITE_DEV_MODE=1` in `.env` to surface them. Existing
// chat sessions tied to a debug role still render normally elsewhere
// — this filter only gates the entry point for new sessions.
const visibleRoles = computed(() => {
  const devMode = import.meta.env.VITE_DEV_MODE === "1";
  if (devMode) return props.roles;
  return props.roles.filter((role) => !role.isDebugRole);
});

function selectRole(roleId: string): void {
  emit("update:currentRoleId", roleId);
  open.value = false;
  emit("change");
}

const { handler } = useClickOutside({
  isOpen: open,
  buttonRef: button,
  popupRef: dropdown,
});

onMounted(() => document.addEventListener("mousedown", handler));
onBeforeUnmount(() => document.removeEventListener("mousedown", handler));
</script>
