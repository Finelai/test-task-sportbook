<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { SportsbookPage } from "@/pages/sportsbook";
import { MyBetsPage } from "@/pages/my-bets";
import { useWallet } from "@/entities/wallet";
import { useCredit } from "@/features/top-up-wallet";
import { WalletSheet } from "@/features/wallet-sheet";
const route = ref(window.location.hash);
const wallet = useWallet();
const revision = ref(0);

async function moneyChanged() {
  await wallet.refresh();
  revision.value++;
}

const credit = useCredit(moneyChanged);

function updateRoute() {
  route.value = window.location.hash;
}

onMounted(() => window.addEventListener("hashchange", updateRoute));
onUnmounted(() => window.removeEventListener("hashchange", updateRoute));
</script>
<template>
  <main class="mx-auto max-w-screen-lg p-4 sm:p-6">
    <header class="mb-6 flex flex-wrap items-center justify-between gap-4">
      <h1 class="text-2xl font-semibold">
        <span aria-hidden="true">⚽</span> Мини-спортсбук
      </h1>
      <WalletSheet
        :balance="wallet.balance.value"
        :loading="wallet.loading.value"
        :error="wallet.error.value"
        :credit-error="credit.error.value"
        :pending="credit.pending.value"
        :busy="credit.busy.value"
        :success="credit.success.value"
        :revision="revision"
        @refresh="wallet.refresh"
        @submit="credit.submit"
        @retry="credit.retry"
      />
    </header>
    <nav
      aria-label="Основная навигация"
      class="mb-6 flex gap-4 border-b border-slate-200"
    >
      <a
        href="#/"
        data-testid="nav-line"
        :aria-current="route !== '#/my-bets' ? 'page' : undefined"
        class="border-b-2 border-transparent px-1 py-2 text-slate-700 aria-[current=page]:border-blue-700 aria-[current=page]:font-semibold"
        >Линия</a
      >
      <a
        href="#/my-bets"
        data-testid="nav-my-bets"
        :aria-current="route === '#/my-bets' ? 'page' : undefined"
        class="border-b-2 border-transparent px-1 py-2 text-slate-700 aria-[current=page]:border-blue-700 aria-[current=page]:font-semibold"
        >Мои ставки</a
      >
    </nav>
    <MyBetsPage v-if="route === '#/my-bets'" />
    <SportsbookPage
      v-else
      :refresh-wallet="moneyChanged"
    />
  </main>
</template>
