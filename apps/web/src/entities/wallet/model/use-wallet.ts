import { onMounted, ref } from "vue";
import { api } from "@/shared/api/http";
import type { WalletBalance } from "@/shared/api/types";

export function useWallet() {
  const balance = ref<WalletBalance | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);
  let previous: Promise<void> = Promise.resolve();

  function refresh(): Promise<void> {
    const current = previous.then(async () => {
      loading.value = true;
      try {
        const result = await api.GET("/api/v1/wallet");
        if (!result.data) {
          throw new Error("unavailable");
        }

        balance.value = result.data;
        error.value = null;
      } catch {
        error.value = "Не удалось обновить баланс";
      } finally {
        loading.value = false;
      }
    });
    previous = current;

    return current;
  }

  onMounted(() => {
    void refresh();
  });

  return { balance, loading, error, refresh };
}
