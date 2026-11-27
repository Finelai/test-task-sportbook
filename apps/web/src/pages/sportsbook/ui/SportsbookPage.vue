<script setup lang="ts">
import { ref } from "vue";
import type { Match } from "@/shared/api/types";
import { LineList, useLine } from "@/entities/line";
import { OfferPanel, useOffer } from "@/features/select-outcome";
import { useWallet } from "@/entities/wallet";
import { useBet } from "@/entities/bet";
import { WalletPanel, useCredit } from "@/features/top-up-wallet";
import { BetPanel } from "@/features/place-bet";
const { snapshot, connection, error, updates } = useLine();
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
const wallet = useWallet();
const credit = useCredit(wallet.refresh);
const betting = useBet(wallet.refresh);

function refreshOffer() {
  if (!betting.blocked.value) {
    void refresh();
  }
}

function selectOutcome(
  matchId: string,
  outcome: Match["quotes"][number]["outcome"],
) {
  if (betting.blocked.value) {
    return;
  }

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
        <span
          class="relative mr-2 inline-flex h-2.5 w-2.5"
          aria-hidden="true"
        >
          <span
            v-if="connection === 'connected' && !error"
            :key="updates"
            class="absolute inline-flex h-full w-full rounded-full bg-green-500 motion-safe:animate-[ping_0.6s_ease-out_1]"
          ></span>
          <span
            :class="
              connection === 'connected' && !error
                ? 'bg-green-600'
                : connection === 'loading'
                  ? 'bg-slate-400'
                  : 'bg-red-600'
            "
            class="relative inline-flex h-2.5 w-2.5 rounded-full"
          ></span>
        </span>
        <template v-if="connection === 'loading'">Загрузка линии</template>
        <template v-else-if="error && connection === 'connected'"
          >Ошибка обновления линии</template
        >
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
      :disabled="betting.blocked.value"
      @select="selectOutcome"
    />
    <WalletPanel
      :balance="wallet.balance.value"
      :loading="wallet.loading.value"
      :error="wallet.error.value"
      :credit-error="credit.error.value"
      :pending="credit.pending.value"
      :busy="credit.busy.value"
      :success="credit.success.value"
      @submit="credit.submit"
      @retry="credit.retry"
    />
    <OfferPanel
      :offer="offer"
      :blocked="betting.blocked.value"
      :match="selectedMatch"
      :remaining-seconds="remainingSeconds"
      :loading="loading"
      :error="offerError"
      :expired="expired"
      @refresh="refreshOffer"
    />
    <BetPanel
      :offer="offer"
      :expired="expired"
      :bet="betting.bet.value"
      :last-offer-id="betting.lastOfferId.value"
      :busy="betting.busy.value"
      :blocked="betting.blocked.value"
      :error="betting.error.value"
      @submit="betting.submit"
      @retry="betting.retry"
      @refresh-offer="refreshOffer"
    />
  </section>
</template>
