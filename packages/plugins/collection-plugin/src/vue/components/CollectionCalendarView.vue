<template>
  <div class="flex flex-col gap-3" data-testid="collection-calendar">
    <!-- Month nav -->
    <div class="flex items-center gap-2">
      <button
        type="button"
        class="h-8 w-8 flex items-center justify-center rounded text-[var(--text-muted,var(--color-slate-500))] hover:bg-[var(--bg-hover,var(--color-slate-100))] transition-colors"
        :aria-label="t('collectionsView.calendarPrevMonth')"
        data-testid="collection-calendar-prev"
        @click="stepMonth(-1)"
      >
        <span class="material-icons text-lg">chevron_left</span>
      </button>
      <button
        type="button"
        class="h-8 w-8 flex items-center justify-center rounded text-[var(--text-muted,var(--color-slate-500))] hover:bg-[var(--bg-hover,var(--color-slate-100))] transition-colors"
        :aria-label="t('collectionsView.calendarNextMonth')"
        data-testid="collection-calendar-next"
        @click="stepMonth(1)"
      >
        <span class="material-icons text-lg">chevron_right</span>
      </button>
      <h3 class="text-sm font-bold text-[var(--text,var(--color-slate-800))] flex-1" data-testid="collection-calendar-month">{{ monthLabel }}</h3>
      <button
        type="button"
        class="h-8 px-2.5 flex items-center gap-1 rounded border border-[var(--border,var(--color-slate-200))] bg-[var(--bg-panel,var(--color-white))] text-[var(--text-secondary,var(--color-slate-600))] hover:bg-[var(--bg-hover,var(--color-slate-50))] text-xs font-bold transition-colors"
        data-testid="collection-calendar-today"
        @click="goToday"
      >
        {{ t("collectionsView.calendarToday") }}
      </button>
    </div>

    <!-- Weekday header -->
    <div class="grid grid-cols-7 gap-1 text-[10px] font-bold text-[var(--text-dim,var(--color-slate-400))] uppercase tracking-wider select-none">
      <div v-for="(label, idx) in weekdayLabels" :key="idx" class="px-1 py-1 text-center">{{ label }}</div>
    </div>

    <!-- Day grid. Every cell is a keyboard-operable button that opens the day
         (time-allocation) view; its record chips are nested interactive
         elements that `@click.stop` to select instead. Creating a record now
         happens from inside the day view's + button. -->
    <div class="grid grid-cols-7 gap-1">
      <div
        v-for="{ cell, entries } in cells"
        :key="cell.key"
        class="min-h-[5.5rem] rounded-lg border p-1 flex flex-col gap-1 overflow-hidden transition-colors cursor-pointer hover:border-[var(--accent,var(--color-indigo-300))] focus:outline-none focus:ring-2 focus:ring-[var(--accent,var(--color-indigo-500))]/30"
        :class="
          cell.inMonth
            ? 'bg-[var(--bg-panel,var(--color-white))] border-[var(--border,var(--color-slate-200))]'
            : 'bg-[var(--bg-subtle,var(--color-slate-50))]/50 border-[var(--border,var(--color-slate-100))]'
        "
        role="button"
        :tabindex="0"
        :aria-label="t('collectionsView.dayViewOpen', { date: cell.key })"
        :data-testid="`collection-calendar-day-${cell.key}`"
        @click="emit('openDay', cell.ymd)"
        @keydown.enter.self.prevent="emit('openDay', cell.ymd)"
        @keydown.space.self.prevent="emit('openDay', cell.ymd)"
      >
        <div class="flex items-center justify-end">
          <span
            class="text-[11px] font-bold h-5 min-w-5 px-1 inline-flex items-center justify-center rounded-full"
            :class="
              cell.key === todayKey
                ? 'bg-[var(--accent-bg,var(--color-indigo-600))] text-[var(--on-accent,var(--color-white))]'
                : cell.inMonth
                  ? 'text-[var(--text-muted,var(--color-slate-500))]'
                  : 'text-[var(--text-dim,var(--color-slate-300))]'
            "
            >{{ cell.ymd.day }}</span
          >
        </div>
        <button
          v-for="entry in entries"
          :key="entry.id"
          type="button"
          class="text-left text-[11px] leading-tight font-semibold truncate rounded px-1.5 py-0.5 border transition-colors"
          :class="chipClass(entry, DAY_CHIP_DEFAULT)"
          :data-testid="`collection-calendar-chip-${entry.id}`"
          @click.stop="emit('select', entry.id)"
        >
          {{ entry.label }}
        </button>
      </div>
    </div>

    <!-- Records with no usable anchor date — listed rather than dropped. -->
    <div v-if="bucketed.noDate.length > 0" class="flex flex-wrap items-center gap-1.5 pt-1" data-testid="collection-calendar-no-date">
      <span class="text-[10px] font-bold text-[var(--text-dim,var(--color-slate-400))] uppercase tracking-wider mr-1">{{
        t("collectionsView.calendarNoDate")
      }}</span>
      <button
        v-for="entry in undatedEntries"
        :key="entry.id"
        type="button"
        class="text-[11px] font-semibold truncate rounded px-1.5 py-0.5 border transition-colors"
        :class="chipClass(entry, UNDATED_CHIP_DEFAULT)"
        :data-testid="`collection-calendar-undated-${entry.id}`"
        @click="emit('select', entry.id)"
      >
        {{ entry.label }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useCollectionI18n } from "../lang";
