<script setup lang="ts">
import { computed, ref } from "vue";
import type { Bet, Offer } from "@/shared/api/types";
const props = defineProps<{
  offer: Offer | null;
  offerReady: boolean;
  expired: boolean;
  bet: Bet | null;
  busy: boolean;
  blocked: boolean;
  error: string | null;
  lastOfferId: string | null;
}>();
const emit = defineEmits<{
  submit: [offer: Offer, amount: string];
  retry: [];
  refreshOffer: [];
}>();
const amount = ref("");
const reasons = {
  offer_expired: "Срок предложения истёк",
  odds_changed: "Коэффициент изменился",
  offer_unavailable: "Предложение недоступно",
  offer_mismatch: "Предложение не соответствует ставке",
  market_closed: "Рынок закрыт",
  insufficient_funds: "Недостаточно средств",
} as const;
const needsOffer = computed(
  () =>
    props.bet?.status === "rejected" &&
    ["offer_expired", "odds_changed", "offer_unavailable"].includes(
      props.bet.reason,
    ) &&
    (!props.lastOfferId || props.offer?.offerId === props.lastOfferId),
);

const canPlace = computed(
  () =>
    props.offerReady &&
    !!props.offer &&
    !props.expired &&
    !props.blocked &&
    !props.busy &&
    !needsOffer.value &&
    !(
      props.bet?.status !== undefined &&
      props.bet.status !== "pending" &&
      props.lastOfferId === props.offer?.offerId
    ),
);

function submit() {
  if (
    canPlace.value &&
    props.offer &&
    !props.expired &&
    Date.parse(props.offer.expiresAt) > Date.now()
  ) {
    emit("submit", props.offer, amount.value);
  }
}
</script>
<template>
  <div
    v-if="canPlace || blocked || error || bet"
    class="mt-4"
  >
    <form
      v-if="canPlace"
      class="mt-3 flex flex-wrap items-end gap-2"
      @submit.prevent="submit"
    >
      <label class="flex flex-col gap-1"
        >Сумма ставки<input
          v-model="amount"
          data-testid="bet-amount"
          inputmode="decimal"
          autocomplete="off"
          :disabled="blocked || busy"
          class="rounded-lg border border-slate-300 px-3 py-2"
      /></label>
      <button
        type="submit"
        data-testid="bet-submit"
        :disabled="!offer || expired || blocked || busy || needsOffer"
        class="rounded-lg bg-blue-700 px-4 py-2 text-white disabled:opacity-50"
      >
        Подтвердить ставку
      </button>
    </form>
    <button
      v-if="blocked"
      type="button"
      :disabled="busy"
      class="mt-3 rounded-lg border border-slate-300 px-4 py-2"
      @click="emit('retry')"
    >
      Повторить проверку
    </button>
    <p
      v-if="blocked && !error"
      role="status"
      class="mt-2"
    >
      Ставка обрабатывается. Дождитесь результата или повторите проверку.
    </p>
    <p
      v-if="error"
      role="alert"
      class="mt-2 text-red-700"
    >
      {{ error }}
    </p>
    <p
      v-if="bet?.status === 'accepted'"
      data-testid="bet-result"
      data-status="accepted"
      role="status"
      class="mt-2 text-green-700"
    >
      Ставка принята.
    </p>
    <div
      v-if="bet?.status === 'rejected'"
      data-testid="bet-result"
      data-status="rejected"
      :data-reason="bet.reason"
      role="status"
      class="mt-2 text-red-700"
    >
      <p>Ставка отклонена: {{ reasons[bet.reason] }}.</p>
      <button
        v-if="needsOffer"
        data-testid="refresh-offer"
        type="button"
        class="mt-2 rounded-lg border border-slate-300 px-4 py-2"
        @click="emit('refreshOffer')"
      >
        Получить новое предложение
      </button>
    </div>
  </div>
</template>
