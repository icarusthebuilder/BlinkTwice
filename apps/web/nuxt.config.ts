import { defineNuxtConfig } from 'nuxt/config'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  ssr: false,
  router: { options: { hashMode: true } },
  css: ['primeicons/primeicons.css', '~/theme/dashboard.css', '~/theme/optics.css'],
  app: {
    head: {
      title: 'BlinkTwice | Token risk ratings',
      htmlAttrs: { lang: 'en' },
      link: [{ rel: 'icon', href: '/brand/robot-icon.svg', type: 'image/svg+xml' }],
    },
  },
  devtools: { enabled: false },
  typescript: {
    tsConfig: { compilerOptions: { noUncheckedIndexedAccess: false } },
    serverTsConfig: { compilerOptions: { noUncheckedIndexedAccess: false } },
  },
  nitro: {
    preset: 'node-server',
    rollupConfig: { external: ['@solana/web3.js'] },
    externals: { inline: ['@receipts/engine', '@receipts/contracts'] },
  },
})
