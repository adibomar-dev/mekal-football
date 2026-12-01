<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import SiteHeader from '@/components/layout/SiteHeader.vue'
import SiteFooter from '@/components/layout/SiteFooter.vue'
import PageLoader from '@/components/layout/PageLoader.vue'

const route = useRoute()
const bare = computed(() => Boolean(route.meta.bare))
</script>

<template>
  <SiteHeader v-if="!bare" />
  <RouterView />
  <SiteFooter v-if="!bare" />
  <PageLoader />
</template>
