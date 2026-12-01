<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { Analytics, type BeforeSend } from '@vercel/analytics/vue'
import SiteHeader from '@/components/layout/SiteHeader.vue'
import SiteFooter from '@/components/layout/SiteFooter.vue'
import PageLoader from '@/components/layout/PageLoader.vue'

const route = useRoute()
const bare = computed(() => Boolean(route.meta.bare))

// Invitation links carry a secret token in the path (/register/<token>): never send it to analytics.
const redactTokens: BeforeSend = (event) => ({ ...event, url: event.url.replace(/\/register\/[^/?#]+/, '/register/[token]') })
</script>

<template>
  <SiteHeader v-if="!bare" />
  <RouterView />
  <SiteFooter v-if="!bare" />
  <PageLoader />
  <Analytics :before-send="redactTokens" />
</template>
