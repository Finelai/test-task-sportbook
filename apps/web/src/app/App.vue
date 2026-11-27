<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { SportsbookPage } from "@/pages/sportsbook";
import { MyBetsPage } from "@/pages/my-bets";
const route = ref(window.location.hash);

function updateRoute() {
  route.value = window.location.hash;
}

onMounted(() => window.addEventListener("hashchange", updateRoute));
onUnmounted(() => window.removeEventListener("hashchange", updateRoute));
</script>
<template>
  <main class="mx-auto max-w-screen-lg p-4 sm:p-6">
    <h1 class="mb-6 text-2xl font-semibold">
      <span aria-hidden="true">⚽</span> Мини-спортсбук
    </h1>
    <nav
      aria-label="Основная навигация"
      class="mb-6 flex gap-4 border-b border-slate-200"
    >
      <a
        href="#/"
        :aria-current="route !== '#/my-bets' ? 'page' : undefined"
        class="border-b-2 border-transparent px-1 py-2 text-slate-700 aria-[current=page]:border-blue-700 aria-[current=page]:font-semibold"
        >Линия</a
      >
      <a
        href="#/my-bets"
        :aria-current="route === '#/my-bets' ? 'page' : undefined"
        class="border-b-2 border-transparent px-1 py-2 text-slate-700 aria-[current=page]:border-blue-700 aria-[current=page]:font-semibold"
        >Мои ставки</a
      >
    </nav>
    <MyBetsPage v-if="route === '#/my-bets'" />
    <SportsbookPage v-else />
  </main>
</template>
