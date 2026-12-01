import { createApp } from 'vue'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/archivo/wdth-italic.css'
import './theme/tokens.css'
import './theme/base.css'
import './theme/motion.css'
import App from './App.vue'
import { router } from './router'
import { installPageLoader } from './composables/usePageLoader'

const hideBoot = () => {
    const boot = document.getElementById('boot')
    if (!boot) return
    boot.classList.add('is-done')
    boot.addEventListener('transitionend', () => boot.remove(), { once: true })
    setTimeout(() => boot.remove(), 600)
}

installPageLoader(router, hideBoot)
createApp(App).use(router).mount('#app')
