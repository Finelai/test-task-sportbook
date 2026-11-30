import { onMounted, onUnmounted, ref } from "vue";
import { api } from "@/shared/api/http";
import { normalizeAmount } from "@/shared/lib/money";
import {
  clearOperation,
  loadOperation,
  saveOperation,
  type Operation,
} from "@/shared/lib/operation";
import type { Bet, Offer } from "@/shared/api/types";

type BetBody = { offerId: string; odds: string; amount: string };
const operationKey = "sportsbook.bet";
const statusKey = "sportsbook.bet-status";
export function useBet(refresh: () => Promise<void>) {
  const stored = loadOperation<BetBody>(operationKey);
  const operation = ref<Operation<BetBody> | null>(
    stored &&
      typeof stored.body.offerId === "string" &&
      typeof stored.body.odds === "string" &&
      typeof stored.body.amount === "string"
      ? stored
      : null,
  );
  const saved = loadOperation<{ betId: string; offerId?: string }>(statusKey);
  const betId = ref<string | null>(
    saved && typeof saved.body.betId === "string" ? saved.body.betId : null,
  );
  const bet = ref<Bet | null>(null);
  const lastOfferId = ref<string | null>(
    operation.value?.body.offerId ?? saved?.body.offerId ?? null,
  );
  const busy = ref(false);
  const error = ref<string | null>(null);
  const blocked = ref(!!operation.value || !!betId.value);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = true;

  function schedule() {
    if (active && betId.value) {
      timer = setTimeout(() => {
        void poll();
      }, 1000);
    }
  }

  async function applyBet(value: Bet) {
    bet.value = value;
    if (value.status === "pending") {
      betId.value = value.betId;
      saveOperation(statusKey, {
        key: value.betId,
        body: {
          betId: value.betId,
          ...(lastOfferId.value ? { offerId: lastOfferId.value } : {}),
        },
      });
      clearOperation(operationKey);
      operation.value = null;
      blocked.value = true;
      schedule();
    } else {
      clearOperation(statusKey);
      clearOperation(operationKey);
      betId.value = null;
      operation.value = null;
      blocked.value = false;
      await refresh();
    }
  }

  async function poll() {
    if (!active || !betId.value || busy.value) {
      return;
    }

    busy.value = true;
    try {
      const result = await api.GET("/api/v1/bets/{betId}", {
        params: { path: { betId: betId.value } },
      });
      if (!active) {
        return;
      }

      if (result.data) {
        error.value = null;
        await applyBet(result.data);
      } else {
        error.value = "Статус ставки временно недоступен";
        schedule();
      }
    } catch {
      if (active) {
        error.value = "Статус ставки временно недоступен";
        schedule();
      }
    } finally {
      busy.value = false;
    }
  }

  async function retry() {
    if (busy.value) {
      return;
    }

    if (!operation.value) {
      if (betId.value) {
        clearTimeout(timer);
        await poll();
      }

      return;
    }

    busy.value = true;
    error.value = null;
    try {
      const result = await api.POST("/api/v1/bets", {
        params: { header: { "Idempotency-Key": operation.value.key } },
        body: operation.value.body,
      });
      if (!active) {
        return;
      }

      if (result.data) {
        await applyBet(result.data);
      } else if (result.response.status === 400) {
        clearOperation(operationKey);
        operation.value = null;
        blocked.value = false;
        error.value = "Некорректные параметры ставки";
      } else if (result.response.status === 409) {
        error.value =
          "Конфликт ключа ставки. Повтор заблокирован до выяснения причины.";
      } else {
        error.value = "Результат отправки неизвестен. Повторите запрос.";
      }
    } catch {
      if (active) {
        error.value = "Результат отправки неизвестен. Повторите запрос.";
      }
    } finally {
      busy.value = false;
    }
  }

  async function submit(offer: Offer, amount: string) {
    if (blocked.value || busy.value) {
      return;
    }

    if (
      bet.value?.status === "rejected" &&
      ["offer_expired", "odds_changed", "offer_unavailable"].includes(
        bet.value.reason,
      ) &&
      (!lastOfferId.value || offer.offerId === lastOfferId.value)
    ) {
      error.value = "Получите новое предложение перед повторной ставкой";

      return;
    }

    if (
      !Number.isFinite(Date.parse(offer.expiresAt)) ||
      Date.parse(offer.expiresAt) <= Date.now()
    ) {
      error.value = "Срок предложения истек";

      return;
    }

    const normalized = normalizeAmount(amount);
    if (!normalized) {
      error.value = "Введите положительную сумму с точностью до копеек";

      return;
    }

    const next = {
      key: crypto.randomUUID(),
      body: { offerId: offer.offerId, odds: offer.odds, amount: normalized },
    };
    try {
      saveOperation(operationKey, next);
    } catch {
      error.value = "Не удалось сохранить ставку. Запрос не отправлен.";

      return;
    }

    lastOfferId.value = offer.offerId;
    operation.value = next;
    blocked.value = true;
    bet.value = null;
    await retry();
  }

  onMounted(() => {
    if (betId.value) {
      schedule();
    }
  });
  onUnmounted(() => {
    active = false;
    clearTimeout(timer);
  });

  return { bet, busy, error, blocked, lastOfferId, submit, retry };
}
