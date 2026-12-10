<script setup lang="ts">
import type { ReceiptDetail } from '../../api/receipts'
defineProps<{ entry: ReceiptDetail }>()
const statusLabels = {
  awaiting_outcomes: 'Awaiting outcomes',
  pending: 'Settlement pending',
  reconciliation: 'Awaiting payment reconciliation',
  paid: 'Paid',
  no_payout: 'No payout due',
  ineligible: 'Ineligible',
} satisfies Record<ReceiptDetail['settlement']['status'], string>
</script>
<template>
  <h3>Settlement</h3>
  <p>
    {{ entry.settlement.simulated ? 'Simulation · ' : ''
    }}{{ statusLabels[entry.settlement.status] }} · {{ entry.settlement.claimantCount }} claimants ·
    {{ entry.settlement.confirmedPaymentCount }} confirmed devnet transfers
  </p>
  <p v-if="entry.settlement.shareMicroUsdc !== null">
    {{ entry.settlement.shareMicroUsdc / 1000000 }} devnet USDC per claimant
  </p>
  <p v-if="entry.settlement.reason">Recovery status · {{ entry.settlement.reason }}</p>
  <p v-for="payment in entry.payments" :key="payment.signature">
    {{ payment.amount / 1000000 }} devnet USDC ·
    <span v-if="entry.settlement.simulated">simulated transfer</span>
    <a v-else :href="'https://explorer.solana.com/tx/' + payment.signature + '?cluster=devnet'"
      >Confirmed devnet transfer</a
    >
  </p>
</template>
