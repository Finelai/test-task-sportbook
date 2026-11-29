<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { api } from "@/shared/api/http";
import type { components } from "@/shared/api/generated/openapi";
import type { Match } from "@/shared/api/types";

type BetListItem = components["schemas"]["BetListItem"];
const items = ref<BetListItem[]>([]);
const cursor = ref<string | null>(null);
const matches = ref<Match[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);
let loaded = false;
let active = true;
const labels = {
  pending: "Обрабатывается",
  accepted: "Принята",
  rejected: "Отклонена",
} as const;

function formatCreatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Время неизвестно";
  }

  const pad = (part: number) => String(part).padStart(2, "0");

  return `${date.getFullYear()}.${pad(date.getDate())}.${pad(date.getMonth() + 1)} в ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function matchFor(bet: BetListItem): Match | undefined {
  return matches.value.find((match) => match.matchId === bet.matchId);
}

function outcomeLabel(bet: BetListItem): string {
  const match = matchFor(bet);
  if (bet.outcome === "DRAW") {
    return "Ничья";
  }

  if (bet.outcome === "HOME") {
    return match ? `Победа ${match.homeTeam}` : "Победа первой команды";
  }

  if (bet.outcome === "AWAY") {
    return match ? `Победа ${match.awayTeam}` : "Победа второй команды";
  }

  return "";
}

async function loadMatches() {
  try {
    const response = await api.GET("/api/v1/line");
    if (active && response.data) {
      matches.value = response.data.matches;
    }
  } catch {
    // History remains available if the line cannot be loaded.
  }
}

const reasons = {
  offer_expired: "Срок предложения истёк",
  odds_changed: "Коэффициент изменился",
  offer_unavailable: "Предложение недоступно",
  offer_mismatch: "Предложение не соответствует ставке",
  market_closed: "Рынок закрыт",
  insufficient_funds: "Недостаточно средств",
} as const;

async function load() {
  if (loading.value) {
    return;
  }

  loading.value = true;
  error.value = null;
  try {
    const response = cursor.value
      ? await api.GET("/api/v1/bets", {
          params: { query: { cursor: cursor.value } },
        })
      : await api.GET("/api/v1/bets");
    if (!active) {
      return;
    }

    if (!response.data) {
      throw new Error("unavailable");
    }

    const seen = new Set(items.value.map((item) => item.betId));
    for (const bet of response.data.items) {
      if (!seen.has(bet.betId)) {
        items.value.push(bet);
        seen.add(bet.betId);
      }
    }

    cursor.value = response.data.nextCursor;
    loaded = true;
  } catch {
    if (active) {
      error.value = "Не удалось загрузить ставки";
    }
  } finally {
    if (active) {
      loading.value = false;
    }
  }
}

onMounted(() => {
  void load();
  void loadMatches();
});
onUnmounted(() => {
  active = false;
});
</script>
<template>
  <section aria-labelledby="my-bets-heading">
    <h2
      id="my-bets-heading"
      class="mb-5 text-xl font-semibold"
    >
      Мои ставки
    </h2>
    <p
      v-if="loading && !items.length"
      role="status"
      class="text-slate-600"
    >
      Загрузка ставок…
    </p>
    <p
      v-else-if="loaded && !items.length && !error"
      class="text-slate-600"
    >
      У вас пока нет ставок
    </p>
    <ul
      v-if="items.length"
      class="space-y-3"
    >
      <li
        v-for="bet in items"
        :key="bet.betId"
        data-testid="bet-list-item"
        :data-status="bet.status"
        class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div class="flex flex-wrap items-start justify-between gap-2">
          <p class="font-semibold">{{ labels[bet.status] }}</p>
          <time
            :datetime="bet.createdAt"
            class="text-sm text-slate-500"
            >{{ formatCreatedAt(bet.createdAt) }}</time
          >
        </div>
        <p class="mt-2">
          Сумма: <span data-testid="bet-list-amount">{{ bet.amount }}</span> ·
          Коэффициент: {{ bet.odds }}
        </p>
        <p
          v-if="bet.matchId"
          class="mt-1 text-slate-600"
        >
          Матч:
          <template v-if="matchFor(bet)"
            >{{ matchFor(bet)?.homeTeam }} —
            {{ matchFor(bet)?.awayTeam }}</template
          ><template v-else>{{ bet.matchId }}</template>
        </p>
        <p
          v-if="bet.outcome"
          class="mt-1 text-slate-600"
        >
          Исход: {{ outcomeLabel(bet) }}
        </p>
        <p
          v-if="!bet.matchId || !bet.outcome"
          class="mt-1 text-slate-600"
        >
          Матч и исход уточняются
        </p>
        <p
          v-if="bet.status === 'rejected'"
          class="mt-1 text-red-700"
        >
          Причина: {{ reasons[bet.reason] }}
        </p>
        <p class="mt-1 break-all text-sm text-slate-500">
          ID ставки: {{ bet.betId }}
        </p>
      </li>
    </ul>
    <p
      v-if="error"
      role="alert"
      class="mt-4 text-red-700"
    >
      {{ error }}
    </p>
    <button
      v-if="error"
      type="button"
      :disabled="loading"
      class="mt-4 rounded-lg border border-slate-300 px-4 py-2"
      @click="load"
    >
      Повторить
    </button>
    <button
      v-else-if="cursor"
      type="button"
      :disabled="loading"
      class="mt-4 rounded-lg border border-slate-300 px-4 py-2 disabled:opacity-50"
      @click="load"
    >
      {{ loading ? "Загрузка…" : "Показать ещё" }}
    </button>
  </section>
</template>
