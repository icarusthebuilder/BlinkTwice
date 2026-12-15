<script setup lang="ts">
import { onScopeDispose, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import ReceiptForecast from './ReceiptForecast.vue'
import '../../theme/ratings-home.css'
import Button from 'primevue/button'
import type { ReceiptDetail } from '../../api/receipts'
import { ApiError } from '../../api/http'
import { readReceipt, receiptUrl, verifyReceipt, registerClaim } from '../../api/receipts'
import { signClaim } from '../../wallet/signClaim'
import ReceiptEvidence from './ReceiptEvidence.vue'
import ReceiptReplay from './ReceiptReplay.vue'
import DataState from '../../components/DataState.vue'
const props = defineProps<{ id: string }>()
const router = useRouter()
const previousPath = router.options.history.state.back
const ledgerPath =
  typeof previousPath === 'string' && router.resolve(previousPath).name === 'ledger'
    ? previousPath
    : { name: 'ledger' }
const entry = ref<ReceiptDetail>()
const error = ref('')
const missing = ref(false)
const message = ref('')
const verifyText = ref('')
const verifying = ref(false)
const busy = ref(false)
const controller = new AbortController()
onScopeDispose(() => controller.abort())
async function load(): Promise<void> {
  error.value = ''
  try {
    entry.value = await readReceipt(props.id, controller.signal)
  } catch (cause) {
    if (controller.signal.aborted) return
    missing.value = cause instanceof ApiError && cause.status === 404
    error.value = missing.value ? 'Receipt not found.' : 'Could not load this receipt.'
  }
}
onMounted(load)
async function verify(): Promise<void> {
  if (verifying.value) return
  verifying.value = true
  verifyText.value = 'Verifying digest…'
  try {
    const proof = await verifyReceipt(props.id, controller.signal)
    verifyText.value = !proof.content
      ? 'Digest mismatch'
      : proof.onchain === null
        ? entry.value?.receipt.mode === 'demo'
          ? 'Fixture digest matches.'
          : 'Digest verified. Mainnet proof unavailable.'
        : proof.onchain
          ? 'Digest and mainnet commitment verified.'
          : 'Mainnet commitment mismatch.'
  } catch {
    verifyText.value = 'Verification service unavailable.'
  } finally {
    verifying.value = false
  }
}
async function submit(): Promise<void> {
  if (busy.value) return
  busy.value = true
  try {
    const claim = await signClaim(props.id)
    if (controller.signal.aborted) return
    await registerClaim(props.id, claim)
    message.value = 'Claim recorded.'
    if (!controller.signal.aborted) await load()
  } catch (cause) {
    message.value = cause instanceof Error ? cause.message : 'Claim failed.'
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <RouterLink class="back-link" :to="ledgerPath">← Forecast ledger</RouterLink>
  <DataState v-if="error" kind="error" :message="error" :retry="!missing" @retry="load" />
  <DataState v-else-if="!entry" kind="loading" message="Loading receipt…" />
  <div v-else class="receipt-detail">
    <ReceiptForecast :entry="entry" />
    <section class="receipt-panel replay"><ReceiptReplay :entry="entry" /></section>
    <section class="receipt-panel"><ReceiptEvidence :entry="entry" /></section>
    <div class="receipt-tools">
      <section class="receipt-panel">
        <h2>Verify this receipt</h2>
        <div class="actions">
          <Button @click="verify" :disabled="verifying" label="Verify digest" />
          <a :href="receiptUrl(id)" download="receipt.json">Download receipt</a>
        </div>
        <p role="status">{{ verifyText }}</p>
        <details>
          <summary>Receipt identifiers</summary>
          <dl class="identifiers">
            <dt>Receipt digest</dt>
            <dd>
              <code>{{ entry.id }}</code>
            </dd>
            <dt>Mint</dt>
            <dd>
              <code>{{ entry.receipt.mint }}</code>
            </dd>
            <dt>Pool</dt>
            <dd>
              <code>{{ entry.receipt.pool }}</code>
            </dd>
            <dt>Method hash</dt>
            <dd>
              <code>{{ entry.receipt.methodHash }}</code>
            </dd>
            <dt>Evidence hash</dt>
            <dd>
              <code>{{ entry.receipt.evidenceHash }}</code>
            </dd>
            <template v-if="entry.signature">
              <dt>Commitment signature</dt>
              <dd>
                <a
                  v-if="entry.receipt.mode === 'live'"
                  :href="'https://explorer.solana.com/tx/' + entry.signature"
                  >{{ entry.signature }}</a
                >
                <code v-else>{{ entry.signature }}</code>
              </dd>
            </template>
          </dl>
        </details>
      </section>
      <section class="receipt-panel">
        <h2>Claims</h2>
        <p>
          {{ entry.receipt.reserve / 1000000 }} devnet USDC reserved at issuance ·
          {{ entry.claims }} claimed
        </p>
        <Button
          v-if="
            entry.receipt.mode === 'live' &&
            entry.receipt.reserve &&
            entry.start !== null &&
            Date.now() / 1000 < entry.start + entry.receipt.rules.claimSeconds
          "
          :disabled="busy"
          @click="submit"
          label="Sign claim"
        />
        <p role="status">{{ message }}</p>
      </section>
    </div>
  </div>
</template>
<style scoped>
.back-link {
  display: inline-block;
  margin-bottom: 1rem;
}
.receipt-detail,
.receipt-tools {
  display: grid;
  gap: var(--brand-gap);
  overflow-wrap: anywhere;
}
.receipt-tools {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.receipt-detail :deep(.receipt-panel) {
  min-width: 0;
  border: 1px solid var(--brand-border);
  border-radius: var(--brand-card-radius);
  background: var(--brand-surface);
  padding: clamp(1.1rem, 2.4vw, 2rem);
}
.receipt-detail :deep(h2) {
  margin: 0;
  font-size: clamp(1.5rem, 2.4vw, 2.1rem);
}
.receipt-detail :deep(details:last-child) {
  border-bottom: 0;
  padding-bottom: 0;
}
.receipt-detail :deep(summary) {
  font-weight: 650;
}
.receipt-detail :deep(pre) {
  background: var(--brand-canvas);
}
.receipt-detail :deep(.p-button) {
  border-radius: 2rem;
  color: var(--brand-ink);
  background: var(--brand-surface);
  border-color: var(--brand-muted);
}
.receipt-detail :deep(.replay .p-button) {
  background: var(--brand-ink);
  color: white;
  border-color: var(--brand-ink);
}
.actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 1rem;
  margin-top: 1rem;
}
.identifiers {
  grid-template-columns: minmax(0, 1fr);
  gap: 0.25rem;
}
.identifiers dt {
  color: var(--brand-muted);
  margin-top: 0.6rem;
}
[role='status']:empty {
  margin: 0;
}
@media (max-width: 700px) {
  .receipt-tools {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
