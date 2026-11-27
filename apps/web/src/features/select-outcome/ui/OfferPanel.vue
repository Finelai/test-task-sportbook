<script setup lang="ts">
import { computed } from "vue";
import type { Match, Offer } from "@/shared/api/types";

const props = defineProps<{
  offer: Offer | null;
  match: Match | null;
  remainingSeconds: number;
  loading: boolean;
  error: string | null;
  expired: boolean;
  blocked?: boolean;
}>();
defineEmits<{ refresh: [] }>();
const outcome = computed(() => {
  if (!props.offer || !props.match) {
    return "";
  }

  if (props.offer.outcome === "DRAW") {
    return "Ничья";
  }

  return `Победа ${props.offer.outcome === "HOME" ? props.match.homeTeam : props.match.awayTeam}`;
});
const countdown = computed(() => {
  const total = props.remainingSeconds;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${minutes}:${String(seconds).padStart(2, "0")}`;
});
</script>

<template>
  <aside
    aria-label="Предложение"
    class="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
  >
    <h2 class="text-lg font-semibold">Предложение</h2>
    <p
      v-if="loading"
      role="status"
      class="mt-3 text-slate-600"
    >
      Получаем предложение…
    </p>
    <div
      v-else-if="error"
      class="mt-3"
    >
      <p
        role="alert"
        class="text-red-700"
      >
        {{ error }}
      </p>
      <button
        type="button"
        class="mt-3 rounded-lg border border-slate-300 px-4 py-2"
        :disabled="blocked"
        @click="$emit('refresh')"
      >
        Повторить
      </button>
    </div>
    <div
      v-else-if="offer"
      class="mt-3 space-y-2"
    >
      <p v-if="match">Матч: {{ match.homeTeam }} — {{ match.awayTeam }}</p>
      <p v-if="match">Исход: {{ outcome }}</p>
      <p>
        Коэффициент предложения: <strong>{{ offer.odds }}</strong>
      </p>
      <p>Осталось: {{ countdown }}</p>
      <div
        v-if="expired"
        role="status"
      >
        <p class="text-amber-700">Срок предложения истек.</p>
        <button
          type="button"
          class="mt-3 rounded-lg border border-slate-300 px-4 py-2"
          :disabled="blocked"
          @click="$emit('refresh')"
        >
          Получить новое предложение
        </button>
      </div>
    </div>
    <p
      v-else
      class="mt-3 text-slate-600"
    >
      Выберите исход в линии.
    </p>
    <slot />
  </aside>
</template>