import {
  bucketRecords,
  spanOptionsFor,
  buildMonthGrid,
  ymdKey,
  daySlice,
  MINUTES_PER_DAY,
  type Ymd,
  type RecordSpan,
  type DaySlice,
  resolveEnumColor,
  type EnumColorClasses,
  CollectionItem,
  CollectionSchema,
} from "@mulmoclaude/core/collection";
import { labelFieldFor, itemIdOf, itemLabelOf } from "@mulmoclaude/core/collection";

const props = defineProps<{
  schema: CollectionSchema;
  items: CollectionItem[];
  /** The `date`/`datetime` field whose value places each record on the grid. */
  anchorField: string;
  /** Optional second `date`/`datetime` field — records span anchor→end
   *  (exclusive at a day boundary for a Google Calendar mirror's `end`). */
  endField?: string | undefined;
  /** Optional free-form time-string field driving the day (time-allocation) view. */
  timeField?: string | undefined;
  /** Optional `enum` field tinting each chip by its value's palette colour.
   *  Empty / unset → the default indigo styling. */
  colorField?: string | undefined;
  /** Primary-key of the currently-open record (highlighted chip). */
  selected?: string | undefined;
}>();

const emit = defineEmits<{
  select: [id: string | null];
  /** A day cell was activated → the host opens the time-allocation popup. */
  openDay: [day: Ymd];
}>();

const { t, locale } = useCollectionI18n();

// Visible month, 1-12. Initial value is the current local month — app
// code, so `new Date()` is fine (the pure grid helpers stay clock-free).
const now = new Date();
const viewYear = ref(now.getFullYear());
const viewMonth = ref(now.getMonth() + 1);

const todayKey = ymdKey({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });

const grid = computed(() => buildMonthGrid(viewYear.value, viewMonth.value));

const bucketed = computed(() => bucketRecords(props.items, props.anchorField, props.endField, props.timeField, spanOptionsFor(props.schema, props.endField)));

const labelField = computed<string | null>(() => labelFieldFor(props.schema));

interface CalendarEntry {
  id: string;
  label: string;
  /** Resolved chip colour from the record's `colorField` value, or null when
   *  no colour field is set → default styling. */
  color: EnumColorClasses | null;
}

/** A record's chip colour from its `colorField` value (palette, or
 *  notification red/amber/grey on a notification enum); null when unset. */
function colorOf(item: CollectionItem): EnumColorClasses | null {
  return props.colorField ? resolveEnumColor(props.schema, props.colorField, item[props.colorField]) : null;
}

