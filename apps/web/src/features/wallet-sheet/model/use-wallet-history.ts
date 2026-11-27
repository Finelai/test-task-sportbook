import { onUnmounted, ref } from "vue";
import { api } from "@/shared/api/http";
import type { components } from "@/shared/api/generated/openapi";

type Operation = components["schemas"]["WalletOperation"];
export function useWalletHistory() {
  const items = ref<Operation[]>([]);
  const cursor = ref<string | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);
  let request = 0;
  let failedCursor: string | null = null;
  let alive = true;

  async function load(next: string | null, replace: boolean) {
    const current = ++request;
    loading.value = true;
    error.value = null;
    failedCursor = next;
    try {
      const result = next
        ? await api.GET("/api/v1/wallet/operations", {
            params: { query: { cursor: next } },
          })
        : await api.GET("/api/v1/wallet/operations");
      if (!alive || current !== request) {
        return;
      }

      if (!result.data) {
        throw new Error("unavailable");
      }

      const existing = replace ? [] : items.value;
      const seen = new Set(existing.map((item) => item.id));
      const added = result.data.items.filter((item) => {
        if (seen.has(item.id)) {
          return false;
        }

        seen.add(item.id);

        return true;
      });
      items.value = [...existing, ...added];
      cursor.value = result.data.nextCursor;
    } catch {
      if (alive && current === request) {
        error.value = "Не удалось загрузить историю операций";
      }
    } finally {
      if (alive && current === request) {
        loading.value = false;
      }
    }
  }

  async function refresh() {
    await load(null, true);
  }

  async function more() {
    if (!loading.value && cursor.value) {
      await load(cursor.value, false);
    }
  }

  async function retry() {
    if (!loading.value) {
      await load(failedCursor, failedCursor === null);
    }
  }

  onUnmounted(() => {
    alive = false;
    request++;
  });

  return { items, cursor, loading, error, refresh, more, retry };
}
