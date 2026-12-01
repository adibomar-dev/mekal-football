<script setup lang="ts">
import { activeSections, sectionComponents } from '@/config/sections'

const sections = activeSections()
</script>

<template>
  <main class="home">
    <component :is="sectionComponents[section.id]" v-for="section in sections" :id="section.anchor" :key="section.id" />
  </main>
</template>

<style scoped>
.home {
  display: grid;
  gap: var(--section-gap);
  padding-bottom: var(--section-gap);
}
</style>
