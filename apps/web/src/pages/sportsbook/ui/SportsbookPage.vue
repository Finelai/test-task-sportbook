<script setup lang="ts">
import { LineList, useLine } from "@/entities/line";
const { snapshot, connection, error } = useLine();
</script>

<template>
  <section aria-labelledby="line-heading">
    <div class="mb-5 flex flex-wrap items-center justify-between gap-2">
      <h2
        id="line-heading"
        class="text-xl font-semibold"
      >
        Линия
      </h2>
      <p
        role="status"
        class="text-sm text-slate-600"
      >
        <template v-if="connection === 'loading'">Загрузка линии</template>
        <template v-else-if="connection === 'reconnecting'"
          >Переподключение</template
        >
        <template v-else>Линия обновляется</template>
      </p>
    </div>
    <p
      v-if="error"
      role="alert"
      class="mb-4 text-sm text-red-700"
    >
      {{ error }}
    </p>
    <LineList
      v-if="snapshot"
      :matches="snapshot.matches"
    />
  </section>
</template>
