<script setup lang="ts">
import { onScopeDispose, onMounted, ref } from 'vue'
import Button from 'primevue/button'
import type { ReceiptDetail } from '../../api/receipts'
import { ApiError } from '../../api/http'
import { readReceipt, receiptUrl, verifyReceipt, registerClaim } from '../../api/receipts'
import { signClaim } from '../../wallet/signClaim'
import ReceiptEvidence from './ReceiptEvidence.vue'
import ReceiptReplay from './ReceiptReplay.vue'
import DataState from '../../components/DataState.vue'
import ModeIndicator from '../../components/ModeIndicator.vue'
import RiskGrade from '../../components/RiskGrade.vue'
import { percent, date } from '../../theme/format'
const props = defineProps<{ id: string }>()
const entry = ref<ReceiptDetail>()
const error = ref('')
const missing = ref(false)
const message = ref('')
const verifyText = ref('')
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
  <RouterLink :to="{ name: 'ledger' }">← All receipts</RouterLink>
  <DataState v-if="error" kind="error" :message="error" :retry="!missing" @retry="load" />
  <DataState v-else-if="!entry" kind="loading" message="Loading receipt…" />
  <p v-if="message" role="status">{{ message }}</p>

  <template v-if="entry"
    ><div class="sheet">
      <div class="title optical-title">
        <div>
          <small>Forecast receipt</small>
          <h1>{{ entry.receipt.name }}</h1>
          <ModeIndicator :mode="entry.receipt.mode" />
        </div>
        <RiskGrade :grade="entry.receipt.grade" />
      </div>
      <p>
        {{ entry.start ? date(entry.start) : 'Pending commitment' }} · Method
        {{ entry.receipt.rules.version }}
      </p>
      <div class="grid">
        <div v-for="h in [6, 24] as const" :key="h">
          <strong class="number">{{ percent(entry.receipt.estimates[h]) }}</strong><small
            >{{ h }}h provisional collapse estimate</small
          >
        </div>
      </div>
      <ReceiptEvidence :entry="entry" />
      <h2>Verify this receipt</h2>
      <code>{{ entry.id }}</code>
      <p>
        <Button @click="verify" label="Verify digest" />
        <a :href="receiptUrl(id)" download="receipt.json">Download receipt</a>
      </p>
      <p aria-live="polite">{{ verifyText }}</p>
      <a v-if="entry.signature" :href="'https://explorer.solana.com/tx/' + entry.signature"
        >View mainnet transaction</a
      >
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
      >
        Sign claim
      </Button>
      <ReceiptReplay :entry="entry" /></div
  ></template>
</template>
