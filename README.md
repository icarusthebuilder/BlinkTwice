# BlinkTwice

**An autonomous AI analyst that rates new Solana tokens' collapse risk, commits every rating onchain before the outcome, scores itself against CoinGecko's GT Score, and pays out when it's wrong.**

- **Live app:** https://blinktwice.43-156-127-79.sslip.io (live ratings and Solana mainnet commitments)
- **Demo video (â‰¤ 3 min):** _TODO: add the link before submission_
- **Track:** Long Tail: AI Agents with CoinGecko Data

Long-tail token risk scores and AI "calls" can't be checked: scores change silently and misses get deleted. BlinkTwice makes every forecast accountable:

1. **Scan.** Every 10 minutes it discovers young Solana pools with CoinGecko onchain data and logs why candidates are skipped.
2. **Gather evidence.** It reads seven CoinGecko sources per token (info, top holders, holder trend, top traders, pool, OHLCV, trades) and freezes them with endpoint and collection time.
3. **Rate.** The AI analyst (Codex CLI or Claude) outputs the probability of collapse within **6h** and **24h** and a credit-style grade (**AAAâ€“D**). Every number it cites must match an evidence id.
4. **Commit.** Before the outcome is known, the rating hash is committed to **Solana mainnet** with the Memo program.
5. **Resolve and score.** After each horizon it resolves the outcome from CoinGecko OHLCV and reserve data and scores itself (Brier) against CoinGecko's **GT Score**.
6. **Pay.** When it does worse than GT Score, it pays **devnet USDC** from its own treasury to the wallets that claimed the rating.
7. **Review.** Each UTC day it freezes the previous day's results and commits the review onchain.

## Quickstart (demo, no keys)

Use Node.js 22.22 or later with built-in SQLite support.

```sh
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:4310**. The default demo seeds two v2 ratings and three legacy receipts in memory on each startup. It runs without API keys, a wallet, or RPC access.

> Demo data is synthetic and labeled `simulated`. It demonstrates the mechanics only; it is not a track record. Live ratings come only from `RECEIPTS_MODE=live`.

| Ratings feed | Rating: evidence, commitment, outcome, payout | Track record vs GT Score |
| --- | --- | --- |
| ![Ratings feed](docs/images/ratings.png) | ![Rating detail](docs/images/rating.png) | ![Track record](docs/images/track-record.png) |

Screenshots show the synthetic demo. Regenerate them with `npm run screenshots` while `npm start` is running.

## Three-minute judge walkthrough

With a server-side `COINGECKO_API_KEY`, open **Live pools** at `/#/market` to see current Solana discovery data, even in demo mode. Select **View receipt** next to a 24h grade to inspect the latest committed forecast for that pool and mint. A newly discovered pool can show **No committed rating** until the agent commits a forecast. The column identifies simulated or live ratings from the active ledger. Discovery data is cached for ten minutes and each request checks the ledger for new commitments.

Start the default demo with the commands above. If you have a live configuration, set `RECEIPTS_MODE=demo` in your shell before starting. Once dependencies are installed, the walkthrough works offline.

Leave **Ratings** open to follow new forecasts and settlements. The cards refresh when the feed connects or a rating is created or resolved. During an interruption, the last loaded cards stay visible. **Retry** restores the feed or reloads the list. A signed live commitment links to Solana Explorer. Demo cards show a simulated commitment and link to the local receipt.

| Time | Action | Evidence to inspect |
| --- | --- | --- |
| 0:00 to 0:35 | From **Ratings**, find the **Settled rating** and open its mint or a cited reason. | Compare its grade and the two collapse probabilities. The synthetic run uses the deterministic fallback. |
| 0:35 to 1:10 | Open a cited reason, read **Forecast evidence**, then select **Copy forecast**. Open the copied URL in a new tab. | The text includes the demo label, mint, grade and both forecast probabilities. The link focuses the same citation. |
| 1:10 to 1:45 | Click **Verify commitment**. | Check the content hashes and locally simulated memo. Compare commitment time with the breach time and deadlines below. |
| 1:45 to 2:30 | Read **Outcomes and payouts**. | GT earned the lower Brier score. The difference determined the simulated claimant payout at each horizon. |
| 2:30 to 3:00 | Follow **All ratings**, then **Compare all committed ratings**. Switch from **24h** to **6h** and open the receipt under **Largest losses to GT**. | Each horizon has one scored forecast out of two. At 6h the other receipt is unresolved. The simulated payout of 0.392547 devnet USDC and both Brier losses match the linked receipt. |

