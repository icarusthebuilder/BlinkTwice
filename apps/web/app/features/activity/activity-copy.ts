import type { FeedData } from '@receipts/contracts/agent-api'
import { percent } from '../../theme/format'
import { ratingIdentity } from '../ratings/rating-identity'

export function activityToken(receipt: FeedData<'rating.created'>): string | undefined {
  const identity = ratingIdentity(receipt.mint, receipt.mode, receipt.token)
  if (!receipt.token?.name && !receipt.token?.symbol && !identity.symbol) return
  return identity.symbol ? `${identity.name} (${identity.symbol})` : identity.name
}

export function scanCopy(run: FeedData<'run.finished'>) {
  const status = {
    completed: 'finished',
    failed: 'failed',
    partial: 'partially completed',
    interrupted: 'was interrupted',
  }
  return {
    title: `Scan #${run.id} ${status[run.status]}`,
    summary: `${run.confirmed} token ${run.confirmed === 1 ? 'rating' : 'ratings'} confirmed.`,
  }
}

export function forecastCopy(receipt: FeedData<'rating.created'>) {
  return {
    title: activityToken(receipt)
      ? `${activityToken(receipt)} forecast published`
      : 'Token forecast published',
    summary: `BlinkTwice estimated a ${percent(receipt.p24h)} chance of a price collapse within 24 hours.`,
  }
}

export function outcomeCopy(result: FeedData<'rating.resolved'>) {
  return {
    title: `${result.horizon}-hour forecast settled`,
    summary: result.y
      ? 'A price collapse was observed during the forecast window.'
      : 'The forecast window ended without a price collapse.',
  }
}

export function payoutCopy(payment: FeedData<'payout.sent'>) {
  return {
    title: payment.mode === 'demo' ? 'Payout simulated' : 'Test payout sent',
    summary: `${(payment.amountMicros / 1_000_000).toFixed(6)} test USDC for the ${payment.horizon}-hour forecast.`,
  }
}
