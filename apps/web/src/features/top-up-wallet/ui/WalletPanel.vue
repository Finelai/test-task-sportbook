<script setup lang="ts">
import { ref } from "vue";
import type { WalletBalance } from "@/shared/api/types";

defineProps<{
  balance: WalletBalance | null;
  loading: boolean;
  error: string | null;
  creditError: string | null;
  pending: boolean;
  busy: boolean;
  success: boolean;
}>();
const emit = defineEmits<{ submit: [amount: string]; retry: [] }>();
const amount = ref("");
</script>
<template>
  <section
    aria-labelledby="wallet-heading"
    class="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
  >
    <h2
      id="wallet-heading"
      class="text-lg font-semibold"
    >
      Кошелёк
    </h2>
    <p
      v-if="balance"
      class="mt-2"
    >
      Доступно: {{ balance.available }} · Зарезервировано:
      {{ balance.reserved }}
    </p>
    <p
      v-else-if="loading"
      role="status"
      class="mt-2"
    >
      Загрузка баланса…
    </p>
    <p
      v-if="error"
      role="alert"
      class="mt-2 text-red-700"
    >
      {{ error }}
    </p>
    <form
      class="mt-3 flex flex-wrap items-end gap-2"
      @submit.prevent="emit('submit', amount)"
    >
      <label class="flex flex-col gap-1"
        >Сумма пополнения<input
          v-model="amount"
          inputmode="decimal"
          autocomplete="off"
          :disabled="pending || busy"
          class="rounded-lg border border-slate-300 px-3 py-2"
      /></label>
      <button
        type="submit"
        :disabled="pending || busy"
        class="rounded-lg bg-blue-700 px-4 py-2 text-white disabled:opacity-50"
      >
        Пополнить
      </button>
      <button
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
      class="mt-2"
    >
      Есть незавершённое пополнение. Повторите запрос.
    </p>
    <p
      v-if="creditError"
      role="alert"
      class="mt-2 text-red-700"
    >
      {{ creditError }}
    </p>
    <p
      v-if="success"
      role="status"
      class="mt-2 text-green-700"
    >
      Кошелёк пополнен.
    </p>
  </section>
</template>
