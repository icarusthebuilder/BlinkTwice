import { defineNuxtConfig } from 'nuxt/config'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  ssr: false,
  router: { options: { hashMode: true } },
  css: ['primeicons/primeicons.css', '~/theme/dashboard.css'],
  app: { head: { title: 'Receipts ? Forecast ledger', htmlAttrs: { lang: 'en' } } },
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
