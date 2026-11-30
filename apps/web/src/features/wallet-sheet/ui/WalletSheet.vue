<script setup lang="ts">
import { nextTick, ref, watch } from "vue";
import type { WalletBalance } from "@/shared/api/types";
import { useWalletHistory } from "../model/use-wallet-history";
const props = defineProps<{
  balance: WalletBalance | null;
  loading: boolean;
  error: string | null;
  creditError: string | null;
  pending: boolean;
  busy: boolean;
  success: boolean;
  revision: number;
}>();
const emit = defineEmits<{
  refresh: [];
  submit: [amount: string];
  retry: [];
}>();
const dialog = ref<HTMLDialogElement | null>(null);
const trigger = ref<HTMLButtonElement | null>(null);
const open = ref(false);
const amount = ref("");
const history = useWalletHistory();

function show() {
  if (!dialog.value || open.value) {
    return;
  }

  dialog.value.showModal();
  open.value = true;
  emit("refresh");
  void history.refresh();
}

function close() {
  dialog.value?.close();
}

function closed() {
  open.value = false;
  void nextTick(() => trigger.value?.focus());
}

watch(
  () => props.revision,
  () => {
    if (open.value) {
      void history.refresh();
    }
  },
);

function date(value: string) {
  return new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}
</script>
<template>
  <button
    ref="trigger"
    data-testid="wallet-trigger"
    type="button"
    aria-haspopup="dialog"
    :aria-expanded="open"
    class="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
    @click="show"
  >
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      class="h-5 w-5"
    >
      <path d="M4 6h14a2 2 0 0 1 2 2v10H5a2 2 0 0 1-2-2V7a3 3 0 0 1 3-3h12" />
      <path d="M20 10h-5a2 2 0 0 0 0 4h5" />
      <circle
        cx="15"
        cy="12"
        r=".5"
        fill="currentColor"
      />
    </svg>
    <span
      v-if="balance"
      data-testid="wallet-trigger-balance"
      >{{ balance.available }}</span
    ><span v-else-if="loading">Загрузка…</span><span v-else>Кошелёк</span
    ><span
      v-if="error"
      aria-label="Ошибка обновления баланса"
      class="text-red-700"
      >!</span
    >
  </button>
  <dialog
    ref="dialog"
    data-testid="wallet-dialog"
    aria-labelledby="wallet-title"
    class="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-md overflow-hidden bg-white p-0 shadow-xl backdrop:bg-black/50"
    @click.self="close"
    @close="closed"
  >
    <div class="flex h-full flex-col">
      <header
        class="flex items-center justify-between border-b border-slate-200 p-4"
      >
        <h2
          id="wallet-title"
          class="text-xl font-semibold"
        >
          Кошелёк
        </h2>
        <button
          type="button"
          aria-label="Закрыть кошелёк"
          data-testid="wallet-close"
          class="rounded-lg border border-slate-300 px-3 py-2"
          @click="close"
        >
          ✕
        </button>
      </header>
      <div class="flex min-h-0 flex-1 flex-col gap-4 p-4">
        <div>
          <p v-if="balance">
            Доступно:
            <span data-testid="wallet-available">{{ balance.available }}</span>
          </p>
          <p v-if="balance">Зарезервировано: {{ balance.reserved }}</p>
          <p
            v-if="!balance && loading"
            role="status"
          >
            Загрузка баланса…
          </p>
          <p
            v-if="error"
            role="alert"
            class="text-red-700"
          >
            {{ error }}
          </p>
        </div>
        <form
          class="flex flex-wrap items-end gap-2"
          @submit.prevent="emit('submit', amount)"
        >
          <label class="flex flex-col gap-1"
            >Сумма пополнения<input
              v-model="amount"
              data-testid="credit-amount"
              inputmode="decimal"
              autocomplete="off"
              :disabled="pending || busy"
              class="rounded-lg border border-slate-300 px-3 py-2" /></label
          ><button
            type="submit"
            data-testid="credit-submit"
            :disabled="pending || busy"
            class="rounded-lg bg-blue-700 px-4 py-2 text-white disabled:opacity-50"
          >
            Подтвердить</button
          ><button
            v-if="pending"
            type="button"
            :disabled="busy"
            class="rounded-lg border border-slate-300 px-4 py-2"
            @click="emit('retry')"
          >
            Повторить пополнение
          </button>
        </form>
        <p
          v-if="pending && !creditError"
          role="status"
        >
          Есть незавершённое пополнение.
        </p>
        <p
          v-if="creditError"
          role="alert"
          class="text-red-700"
        >
          {{ creditError }}
        </p>
        <p
          v-if="success"
          role="status"
          class="text-green-700"
        >
          Кошелёк пополнен.
        </p>
        <section
          aria-labelledby="history-title"
          class="flex min-h-0 flex-1 flex-col"
        >
          <h3
            id="history-title"
            class="mb-2 font-semibold"
          >
            История операций
          </h3>
          <div class="min-h-0 overflow-y-auto">
            <p
              v-if="history.loading.value && !history.items.value.length"
              role="status"
            >
              Загрузка истории…
            </p>
            <p v-else-if="!history.error.value && !history.items.value.length">
              Операций пока нет
            </p>
            <ul
              v-if="history.items.value.length"
              class="divide-y divide-slate-200"
            >
              <li
                v-for="item in history.items.value"
                :key="item.id"
                :data-testid="`wallet-operation-${item.type}`"
                class="flex items-center justify-between gap-3 py-3"
              >
                <div>
                  <p>
                    {{ item.type === "credit" ? "Пополнение" : "Списание" }}
                  </p>
                  <time
                    :datetime="item.createdAt"
                    class="text-sm text-slate-500"
                    >{{ date(item.createdAt) }}</time
                  >
                </div>
                <span
                  :class="
                    item.type === 'credit' ? 'text-green-700' : 'text-slate-900'
                  "
                  >{{ item.type === "credit" ? "+" : "−"
                  }}{{ item.amount }}</span
                >
              </li>
            </ul>
            <p
              v-if="history.error.value"
              role="alert"
              class="mt-2 text-red-700"
            >
              {{ history.error.value }}
            </p>
            <button
              v-if="history.error.value"
              type="button"
              :disabled="history.loading.value"
              class="mt-2 rounded-lg border border-slate-300 px-3 py-2"
              @click="history.retry"
            >
              Повторить</button
            ><button
              v-else-if="history.cursor.value"
              type="button"
              :disabled="history.loading.value"
              class="mt-2 rounded-lg border border-slate-300 px-3 py-2"
              @click="history.more"
            >
              {{ history.loading.value ? "Загрузка…" : "Показать ещё" }}
            </button>
          </div>
        </section>
      </div>
    </div>
  </dialog>
</template>
