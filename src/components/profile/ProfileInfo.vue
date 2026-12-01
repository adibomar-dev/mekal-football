<script setup lang="ts">
import { computed } from 'vue'
import { POSITION_NAMES, type Player } from '@/types/player'

const props = defineProps<{ player: Player }>()

const groups = computed(() => {
    const { player } = props
    const { profile } = player
    return [
        { label: 'Full name', value: profile.fullName && profile.fullName !== player.name ? profile.fullName : null },
        { label: 'Also plays', value: profile.secondaryPositions.length ? profile.secondaryPositions.map((position) => POSITION_NAMES[position]).join(', ') : null },
        { label: 'Height', value: profile.heightCm ? `${profile.heightCm} cm` : null },
        { label: 'Joined Mekal', value: profile.joinedYear ? String(profile.joinedYear) : null },
        { label: 'Favourite club', value: profile.favouriteClub },
        { label: 'Favourite player', value: profile.favouritePlayer }
    ].filter((group) => group.value)
})
</script>

<template>
    <dl v-if="groups.length" class="info">
        <div v-for="group in groups" :key="group.label" class="info__group">
            <dt>{{ group.label }}</dt>
            <dd>{{ group.value }}</dd>
        </div>
    </dl>
</template>

<style scoped>
.info {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: var(--space-4) var(--space-5);
    margin: 0;
}

.info__group {
    display: grid;
    gap: 4px;
    padding-left: var(--space-3);
    border-left: 2px solid var(--c-line-strong);
}

.info dt {
    font-size: 0.6875rem;
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-text-muted);
}

.info dd {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 650;
    line-height: 1.35;
}
</style>