The synthetic scores demonstrate settlement mechanics. Predictive accuracy requires prospective live outcomes.

From **Track record**, open **Daily reviews**, choose the demo UTC day, and select **Losses to GT**. Follow **Open receipt** on the 24h result and compare both Brier scores with the snapshot. A review groups horizons by their due date in UTC.

Open **Agent activity** to inspect either demo scan. Under **Candidate decisions**, follow **Open receipt** and compare the mint and pool. Return to **Recent activity** and open **Rating resolved** or **Payout sent** to inspect the corresponding horizon and simulated payment.

`GET /api/ratings/track-record?horizon=24h` summarizes finalized v2 ratings in the current ledger. Choose `6h` or `24h` (default). Both mean Brier losses use the same scored outcomes. Skill equals one minus the agent mean divided by the GT-derived mean. Undefined statistics return null. Calibration groups forecasts by the selected horizonâ€™s probability, while risk grades always describe 24h risk. Daily means use the UTC commitment date. Paid totals sum signed transfers in integer micro-USDC.

For frontend integration and the full v2 API, see [docs/reference.md](docs/reference.md#sprint-12-backend-walkthrough).


## How CoinGecko API is used

CoinGecko onchain data drives every step: discovery, evidence, the GT Score benchmark, and the outcome that scores each forecast. All requests go to `https://pro-api.coingecko.com/api/v3` with the `x-cg-pro-api-key` header (network id `solana`).

| Step | Endpoint | Used for |
| --- | --- | --- |
| Discover | `GET /onchain/networks/solana/new_pools` | Fresh pools every 10 minutes |
| Discover | `GET /onchain/pools/megafilter?networks=solana&pool_created_hour_max=72&sort=pool_created_at_desc` | Young pools with reserve and h1 volume (Analyst plan) |
| Discover | `GET /onchain/networks/solana/dexes/pumpswap/pools` | Pump.fun graduations |
| Evidence + benchmark | `GET /onchain/networks/solana/tokens/{mint}/info` | GT Score (benchmark), mint/freeze authority, developer holding, top-10 share, holder count |
| Evidence | `GET /onchain/networks/solana/tokens/{mint}/top_holders?include_pnl_details=true` | Holder concentration and unrealized PnL |
| Evidence | `GET /onchain/networks/solana/tokens/{mint}/holders_chart?days=7` | Holder trend |
| Evidence | `GET /onchain/networks/solana/tokens/{mint}/top_traders?sort=realized_pnl_usd_desc` | Profit already taken |
| Evidence + tracking | `GET /onchain/networks/solana/pools/{pool}` | Reserve, h1 buys/sells, 30-minute reserve slots after commitment |
| Evidence + resolution | `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute?aggregate=5&currency=usd&token=base` | Reference price and collapse detection |
| Evidence | `GET /onchain/networks/solana/pools/{pool}/trades` | Recent sell pressure |

Eligibility for a rating: pool age 1â€“72 h, `reserve_in_usd` â‰¥ $10,000, h1 volume â‰¥ $5,000, a successful `/info` read (so a GT Score benchmark exists), no pending issuance for the mint, and no rating of the same mint in the previous 24 hours. Analyst-only endpoints that return 401/402/403 are recorded as unavailable evidence instead of failing the run.

Legacy v1 issuance uses the same three discovery feeds with a narrower window: it considers pools created in the last 24 hours with positive reported liquidity and excludes tokens with an existing CoinGecko listing ID. A fresh pool is a proxy for an early launch. It does not establish the mint's creation time. For each mint, the highest-liquidity eligible pool seen in this scan is pinned. Launchpad metadata identifies completed graduations. The initial budget is three original receipts per scan, prioritized by discovered liquidity. Skips are visible in the ledger.

The worker gathers pool liquidity and trade counts, token metadata and authorities, top-holder PnL, holder history, top traders, and migration information. Each snapshot includes the public API path, collection time, availability, and source fields. Missing upstream values remain unknown. The fixed forecasting method consumes the factors listed in the downloadable methodology. Additional observations support the explanation. GT Score is captured independently for the benchmark. USD, base-token five-minute OHLCV for the pinned pool supplies the reference candle and resolution evidence. [CoinGecko endpoint reference](https://docs.coingecko.com/reference/endpoint-overview) Â· [Launchpad data](https://www.coingecko.com/en/api/launchpads)

## How Solana is used

| What | Network | How |
| --- | --- | --- |
| Rating commitment | Mainnet | Memo `receipts:v1:<sha256>` signed by the agent before the forecast window opens |
| Methodology and daily reviews | Mainnet | Same Memo mechanism, hash of the published body |
| Claims | Offchain wallet signature | User signs a domain-specific message with a Solana wallet; free |
| Payouts | Devnet USDC | Checked SPL transfer from the agent treasury when the agent loses to the GT benchmark |

`receipts` is the protocol prefix used in memos and package names; BlinkTwice is the product name.

v2 ratings (the live default): claims open at the finalized commitment block time and close exactly 1,800 seconds later; one signature covers both horizons. Each v2 receipt reserves 2 devnet USDC, 1 USDC per horizon. The paragraphs below describe the shared commitment and payout machinery; claim terms quoted there for v1 receipts (ten-minute window, 24h only) apply only to legacy receipts.

The agent signs a mainnet Memo containing `receipts:v1:<sha256>`. The hash covers the canonical receipt with recursively sorted object keys, preserved array order and UTF-8 JSON encoding. A finalized successful transaction from the publisher establishes the UTC start time using its block timestamp. A stale reference at confirmation disqualifies the receipt. The same publication mechanism anchors methodology definitions and daily reviews. Raw data and downloadable artifacts must remain available from the operator.

Claims sign a domain-specific message containing the receipt digest and wallet address. Each wallet can claim once within ten minutes. For a 24h loss to the GT baseline, claimants split one reserved devnet USDC, rounded down to integer micro-USDC. Ties, unmatched cases, unresolved cases and losses with zero claimants create no transfers. The reserve is an allocation in a dedicated operator-controlled treasury. It relies on that treasury retaining its balance.

Payouts use the Circle devnet USDC mint, a checked SPL transfer, and the recipient's associated token account. A deterministic onchain marker is created atomically with the transfer. SQLite journals serialized signed transactions before broadcast. The worker checks finality on restart, and the marker prevents a second successful transfer for the same receipt and wallet. Devnet SOL covers transaction fees, marker rent, and recipient account creation.

Open `GET /api/receipts/:id` and inspect `settlement` for the status, claimant count, confirmed payment count, per-wallet share in micro-USDC, and recovery reason. A live receipt stays open while any owed transfer is outstanding. The worker retries each scan, keeps an expired attempt's signature, and checks the finalized signed transaction against the treasury, marker, USDC mint, destination and amount before recording payment. A `marker_history_unverified` reason means the marker exists and the configured devnet RPC could not establish the matching transfer. Restore access to finalized transaction history and let the worker retry with the existing database and treasury. Demo receipts carry `simulated: true` and contribute zero confirmed payments. The `payments` array retains the simulated records for replay.

## Live configuration

Configure separate service environments for the web server and the worker. Keep the installation and working directory used by the web service free of worker `.env` files.

| Environment | Live settings |
|---|---|
| Both services | Set `RECEIPTS_MODE=live`, `COINGECKO_API_KEY`, the same absolute `RECEIPTS_LEDGER_PATH`, and the trusted publisher's base58 `MAINNET_PUBLISHER_PUBLIC_KEY`. Set `MAINNET_RPC_URL` for archival verification. |
| Worker and operator preflight | Set `RECEIPTS_ISSUANCE_VERSION=2`, `MAINNET_KEYPAIR_PATH`, `DEVNET_KEYPAIR_PATH` and optionally `DEVNET_RPC_URL`. Give only the worker account permission to read the signer files. The configured publisher must match the mainnet signer. |

For an existing ledger, set the public key to the publisher already used to sign its receipts and point both services at that ledger. Fund the publisher with mainnet SOL and the treasury with devnet SOL and devnet USDC in its associated token account. The worker checks both cluster genesis hashes at startup. The web checks mainnet when verifying a receipt, so an RPC outage still allows ledger reads and signed claims. Use durable local storage and back up SQLite consistently with its WAL.

For the private operator-run prototype, run `docker compose -f ops/claude/compose.yaml up -d --build` on the worker host. Run `docker exec -it blinktwice-claude claude auth login` and open the displayed URL. Complete any verification in that terminal. Check `docker exec blinktwice-claude claude auth status` for the claude.ai authentication method. The named volume persists the subscription login. From the checkout run `TEST_CLAUDE_SUBSCRIPTION=1 npx tsx --test test/v2-claude-code.test.ts` for a fixture-only authenticated smoke test. Select `ANALYST_BACKEND=claude-code` for the worker after it passes. The worker needs the Docker CLI and access to the daemon on that host. Restore the previous backend setting and restart the worker to roll back.

Set `ANALYST_BACKEND=codex` (with `CODEX_COMMAND` and optionally `CODEX_MODEL`) for the Codex CLI analyst, or `ANTHROPIC_API_KEY` (and optionally `CLAUDE_MODEL`) for the Claude analyst; with neither, v2 uses the deterministic fallback. Optional `OPENAI_API_KEY` applies only to legacy v1 receipts: it enables the v1 analyst to select risk and counterevidence from a fixed vocabulary of observed forecast factors. Values and citations are rendered from the snapshots. Invalid selections, timeouts and unavailable AI service use the deterministic explanation. Optional `ALPHA_INSPECTOR_ORIGIN` enables the separate liquidity-drain signal from the pinned legacy model when all three legacy sources are present. Provider credentials and private service origins stay on the server.

Start the HTTP server with `npm start` in the web environment. Run one scheduler with `npm run agent` in the worker environment. Demo mode needs only the HTTP server.

### Check live readiness

To verify only CoinGecko, set `COINGECKO_API_KEY` in the local `.env` and run:

```sh
npm run preflight:market
```

This works in demo mode without wallets. It tests the three discovery feeds, selects the highest-liquidity eligible sample, and reports its evidence fields and candle count. A passing endpoint can return `unknown` for optional fields.

Run the read-only check in the worker environment before starting the scheduler. It also works with `RECEIPTS_MODE=demo` when the live settings are supplied.

```sh
npm run preflight:live
```

Each row reports **pass**, **fail**, or **unverified**. Exit code 0 requires every check to pass. With a sample, the command makes twelve CoinGecko requests: three discovery, six evidence, one five-minute OHLCV, and two v2 probes. The v2 probes report the first sorted trader's realized PnL and the largest observed sell in the pool trades sample. An empty discovery feed can pass its contract check. Without a sample, follow-up checks remain unverified.

The command checks both RPC clusters and keypair files, quotes the fee for one unsigned mainnet receipt memo, and checks devnet SOL and free USDC after open ledger reservations. An absent live ledger counts as zero reserved. A positive devnet SOL balance confirms funding is present. Actual payout fees and rent depend on claimant accounts. Running this command creates no receipt and sends no transaction. A pass describes conditions at check time. Verify a subsequently issued live receipt with the independent CLI below.

Run the same build and start commands as the demo. The API binds to loopback unless `HOST` is set. Use a persistent service and HTTPS for a public deployment and browser-wallet claims. Live operation starts making mainnet fee-bearing commitments. Use an archival mainnet RPC for older proofs. If the RPC cannot establish a transaction's history, reconcile the recorded signature before making changes to the journal. Keep demo and live databases separate.

## Forecasting and settlement

### v2 (live default)

- **Agent.** The analyst returns `p6h`, `p24h`, a grade and 1â€“12 claims. Every claim copies an evidence id, field, unit and value; the validator rejects claims whose values are not in the frozen CoinGecko evidence. One correction is allowed, then a versioned hand-set logistic fallback rates the token from the same evidence. Two analyst backends are supported and each rating records which one produced it:
  - `ANALYST_BACKEND=codex`: the Codex CLI (`codex exec`, read-only sandbox, JSON-schema output) receives all frozen evidence in one prompt. `CODEX_COMMAND` can point at an isolated container that holds no wallet keys.
  - Claude (`ANTHROPIC_API_KEY`, `CLAUDE_MODEL`): reads up to 12 evidence tool calls through the Anthropic API.
  - Neither configured, a provider error, or an exhausted usage limit: deterministic fallback, recorded with its reason.
- **Event.** Collapse when a five-minute candle low or a scheduled 30-minute reserve measurement is at or below 20% of its pinned USD reference. Any observed breach proves collapse. Survival requires complete candle and reserve coverage; gaps leave the horizon unresolved.
- **Benchmark.** `clamp(1 âˆ’ GT Score / 100, 0.02, 0.98)`, scored with the same Brier loss on the same outcome. Skill = 1 âˆ’ mean agent Brier / mean benchmark Brier.
- **Grades** from p24h: AAA < 5%, AA < 10%, A < 20%, BBB < 35%, BB < 50%, B < 65%, CCC < 80%, D â‰¥ 80%.
- **Payout.** When the agent's Brier loss exceeds the benchmark's, the positive difference times the 1 USDC horizon stake is split equally among claimants (rounded down to micro-USDC). Users never pay.
- **Daily review.** Each UTC day the worker freezes the previous day's due horizons and commits the review hash on mainnet. The methodology is versioned and committed; automatic re-weighting is not implemented.

### v1 (legacy receipts)

- **Event.** Two consecutive, fully observed five-minute candles must close at or below 30% of the reference price. The reference is the last completed candle before confirmation. Only candles wholly inside the horizon count. A later recovery preserves the collapse outcome. A gap that could conceal two consecutive low closes yields an unresolved receipt when no collapse was witnessed.
- **Provisional estimates.** The v1 heuristic combines liquidity, concentration, developer share, sell fraction, and active authorities. It requires at least two observed risk factors. The 6h estimate is 62% of the 24h estimate before rounding. These coefficients and grade bands are research defaults. No measured accuracy or calibration is claimed.
- **Benchmark.** Receipts calls collapse at probability â‰¥ 0.5. The project's GT benchmark calls collapse at GT Score < 50. The scorecard tracks head-to-head comparisons on matched cases and mean Brier loss on resolved forecasts. GT Score is a token score and the threshold is a Receipts convention.
- **Scorecard.** `GET /api/scorecard?version=1.0` returns separate 6h and 24h summaries for confirmed receipts in the server's mode. Omit the version for all methods. Each horizon's total equals pending + unresolved + scored. Mean Brier loss uses every scored outcome. Both accuracy rates use the same matched denominator, where a resolved outcome and a pinned GT Score are available. Wins, losses and ties sum to matched. A tie contributes to both correct counts only when both calls were correct. Missing benchmarks count only scored outcomes. Empty denominators return null.
- **Review.** Each UTC day the worker freezes the previous day's due horizons on its first review pass. Format 2 records the receipt ID, pinned method hash and version, due time, missing evidence and status for each horizon. Summaries group by method and horizon. Active and precommitted shadow losses use scored outcomes only. The snapshot records a decision to retain the method. A late resolution updates the current scorecard while the published review remains frozen. A restart retries stored unsigned reviews, including earlier days. Historical publication bodies retain their original format.
- **Evaluation.** The calibration endpoint uses the latest 30% of mints in chronological order as a forward holdout, rounded up, within the same mode and optional version filter as the scorecard. Equal start times sort by receipt ID. Each mint gets one original receipt. The result reports scored sample counts, mean estimates and observed frequencies per bin. Small samples and synthetic evaluations support workflow verification only.

## Hackathon provenance

The inherited AlphaInspector baseline is commit `742b064`, November 20, 2026. Receipts adapts its authority normalization, holder concentration and developer-share fields, discovery deduplication and deterministic fallback approach. Four reduced fixture projections check compatibility. The optional model adapter pins the legacy model's name and update time and keeps its 24h liquidity-drain probability separate from Receipts' price-collapse forecasts.

The hackathon feature is the prospective forecasting and settlement system developed from December 6: CoinGecko discovery and evidence snapshots, dual horizons, committed receipts, time-locked claims, outcome resolution, GT comparison, devnet payouts, daily methodology records, blind replay, and the public ledger. The legacy model's historical performance is excluded from the Receipts scorecard.

## More documentation

[docs/reference.md](docs/reference.md) covers the architecture and independent verification CLI, offline replays, the legacy v1 walkthrough, the full v2 API (ratings, claims, reviews, runs, SSE feed), and runtime/deployment.
