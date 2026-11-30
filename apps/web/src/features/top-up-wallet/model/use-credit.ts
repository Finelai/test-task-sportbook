import { ref } from "vue";
import { api } from "@/shared/api/http";
import { normalizeAmount } from "@/shared/lib/money";
import {
  clearOperation,
  loadOperation,
  saveOperation,
  type Operation,
} from "@/shared/lib/operation";

type Credit = { amount: string };
const storageKey = "sportsbook.credit";
export function useCredit(refresh: () => Promise<void>) {
  const stored = loadOperation<Credit>(storageKey);
  const operation = ref<Operation<Credit> | null>(
    stored && typeof stored.body.amount === "string" ? stored : null,
  );
  const pending = ref(operation.value !== null);
  const busy = ref(false);
  const error = ref<string | null>(null);
  const success = ref(false);

  async function retry() {
    if (busy.value || !operation.value) {
      return;
    }

    busy.value = true;
    error.value = null;
    try {
      const result = await api.POST("/api/v1/wallet/credits", {
        params: { header: { "Idempotency-Key": operation.value.key } },
        body: operation.value.body,
      });
      if (result.data) {
        clearOperation(storageKey);
        operation.value = null;
        pending.value = false;
        success.value = true;
        await refresh();
      } else if (result.response.status === 400) {
        clearOperation(storageKey);
        operation.value = null;
        pending.value = false;
        error.value = "Некорректная сумма пополнения";
      } else if (result.response.status === 409) {
        error.value =
          "Конфликт ключа операции. Повтор заблокирован до выяснения причины.";
      } else {
        error.value = "Результат пополнения неизвестен. Повторите запрос.";
      }
    } catch {
      error.value = "Результат пополнения неизвестен. Повторите запрос.";
    } finally {
      busy.value = false;
    }
  }

  async function submit(amount: string) {
    if (busy.value || pending.value) {
      return;
    }

    const normalized = normalizeAmount(amount);
    if (!normalized) {
      error.value = "Введите положительную сумму с точностью до копеек";

      return;
    }

    const next = { key: crypto.randomUUID(), body: { amount: normalized } };
    try {
      saveOperation(storageKey, next);
    } catch {
      error.value = "Не удалось сохранить операцию. Пополнение не отправлено.";

      return;
    }

    operation.value = next;
    pending.value = true;
    success.value = false;
    await retry();
  }

  return { pending, busy, error, success, submit, retry };
}
