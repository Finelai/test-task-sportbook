<script setup lang="ts">
import type { Match } from "@/shared/api/types";

defineProps<{ matches: Match[]; disabled?: boolean }>();
defineEmits<{
  select: [matchId: string, outcome: Match["quotes"][number]["outcome"]];
}>();
const labels = { HOME: "П1", DRAW: "Х", AWAY: "П2" } as const;
const columns = {
  HOME: "col-start-1",
  DRAW: "col-start-2",
  AWAY: "col-start-3",
} as const;
</script>

<template>
  <div
    class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
  >
    <div
      class="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3"
    >
      <span class="text-xs text-slate-500">Прокрутка списка ↕</span>
      <div
        class="grid grid-cols-3 gap-2 text-center text-sm font-medium text-slate-600 sm:w-72 sm:shrink-0"
      >
        <span
          data-outcome-heading
          title="Победа первой команды"
          >П1</span
        >
        <span
          data-outcome-heading
          title="Ничья"
          >Х</span
        >
        <span
          data-outcome-heading
          title="Победа второй команды"
          >П2</span
        >
      </div>
    </div>
    <ul
      aria-label="Матчи"
      data-testid="match-list"
      tabindex="0"
      class="h-[50vh] overflow-y-auto [scrollbar-color:#94a3b8_#e2e8f0] [scrollbar-width:thin] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
    >
      <li
        v-for="match in matches"
        :key="match.matchId"
        data-testid="match"
        class="bg-white p-4 even:bg-slate-100 sm:flex sm:items-center sm:justify-between sm:gap-6"
      >
        <div class="min-w-0">
          <p class="font-medium text-slate-900">
            {{ match.homeTeam }} <span class="text-slate-400">—</span>
            {{ match.awayTeam }}
          </p>
          <p
            v-if="!match.open"
            class="mt-1 text-sm text-slate-500"
          >
            Рынок закрыт
          </p>
        </div>
        <div class="mt-3 grid grid-cols-3 gap-2 sm:mt-0 sm:w-72 sm:shrink-0">
          <button
            v-for="quote in match.quotes"
            :key="quote.outcome"
            data-testid="outcome"
            type="button"
            :disabled="!match.open || disabled"
            :class="columns[quote.outcome]"
            :aria-label="`${match.homeTeam} — ${match.awayTeam}, ${labels[quote.outcome]}, коэффициент ${quote.odds}`"
            class="rounded-lg border border-slate-200 px-3 py-2 text-sm hover:border-blue-500 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
            @click="$emit('select', match.matchId, quote.outcome)"
          >
            <span class="font-semibold text-slate-900">{{ quote.odds }}</span>
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>
