<script setup lang="ts">
import '../theme/ratings-home.css'
</script>

<template>
  <section class="forecast-intro missing-page" aria-labelledby="missing-heading">
    <h1 id="missing-heading">Page not found</h1>
    <p>Browse the latest token ratings or find a forecast receipt in the ledger.</p>
    <div class="recovery-links">
      <RouterLink class="browse-forecasts" :to="{ name: 'ratings' }">
        Go to Ratings Home <i class="pi pi-arrow-right" aria-hidden="true" />
      </RouterLink>
      <RouterLink class="ledger-link" :to="{ name: 'ledger' }">Open forecast ledger</RouterLink>
    </div>
  </section>
</template>

<style scoped>
.missing-page {
  max-width: 48rem;
  margin-inline: auto;
}
.missing-page h1 {
  margin-top: 0;
  font-size: clamp(2.8rem, 5vw, 4.8rem);
  line-height: 1;
}
.recovery-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1.35rem;
}
.recovery-links a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
}
.browse-forecasts {
  text-decoration: none;
}
.ledger-link {
  color: var(--brand-ink);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
</style>
