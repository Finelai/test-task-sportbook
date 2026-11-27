<script setup lang="ts">
import { ref } from "vue";
import type { Match } from "@/shared/api/types";
import { LineList, useLine } from "@/entities/line";
import { OfferPanel, useOffer } from "@/features/select-outcome";
const { snapshot, connection, error } = useLine();
const {
  offer,
  loading,
  error: offerError,
  expired,
  remainingSeconds,
  select,
  refresh,
} = useOffer();
const selectedMatch = ref<Match | null>(null);

function selectOutcome(
  matchId: string,
  outcome: Match["quotes"][number]["outcome"],
) {
  selectedMatch.value =
    snapshot.value?.matches.find((match) => match.matchId === matchId) ?? null;
  void select(matchId, outcome);
}
</script>

<template>
  <section aria-labelledby="line-heading">
    <div class="mb-5 flex flex-wrap items-center justify-between gap-2">
      <h2
        id="line-heading"
        class="text-xl font-semibold"
      >
        Линия
      </h2>
      <p
        role="status"
        class="text-sm text-slate-600"
      >
        <template v-if="connection === 'loading'">Загрузка линии</template>
        <template v-else-if="connection === 'reconnecting'"
          >Переподключение</template
        >
        <template v-else>Линия обновляется</template>
      </p>
    </div>
    <p
      v-if="error"
      role="alert"
      class="mb-4 text-sm text-red-700"
    >
      {{ error }}
    </p>
    <LineList
      v-if="snapshot"
      :matches="snapshot.matches"
      @select="selectOutcome"
    />
    <OfferPanel
      :offer="offer"
      :match="selectedMatch"
      :remaining-seconds="remainingSeconds"
      :loading="loading"
      :error="offerError"
      :expired="expired"
      @refresh="refresh"
    />
  </section>
</template>
