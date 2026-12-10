import PrimeVue from 'primevue/config'
import Aura from '@primeuix/themes/aura'
export default defineNuxtPlugin(({ vueApp }) => {
  vueApp.use(PrimeVue, { theme: { preset: Aura, options: { darkModeSelector: false } } })
})
