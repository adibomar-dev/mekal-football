<script setup lang="ts">
withDefaults(defineProps<{ active?: boolean }>(), { active: false })
</script>

<template>
    <svg class="armband" :class="{ 'is-active': active }" viewBox="0 0 40 30" aria-hidden="true">
        <path class="armband__body" d="M4 8v13a16 5.5 0 0 0 32 0V8z" />
        <ellipse class="armband__rim" cx="20" cy="8" rx="16" ry="5.5" />
        <ellipse class="armband__hole" cx="20" cy="8" rx="12.5" ry="3.4" />
        <path class="armband__mark" d="M6.5 15.5h6.5v2.2H6.5zM6.5 19.6h6.5v2.2H6.5zM27 15.5h6.5v2.2H27zM27 19.6h6.5v2.2H27z" />
        <text class="armband__mark" x="20" y="23.2" text-anchor="middle">C</text>
    </svg>
</template>

<style scoped>
.armband {
    --rim: #9ba1ae;
    --body: #12141a;
    --hole: #0b0c10;
    --mark: #9ba1ae;

    display: block;
    height: auto;
    overflow: visible;
}

.armband.is-active {
    --rim: #ffb52e;
    --body: var(--c-accent);
    --hole: #5a2e08;
    --mark: #0b0c10;
}

.armband__body {
    fill: var(--body);
    stroke: var(--rim);
    stroke-width: 1.6;
    stroke-linejoin: round;
}

.armband.is-active .armband__body {
    stroke: var(--body);
}

.armband__rim {
    fill: var(--rim);
}

.armband__hole {
    fill: var(--hole);
}

.armband__mark {
    fill: var(--mark);
}

text.armband__mark {
    font-family: var(--font-family);
    font-size: 11px;
    font-weight: 900;
}
</style>
