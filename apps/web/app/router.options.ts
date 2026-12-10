import type { RouterScrollBehavior } from 'vue-router'
import type { RouterConfig } from '@nuxt/schema'
import { normalizeBookmark } from './normalizeBookmark'

if (import.meta.client) normalizeBookmark()

const scrollBehavior: RouterScrollBehavior = (to, from, saved) => {
  if (to.path !== from.path) return saved ?? { top: 0 }
}

export default { scrollBehavior } satisfies RouterConfig
