<template>
  <main class="missing container">
    <p class="eyebrow">404 · Offside</p>
    <h1 class="display">Wrong end of the pitch</h1>
    <RouterLink class="btn btn--primary" to="/">Back to home</RouterLink>
  </main>
</template>

<style scoped>
.missing {
  display: grid;
  justify-items: start;
  gap: var(--space-5);
  padding-block: var(--space-9);
}
</style>
