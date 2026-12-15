<script setup lang="ts">
import { computed, ref, watchPostEffect } from 'vue'
import { useRoute } from 'vue-router'
import { matchCitation } from './matchCitation'
import type { RatingDetail } from '../../api/ratings'
import { evidenceCopy } from './evidence-copy'
import { date } from '../../theme/format'

const props = defineProps<{ analyst: RatingDetail['analyst'] }>()
const citations = computed(() =>
  props.analyst.rating.claims.map((claim) => {
    const source = matchCitation(claim, props.analyst.evidence)
    const influence = props.analyst.contributions.find((factor) =>
      factor.citations.some(
        (citation) => citation.evidenceId === claim.evidenceId && citation.field === claim.field,
      ),
    )
    return { claim, source, influence }
  }),
)
const route = useRoute()
const evidenceList = ref<HTMLUListElement>()
watchPostEffect(() => {
  const citation = route.query.citation
  if (typeof citation !== 'string' || !/^[1-9]\d*$/.test(citation)) return
  evidenceList.value?.querySelector<HTMLElement>(`[data-citation="${citation}"]`)?.focus()
})
</script>
<template>
  <h2>Forecast evidence</h2>
  <p>{{ analyst.path === 'fallback' ? 'Deterministic fallback' : analyst.model }}</p>
  <p v-if="!citations.length">No cited observations are available for this forecast.</p>
  <ul v-else ref="evidenceList" class="rating-evidence">
    <li
      v-for="({ claim, source, influence }, index) in citations"
      :key="index"
      :data-citation="index + 1"
      tabindex="-1"
    >
      <strong v-if="source && influence"
        >{{ influence.feature }}
        {{
          influence.logOdds > 0
            ? 'raised the estimated risk'
            : influence.logOdds < 0
              ? 'lowered the estimated risk'
              : 'had a neutral effect'
        }}</strong
      >
      <p>{{ evidenceCopy(claim) }}</p>
      <template v-if="source"
        ><small>Observed {{ date(source.at) }}</small
        ><code>{{ source.source }}</code></template
      >
      <small v-else>Citation unavailable</small>
    </li>
  </ul>
</template>

<style scoped>
.rating-evidence {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  gap: var(--brand-gap);
  margin: 1rem 0 0;
}
.rating-evidence li {
  background: var(--brand-canvas);
  border: 1px solid var(--brand-border);
  border-radius: var(--brand-card-radius);
  padding: 1rem;
}
.rating-evidence p {
  margin: 0.5rem 0;
}
.rating-evidence code {
  display: block;
  font-size: 0.78rem;
  margin-top: 0.45rem;
}
</style>
