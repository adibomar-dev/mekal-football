<script setup lang="ts">
import { computed, ref } from 'vue'
import TacticalPitch from '@/components/xi/TacticalPitch.vue'
import { useSquadBuilder } from '@/composables/useSquadBuilder'
import { site } from '@/config/site'
import crest from '@/assets/mekal-crest.png'

const builder = useSquadBuilder()
const root = ref<HTMLElement | null>(null)

const slotCount = computed(() => builder.formation.value.slots.length)

defineExpose({ el: root })
</script>

<template>
    <div class="stage" aria-hidden="true">
        <div ref="root" class="poster">
            <div class="poster__texture" />

            <header class="poster__head">
                <div class="poster__club">
                    <img :src="crest" alt="" width="437" height="457" />
                    <span>Mekal FC</span>
                </div>
                <span class="poster__formation">{{ builder.formation.value.label }}</span>
            </header>

            <h1 class="poster__title">My Mekal <span class="accent">XI</span></h1>

            <div class="poster__pitch">
                <TacticalPitch :entries="builder.lineup.value" :captain-id="builder.captainId.value" readonly />
            </div>

            <dl class="poster__stats">
                <div>
                    <dt>Avg. starting OVR</dt>
                    <dd class="num">{{ builder.averageRating.value ?? '—' }}</dd>
                </div>
                <div>
                    <dt>Captain</dt>
                    <dd>{{ builder.captain.value?.name ?? '—' }}</dd>
                </div>
                <div>
                    <dt>Starting XI</dt>
                    <dd class="num">{{ builder.filled.value }}/{{ slotCount }}</dd>
                </div>
            </dl>

            <footer class="poster__foot">
                <p class="poster__closing">That's my XI. <span class="accent">What's yours?</span></p>
                <p class="poster__tags">{{ site.hashtag }} · {{ site.handle }}</p>
                <p class="poster__fine">Fan-made lineup. Not an official Mekal FC selection.</p>
            </footer>
        </div>
    </div>
</template>

<style scoped>
.stage {
    position: fixed;
    left: -10000px;
    top: 0;
    pointer-events: none;
}

.poster {
    position: relative;
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr) auto auto;
    gap: 12px;
    width: 600px;
    height: 750px;
    padding: 26px 32px 22px;
    overflow: hidden;
    isolation: isolate;
    background: radial-gradient(80% 60% at 50% 40%, #151b19, var(--c-canvas) 75%);
    color: var(--c-text);
    font-family: var(--font-family);
}

.poster__texture {
    position: absolute;
    inset: 0;
    z-index: -1;
    background: repeating-linear-gradient(115deg, transparent 0 22px, rgb(245 163 11 / 0.03) 22px 23px);
}

.poster__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.poster__club {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 15px;
    font-stretch: var(--font-display-stretch);
    font-weight: var(--font-display-weight);
    text-transform: uppercase;
}

.poster__club img {
    width: 34px;
    height: auto;
}

.poster__formation {
    padding: 4px 10px;
    border: 1px solid rgb(245 163 11 / 0.5);
    font-size: 15px;
    font-stretch: 70%;
    font-weight: 850;
    letter-spacing: 0.06em;
    color: var(--c-accent);
}

.poster__title {
    font-size: 52px;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.9;
    text-transform: uppercase;
}

.poster__pitch {
    justify-self: center;
    height: 100%;
    min-height: 0;
    aspect-ratio: 4 / 5;
}

.poster__stats {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 18px;
    margin: 0;
    padding-top: 10px;
    border-top: 1px solid var(--c-line);
}

.poster__stats dt {
    font-size: 10px;
    font-weight: 650;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--c-text-muted);
}

.poster__stats dd {
    margin: 2px 0 0;
    font-size: 24px;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
    text-transform: uppercase;
}

.poster__foot {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: baseline;
    gap: 8px 16px;
}

.poster__closing {
    grid-column: 1 / -1;
}

.poster__closing {
    font-size: 30px;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
    text-transform: uppercase;
}

.poster__tags {
    font-size: 13px;
    font-weight: 650;
    color: var(--c-text-muted);
}

.poster__fine {
    text-align: right;
    font-size: 10px;
    color: var(--c-text-faint);
}
</style>
