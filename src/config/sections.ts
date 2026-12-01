import type { Component } from 'vue'
import { defineAsyncComponent } from 'vue'
import HeroSection from '../components/sections/HeroSection.vue'

export type SectionId = 'hero' | 'culture' | 'squad' | 'joinSteps' | 'contact'

export interface SectionConfig {
  id: SectionId
  enabled: boolean
  anchor?: string
}

export const homeSections: SectionConfig[] = [
  { id: 'hero', enabled: true },
  { id: 'culture', enabled: true, anchor: 'culture' },
  { id: 'squad', enabled: true, anchor: 'squad' },
  { id: 'joinSteps', enabled: true, anchor: 'join' },
  { id: 'contact', enabled: true }
]

export const sectionComponents: Record<SectionId, Component> = {
  hero: HeroSection,
  culture: defineAsyncComponent(() => import('../components/sections/CultureSection.vue')),
  squad: defineAsyncComponent(() => import('../components/sections/SquadSection.vue')),
  joinSteps: defineAsyncComponent(() => import('../components/sections/JoinStepsSection.vue')),
  contact: defineAsyncComponent(() => import('../components/sections/ContactSection.vue'))
}

export const activeSections = () => homeSections.filter((section) => section.enabled)
