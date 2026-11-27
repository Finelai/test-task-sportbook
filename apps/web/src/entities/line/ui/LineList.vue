<script setup lang="ts">
import type { Match } from "@/shared/api/types";

defineProps<{ matches: Match[] }>();
const labels = { HOME: "П1", DRAW: "Х", AWAY: "П2" } as const;
</script>

<template>
  <ul class="space-y-3">
    <li
      v-for="match in matches"
      :key="match.matchId"
      class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex sm:items-center sm:justify-between sm:gap-6"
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
      <div class="mt-3 grid grid-cols-3 gap-2 sm:mt-0 sm:min-w-72">
        <button
          v-for="quote in match.quotes"
          :key="quote.outcome"
          type="button"
          :disabled="!match.open"
          :aria-label="`${match.homeTeam} — ${match.awayTeam}, ${labels[quote.outcome]}, коэффициент ${quote.odds}`"
          class="rounded-lg border border-slate-200 px-3 py-2 text-sm hover:border-blue-500 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span class="text-slate-500">{{ labels[quote.outcome] }}</span>
          <span class="font-semibold text-slate-900">{{ quote.odds }}</span>
        </button>
      </div>
    </li>
  </ul>
</template>
