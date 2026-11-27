import { onUnmounted, ref } from "vue";
import { api } from "@/shared/api/http";
import type { Match, Offer } from "@/shared/api/types";

type Outcome = Match["quotes"][number]["outcome"];

export function useOffer() {
  const offer = ref<Offer | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const expired = ref(false);
  const remainingSeconds = ref(0);
  let selection: { matchId: string; outcome: Outcome } | null = null;
  let request = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function clearTimer() {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  }

  function scheduleExpiry(expiresAt: string) {
    clearTimer();
    const remaining = Date.parse(expiresAt) - Date.now();
    remainingSeconds.value = Number.isFinite(remaining)
      ? Math.max(0, Math.ceil(remaining / 1000))
      : 0;
    expired.value = remainingSeconds.value === 0;

    if (!expired.value) {
      timer = setTimeout(
        () => scheduleExpiry(expiresAt),
        Math.min(remaining, 1000),
      );
    }
  }

  async function select(matchId: string, outcome: Outcome): Promise<void> {
    selection = { matchId, outcome };
    const current = ++request;
    clearTimer();
    offer.value = null;
    expired.value = false;
    remainingSeconds.value = 0;
    error.value = null;
    loading.value = true;

    try {
      const result = await api.POST("/api/v1/line/offers", {
        body: { matchId, outcome },
      });
      if (current !== request) {
        return;
      }

      if (result.error || !result.data) {
        error.value =
          result.response.status === 409
            ? "Рынок закрыт"
            : result.response.status === 503
              ? "Линия временно недоступна"
              : "Не удалось получить предложение";

        return;
      }

      offer.value = result.data;
      scheduleExpiry(result.data.expiresAt);
    } catch {
      if (current === request) {
        error.value = "Не удалось подключиться к линии";
      }
    } finally {
      if (current === request) {
        loading.value = false;
      }
    }
  }

  async function refresh(): Promise<void> {
    if (selection) {
      await select(selection.matchId, selection.outcome);
    }
  }

  onUnmounted(() => {
    request++;
    clearTimer();
  });

  return { offer, loading, error, expired, remainingSeconds, select, refresh };
}