interface DayPair {
  span: RecordSpan<CollectionItem>;
  slice: DaySlice;
}

/** Sort key for ordering a day's chips by start time: earliest first, with
 *  clock-less all-day records sinking to the bottom (matching the day view). */
function sliceStartKey(slice: DaySlice): number {
  return slice.kind === "allDay" ? MINUTES_PER_DAY + 1 : slice.startMin;
}

/** Records whose span covers a given day, ordered by start time so the month
 *  grid stacks chips the same way the day (time-allocation) view does. */
function recordsOnDay(day: Ymd): CalendarEntry[] {
  return bucketed.value.spans
    .map((span) => ({ span, slice: daySlice(span, day) }))
    .filter((pair): pair is DayPair => pair.slice !== null)
    .sort((left, right) => sliceStartKey(left.slice) - sliceStartKey(right.slice))
    .map(({ span }) => ({
      id: itemIdOf(span.item, props.schema),
      label: itemLabelOf(span.item, props.schema, labelField.value),
      color: colorOf(span.item),
    }));
}

/** Grid cells paired with the records that land on them, computed once per
 *  render. Clicking any cell opens the day view (create happens there). */
const cells = computed(() => grid.value.map((cell) => ({ cell, entries: recordsOnDay(cell.ymd) })));

const undatedEntries = computed<CalendarEntry[]>(() =>
  bucketed.value.noDate.map((item) => ({
    id: itemIdOf(item, props.schema),
    label: itemLabelOf(item, props.schema, labelField.value),
    color: colorOf(item),
  })),
);

const DAY_CHIP_DEFAULT =
  "bg-[var(--bg-selected,var(--color-indigo-50))] text-[var(--accent,var(--color-indigo-700))] border-[var(--border,var(--color-indigo-100))] hover:bg-[var(--bg-selected,var(--color-indigo-100))]";
const UNDATED_CHIP_DEFAULT =
  "bg-[var(--bg-subtle,var(--color-slate-50))] text-[var(--text-secondary,var(--color-slate-600))] border-[var(--border,var(--color-slate-200))] hover:bg-[var(--bg-hover,var(--color-slate-100))]";

/** Chip classes: the selected chip keeps the solid indigo highlight; otherwise
 *  a record with a resolved colour tints the chip, and one with none (no colour
 *  field) falls back to `uncolored`. */
function chipClass(entry: CalendarEntry, uncolored: string): string {
  if (entry.id === props.selected)
    return "bg-[var(--accent-bg,var(--color-indigo-600))] text-[var(--on-accent,var(--color-white))] border-[var(--accent,var(--color-indigo-600))]";
  if (!entry.color) return uncolored;
  return `${entry.color.badge} ${entry.color.border} hover:brightness-95`;
}

const monthLabel = computed<string>(() => {
  try {
    return new Intl.DateTimeFormat(locale.value, { month: "long", year: "numeric", timeZone: "UTC" }).format(
      new Date(Date.UTC(viewYear.value, viewMonth.value - 1, 1)),
    );
  } catch {
    return `${viewYear.value}-${String(viewMonth.value).padStart(2, "0")}`;
  }
});

/** Localized short weekday names, Sunday-first (matches the grid). */
const weekdayLabels = computed<string[]>(() => {
  try {
    const formatter = new Intl.DateTimeFormat(locale.value, { weekday: "short", timeZone: "UTC" });
    // 2024-01-07 is a Sunday — anchor the week there.
    return Array.from({ length: 7 }, (_, idx) => formatter.format(new Date(Date.UTC(2024, 0, 7 + idx))));
  } catch {
    return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  }
});

function stepMonth(delta: number): void {
  const next = viewMonth.value + delta;
  if (next < 1) {
    viewMonth.value = 12;
    viewYear.value -= 1;
  } else if (next > 12) {
    viewMonth.value = 1;
    viewYear.value += 1;
  } else {
    viewMonth.value = next;
  }
}

function goToday(): void {
  viewYear.value = now.getFullYear();
  viewMonth.value = now.getMonth() + 1;
}
</script>
