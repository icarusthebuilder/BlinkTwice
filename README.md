# Receipts

Receipts records forecasts about new Solana token pools before the forecast window opens. A downloadable receipt binds the evidence, provisional 6h and 24h price-collapse estimates, benchmark, grade, and settlement terms to one SHA-256 digest.

## Run the local replay

Use Node.js 22.22 or later with built-in SQLite support.

```sh
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:4310**. The default demo seeds two v2 ratings and three legacy receipts in memory on each startup. It runs without API keys, a wallet, or RPC access.

### Three-minute judge walkthrough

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

`GET /api/ratings/track-record?horizon=24h` summarizes finalized v2 ratings in the current ledger. Choose `6h` or `24h` (default). Both mean Brier losses use the same scored outcomes. Skill equals one minus the agent mean divided by the GT-derived mean. Undefined statistics return null. Calibration groups forecasts by the selected horizon’s probability, while risk grades always describe 24h risk. Daily means use the UTC commitment date. Paid totals sum signed transfers in integer micro-USDC.

For frontend integration, follow the [v2 API guide](docs/frontend-api.md) to trace a rating, interpret settlement states and resume the activity feed.

### Sprint 10 tracking replay

Run `npm run replay:tracking`. The synthetic day qualifies at the hourly volume threshold, survives 6h, and breaches the candle-low threshold after hour six. The command prints the discovery inputs, decision, pinned pool, and coverage for both horizons. To inspect a persisted tracking window offline, use `npm run replay:tracking -- path/to/ledger.sqlite TRACKING_ID`.

Live issuance defaults to v1.1. See the Sprint 12 backend walkthrough for v2. Its v2 collector processes finalized tracking windows when present. Reserve slots use UTC seconds from commitment. A request must begin in the due second and return within the evaluated horizon. Missed reads remain gaps after restart. Closed candles can be recovered from historical OHLCV.

### Legacy walkthrough

Open **Ledger** to follow the v1 examples.

| Time | Action | What to check |
| --- | --- | --- |
| 0:00–0:45 | Open **Orchid / SOL**. Expand **holder concentration** under **Selected forecast observations**. | The saved top-ten holder share is 22%. Its source field is `holders.distribution_percentage.top_10`. The factor is 0.22. |
| 0:45–1:20 | Click **Verify digest**, then **Download receipt**. | The digest matches the fixture. Replay the downloaded file with the commands below to check its forecast and supplied candles independently of the running dashboard. |
| 1:20–2:10 | Click **Reveal outcomes**. Inspect the two decisive closes in the 24h result and the settlement below it. | Orchid survives 6h and collapses within 24h. The agent called survival for both horizons. The GT benchmark wins at 24h. The single claimant's simulated share is 1 devnet USDC. |
| 2:10–3:00 | Open **Scorecard** and expand **review/2026-12-04**. Follow **Copper / SOL**, reveal its outcomes, and expand **Missing candle intervals**. | At 24h, Receipts gets 1 of 2 matched calls correct and GT gets 2 of 2. Copper has a gap that could conceal a collapse and is excluded from both accuracy denominators. |

From the project directory, substitute the path to the downloaded file in both commands.

```sh
npm run verify -- receipt.json --forecast-only
npm run verify -- receipt.json --outcomes-only
```

The three fixtures demonstrate the audit workflow. Measuring predictive accuracy requires prospective live outcomes. For a real transaction, use the read-only mainnet verification instructions under **Architecture and verification**.

![Synthetic forecast ledger](docs/images/ledger.png)

![Synthetic forecast and resolution](docs/images/receipt.png)

## How CoinGecko API is used

See the [CoinGecko input contracts and verification record](docs/coingecko-contracts.md) for request paths, consumed fields, access requirements, and live versus fixture coverage.

Every ten minutes the worker discovers Solana base tokens through new pools, onchain megafilter, and PumpSwap pools. It considers pools created in the last 24 hours with positive reported liquidity and excludes tokens with an existing CoinGecko listing ID. A fresh pool is a proxy for an early launch. It does not establish the mint's creation time. For each mint, the highest-liquidity eligible pool seen in this scan is pinned. Launchpad metadata identifies completed graduations. The initial budget is three original receipts per scan, prioritized by discovered liquidity. Skips are visible in the ledger.

The worker gathers pool liquidity and trade counts, token metadata and authorities, top-holder PnL, holder history, top traders, and migration information. Each snapshot includes the public API path, collection time, availability, and source fields. Missing upstream values remain unknown. The fixed forecasting method consumes the factors listed in the downloadable methodology. Additional observations support the explanation. GT Score is captured independently for the benchmark. USD, base-token five-minute OHLCV for the pinned pool supplies the reference candle and resolution evidence. [CoinGecko endpoint reference](https://docs.coingecko.com/reference/endpoint-overview) · [Launchpad data](https://www.coingecko.com/en/api/launchpads)

## How Solana is used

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

Optional `OPENAI_API_KEY` enables the analyst to select risk and counterevidence from a fixed vocabulary of observed forecast factors. Values and citations are rendered from the snapshots. Invalid selections, timeouts and unavailable AI service use the deterministic explanation. Optional `ALPHA_INSPECTOR_ORIGIN` enables the separate liquidity-drain signal from the pinned legacy model when all three legacy sources are present. Provider credentials and private service origins stay on the server.

Start the HTTP server with `npm start` in the web environment. Run one scheduler with `npm run agent` in the worker environment. Demo mode needs only the HTTP server.

### Check live readiness

To verify only CoinGecko, set `COINGECKO_API_KEY` in the local `.env` and run:

```sh
npm run preflight:market
```

This works in demo mode without wallets. It tests the three discovery feeds, selects the highest-liquidity eligible sample, and reports its evidence fields and candle count. A passing endpoint can return `unknown` for optional fields. See the [authenticated sample results](docs/coingecko-contracts.md#authenticated-pro-sample).

Run the read-only check in the worker environment before starting the scheduler. It also works with `RECEIPTS_MODE=demo` when the live settings are supplied.

```sh
npm run preflight:live
```

Each row reports **pass**, **fail**, or **unverified**. Exit code 0 requires every check to pass. With a sample, the command makes twelve CoinGecko requests: three discovery, six evidence, one five-minute OHLCV, and two v2 probes. The v2 probes report the first sorted trader's realized PnL and the largest observed sell in the pool trades sample. An empty discovery feed can pass its contract check. Without a sample, follow-up checks remain unverified.

The command checks both RPC clusters and keypair files, quotes the fee for one unsigned mainnet receipt memo, and checks devnet SOL and free USDC after open ledger reservations. An absent live ledger counts as zero reserved. A positive devnet SOL balance confirms funding is present. Actual payout fees and rent depend on claimant accounts. Running this command creates no receipt and sends no transaction. A pass describes conditions at check time. Verify a subsequently issued live receipt with the independent CLI below.

Run the same build and start commands as the demo. The API binds to loopback unless `HOST` is set. Use a persistent service and HTTPS for a public deployment and browser-wallet claims. Live operation starts making mainnet fee-bearing commitments. Use an archival mainnet RPC for older proofs. If the RPC cannot establish a transaction's history, reconcile the recorded signature before making changes to the journal. Keep demo and live databases separate.

## Forecasting and settlement

- **Event.** Two consecutive, fully observed five-minute candles must close at or below 30% of the reference price. The reference is the last completed candle before confirmation. Only candles wholly inside the horizon count. A later recovery preserves the collapse outcome. A gap that could conceal two consecutive low closes yields an unresolved receipt when no collapse was witnessed.
- **Provisional estimates.** The v1 heuristic combines liquidity, concentration, developer share, sell fraction, and active authorities. It requires at least two observed risk factors. The 6h estimate is 62% of the 24h estimate before rounding. These coefficients and grade bands are research defaults. No measured accuracy or calibration is claimed.
- **Benchmark.** Receipts calls collapse at probability ≥ 0.5. The project's GT benchmark calls collapse at GT Score < 50. The scorecard tracks head-to-head comparisons on matched cases and mean Brier loss on resolved forecasts. GT Score is a token score and the threshold is a Receipts convention.
- **Scorecard.** `GET /api/scorecard?version=1.0` returns separate 6h and 24h summaries for confirmed receipts in the server's mode. Omit the version for all methods. Each horizon's total equals pending + unresolved + scored. Mean Brier loss uses every scored outcome. Both accuracy rates use the same matched denominator, where a resolved outcome and a pinned GT Score are available. Wins, losses and ties sum to matched. A tie contributes to both correct counts only when both calls were correct. Missing benchmarks count only scored outcomes. Empty denominators return null.
- **Review.** Each UTC day the worker freezes the previous day's due horizons on its first review pass. Format 2 records the receipt ID, pinned method hash and version, due time, missing evidence and status for each horizon. Summaries group by method and horizon. Active and precommitted shadow losses use scored outcomes only. The snapshot records a decision to retain the method. A late resolution updates the current scorecard while the published review remains frozen. A restart retries stored unsigned reviews, including earlier days. Historical publication bodies retain their original format.
- **Evaluation.** The calibration endpoint uses the latest 30% of mints in chronological order as a forward holdout, rounded up, within the same mode and optional version filter as the scorecard. Equal start times sort by receipt ID. Each mint gets one original receipt. The result reports scored sample counts, mean estimates and observed frequencies per bin. Small samples and synthetic evaluations support workflow verification only.

## Architecture and verification

| Module                                  | Responsibility                                                                |
| --------------------------------------- | ----------------------------------------------------------------------------- |
| `packages/engine/market.ts`, `packages/engine/analyst.ts` | CoinGecko acquisition and constrained evidence selection                      |
| `packages/engine/domain.ts`                      | Receipt assembly and horizon resolution                                       |
| `packages/engine/ledger.ts`, `packages/engine/worker.ts`  | Durable issuance, claim reservations, outcomes, settlement and daily review   |
| `packages/engine/chain.ts`                       | Mainnet commitments and devnet settlement                                     |
| `apps/web/server/api/`, `apps/web/app/`                 | Public ledger, individual receipts, signed claims, blind replay and scorecard |

`GET /api/ledger` lists confirmed receipts, pending drafts, skipped candidates, publications and the publisher. `GET /api/receipts/:id` downloads a receipt. `GET /api/receipts/:id/verify` checks its commitment. `POST /api/receipts/:id/claim` accepts a wallet and base58 message signature. `GET /api/calibration?version=1.0` returns chronological evaluation bins.

Download a receipt and verify it independently from the web server. For live verification, obtain the trusted publisher's public key separately. The CLI checks content, mainnet signer, memo, block time and the consistency of outcomes with the supplied candles. To independently audit the market data, fetch the public source paths recorded in the receipt using your own CoinGecko key.

```sh
npm run verify -- receipt.json --forecast-only
npm run verify -- receipt.json --outcomes-only
npm run verify -- receipt.json
npm run verify -- live-receipt.json TRUSTED_PUBLISHER_PUBLIC_KEY
npm test
npm run build
```

Use `--outcomes-only` to replay the forecast and each saved horizon offline. New outcome exports include a versioned `resolutionTrace` with expected and observed candle counts, missing ranges, the decisive pair of opening timestamps, the price threshold and both benchmark inputs and calls. Range endpoints are inclusive UTC opening seconds. Older exports replay with a ?legacy fields only? label. An export can contain just one horizon while the other is pending.

For live receipts the CLI reconstructs the CoinGecko pool, USD base-token query and cutoff. The candle digest detects changes relative to the supplied trace. Independent confirmation of the observations requires fetching that query from CoinGecko. Authenticating the issuance time requires the full mainnet check below.

For a read-only mainnet check in PowerShell, export the receipt with the command below, replacing the two placeholders. Use a publisher key obtained independently of the receipt server. The CLI uses the public mainnet RPC by default. Set `MAINNET_RPC_URL` to a mainnet RPC with archival history if it cannot retrieve the finalized transaction. Verification requires only the public key of the publisher and spends no SOL.

```powershell
Invoke-WebRequest "http://127.0.0.1:4310/api/receipts/RECEIPT_ID" -OutFile live-receipt.json
npm run verify -- live-receipt.json TRUSTED_PUBLISHER_PUBLIC_KEY
```

Issuance starts at the finalized block time. It must fall within the five minutes immediately after the pinned reference candle closes. The API returns `onchain: true` for verified live proof, `false` for a definitive mismatch, and `null` when proof is unavailable. Inspect `pending` and `rejected` in `GET /api/ledger` for issuance diagnostics. A signed attempt awaiting archival proof keeps its reserve. A rejected attempt releases its reserve and retains any known signature and block time. Older closed drafts with incomplete records are labeled `legacy_closed`.

The offline `--forecast-only` command accepts a downloaded entry in either mode. It checks the receipt, evidence and methodology hashes, reconstructs forecasts from the saved snapshots, and checks the explanation. A v1.0 receipt replays under its original rules with legacy labels. New v1.1 receipts include a `forecastTrace` and `explanationCitations`. Each citation identifies the factor and its exact snapshot path and field. The model's committed selection can be checked without calling the model again. Offline replay establishes internal consistency. The full live command additionally authenticates the publisher and commitment on Solana.

For example, a pinned pool with $50,000 liquidity, three hourly buys, one hourly sell, and inactive mint authority supplies three observed factors. Liquidity contributes 0.50, sell fraction contributes 1 / (3 + 1) = 0.25, and mint authority contributes 0. Their mean is 0.25. The heuristic yields 0.290 at 24h and 0.180 at 6h, for grade A. A sell-fraction explanation cites both `transactions.h1.buys` and `transactions.h1.sells` on that pool snapshot. Missing holder, developer and freeze-authority inputs are excluded from the denominator.

With the demo server running, `npm run test:browser` checks the ledger, verification, blind replay, simulated settlement, scorecard and mobile layout. Set `CHROME_PATH` if Chrome is outside the detected locations. The check regenerates the two demo screenshots.

## Offline v2 analyst replay

Run `npm run replay:rating` to inspect a saved synthetic fallback decision. The output includes both probabilities, the grade, cited fields and units, missing observations, and the contributions of the hand-set logistic model. To verify an existing decision, run `npm.cmd run replay:rating -- path/to/ledger.sqlite RATING_ID`. Both commands work offline.

The backend entry point `rateSelectedPool` takes a saved eligibility scan and its winning pool. It reads seven CoinGecko sources once per run, freezes the results before inference, and gives Claude up to twelve reads of that evidence. The pool tool reads the selected pool. Candle and trade measurements cover the returned sample. The summary renders validated claim fields in their submitted order. Missing fallback inputs contribute no log odds. The saved contributions contain the observed inputs used for each term.

Set `ANTHROPIC_API_KEY` and `CLAUDE_MODEL` to use the Claude adapter with a model supporting adaptive thinking, strict tools and structured output. Without a key the analyst uses the versioned fallback. Replay checks a Claude decision against the observations it accessed and recomputes a fallback decision from its inputs. Sprint 11 exposes the backend entry point independently of the live issuance worker.

## Hackathon provenance

The inherited AlphaInspector baseline is commit `742b064`, November 20, 2026. Receipts adapts its authority normalization, holder concentration and developer-share fields, discovery deduplication and deterministic fallback approach. Four reduced fixture projections check compatibility. The optional model adapter pins the legacy model's name and update time and keeps its 24h liquidity-drain probability separate from Receipts' price-collapse forecasts.

The hackathon feature is the prospective forecasting and settlement system developed from December 6: CoinGecko discovery and evidence snapshots, dual horizons, committed receipts, time-locked claims, outcome resolution, GT comparison, devnet payouts, daily methodology records, blind replay, and the public ledger. The legacy model's historical performance is excluded from the Receipts scorecard.

## Sprint 12 backend walkthrough

Run the v2 lifecycle locally on Node 22 with the dependencies installed.

```sh
npm run walkthrough:v2
```

The walkthrough uses a temporary SQLite ledger, synthetic CoinGecko observations, a real Ed25519 wallet signature, and simulated Solana RPCs. It issues through the v2 scan worker, calls the Nitro handlers over HTTP, verifies the signed memo, and advances the clock through both horizons. It reopens SQLite after each simulated transfer finalizes and checks that the worker records the existing signature. The output reports each payout in micro-USDC. No credentials or funds are needed.

For new live v2 receipts, use the existing live configuration and set `RECEIPTS_ISSUANCE_VERSION=2`. The default is `1`. Both versions reconcile existing obligations. Each v2 receipt reserves 2 devnet USDC and commits its rating, scan, methodology hash, claim terms, and pinned price and reserve references. Each horizon has a 1 USDC maximum stake. A breach establishes collapse. Survival requires complete candle and reserve coverage. A provider error or missing pool leaves a gap. Unresolved horizons retain their stake.

| Endpoint | Response or action |
| --- | --- |
| `GET /api/ratings` | Latest 100 v2 receipts, including pending and rejected commitments |
| `GET /api/ratings/:id` | Committed terms, cited analyst rating, commitment state, claim deadline, outcome coverage, scores, entitlements and devnet payment signatures |
| `GET /api/ratings/:id/verify` | Local content verification and finalized mainnet proof when available |
| `POST /api/ratings/:id/claims` | Submit `{wallet, signature}` using the existing shared claim-message bytes. One signature covers both horizons. |

Claims open at the finalized block time and close exactly 1,800 seconds later. A wallet can claim once per receipt and up to 20 v2 receipts per UTC day. The API returns 400 for a bad signature, 409 for a duplicate, 410 for a closed window, and 429 for the daily limit. A positive Brier loss difference creates a payout pool split equally among claimants, rounded down to micro-USDC. The response records rounding dust and unclaimed pools. The Scorecard page covers legacy receipts. Track record covers v2 ratings.

### Claim a v2 rating

See **Audit a prospective v2 rating** below to revisit the receipt after either horizon.

Open a live rating before its UTC claim deadline and select **Sign claim**. Connect a Solana browser wallet with message signing enabled and review the receipt hash and wallet address in its prompt. One free signature registers the wallet for both horizons. The page confirms the registered address. If the response is interrupted, retry with the same wallet while the window is open.

After settlement, find the wallet under **Outcomes and payouts**. Each confirmed live payment has a **View devnet transfer** link. For the offline walkthrough, open the settled rating in the demo to inspect simulated recipients and amounts. The demo keeps claims read-only. The browser test exercises the interactive flow with a temporary ledger and test wallet.

### Audit a prospective v2 rating

To find a receipt where the agent lost to the GT benchmark, start with the daily review below.

With the demo running, print a JSON report using the read-only command below. For a live report, substitute the origin of a running live Receipts API. The command needs no wallet or CoinGecko key.

```sh
npm run --silent audit:rating -- --base-url http://127.0.0.1:4310
npm run --silent audit:rating -- --base-url http://127.0.0.1:4310 --id RECEIPT_HASH
```

The first command picks the latest commitment among the 100 listed ratings, breaking ties by ascending receipt ID. Copy the returned `id` into the second command and rerun it at the 6h and 24h UTC due times. The forecast includes its original citations. Each horizon shows either its stored settlement and Brier losses, or a status determined from its due time and the audit machine’s clock. An unresolved settlement records coverage gaps. Demo timestamps use a synthetic clock.

`verifier` identifies the API that checked the receipt content and Solana commitment. A live `verified` verdict means that API confirmed both. The demo returns `simulated`. Both exit with code 0. An inconclusive proof or an empty committed cohort exits with code 2. A mismatch or request error exits with code 1. Use `--silent` for clean JSON on stdout. Diagnostics go to stderr. Use the track record to assess performance across scored receipts.

### Inspect a frozen daily v2 review

With the demo running, open the date index and then its seeded review.

```sh
curl http://127.0.0.1:4310/api/ratings/reviews
curl http://127.0.0.1:4310/api/ratings/reviews/2027-01-16
```

Read `body.summaries` for the 6h and 24h counts. In `body.results`, find the scored 24h row where `agentBrier` exceeds `benchmarkBrier`. Copy its `receipt` into the pinned audit command above or open `/api/ratings/<receipt>` to inspect the original forecast and settlement. Pending and unresolved horizons appear in the counts and contribute nothing to the mean losses.

The date refers to when the horizon fell due in UTC. On the first reconciliation pass at or after 00:15 UTC, the live worker freezes the preceding day's results. `snapshotAt` records that pass in Unix seconds. Later settlements can change the track record. The stored review keeps its original body and canonical SHA-256 hash across publication retries. A null signature means publication is pending. The demo uses a synthetic date and a `simulated-review/` signature. In live mode the signature identifies the Solana mainnet memo transaction for the hash.

### Inspect a v2 scan run

With the demo running, request the latest run and use its numeric ID to inspect the decisions.

```sh
curl "http://127.0.0.1:4310/api/agent/runs?limit=1"
curl http://127.0.0.1:4310/api/agent/runs/1
```

The list defaults to 20 runs and accepts limits from 1 to 100. Responses include the server mode. Demo runs use the synthetic market and clock. Run history starts with the first instrumented v2 scan. Times are Unix seconds. On live worker restart, an unfinished run becomes `interrupted` with an unknown finish time.

`candidates` counts valid discovery rows across feeds, including repeated pools. `eligible` counts rows that passed ranking and deduplication. Both are null until discovery decisions are saved. `rated` counts attempts linked to an analyst rating. `confirmed` counts receipts confirmed during the scan. Each eligible pool beyond the three-attempt limit appears as `deferred` with reason `scan_limit`. Run details preserve the issuance outcome observed during the scan. Follow its receipt ID through `GET /api/ratings/:id` for subsequent reconciliation.

`marketCalls` counts CoinGecko reads attempted by this scan, including failed reads. Token totals sum provider-reported turns, including cached input. Totals are null when no usage was reported or a turn lacks usage. Each linked rating records its analyst mode and fallback reason. Discovery feed issues and issuance failures use public reason codes.

### Follow the v2 live feed

Start the app in demo mode and open a second terminal. The stream replays up to 50 recent events oldest first, then follows new events. An idle connection receives a heartbeat every 15 seconds.

```sh
curl -N http://127.0.0.1:4310/api/feed
curl -N -H "Last-Event-ID: 3" http://127.0.0.1:4310/api/feed
```

Replace 3 with the last processed SSE event ID to replay every subsequent event. Invalid cursors return HTTP 400. Event IDs are scoped to one ledger. Every payload includes the server mode. Demo signatures refer to simulated transactions.

| SSE event | Where to follow the evidence |
| --- | --- |
| `rating.created` | The rating list item at confirmation, including up to three cited claims in `reasons`. Match each `evidenceId` against `analyst.evidence` at `GET /api/ratings/:id`. |
| `rating.resolved` | Compare `horizon` (6 or 24 hours), `y` (1 for collapse), `brierAgent`, and `brierBaseline` with the rating detail's horizon settlement. |
| `payout.sent` | Match `id`, `horizon`, `wallet`, `amountMicros`, and `signature` against the receipt's payments. |
| `run.finished` | Look up `id` at `GET /api/agent/runs/:id` for the final status and confirmed count. |

The journal records transitions from the time the feed migration is installed. Older receipts remain available through the ratings API. On a fresh demo ledger the normal demo lifecycle populates all four event types.

## Runtime and deployment

`npm run dev` starts the Nuxt dashboard and Nitro API together. For production,
`npm run build` type-checks the workspaces and builds the Node server. `npm start`
reads the root `.env` and serves HTTP on 127.0.0.1:4310. Set `HOST` and `PORT` to
override the listener. The existing `dev:nitro` and `build:nitro` commands target
the web workspace directly. `npm run start:nitro` defaults to port 4311.

The web and agent workspaces share forecast, settlement and persistence code through
`@receipts/engine`. HTTP types and wallet claim messages live in
`@receipts/contracts`. For live development, set the same absolute
`RECEIPTS_LEDGER_PATH` in the web and worker environments.

To validate a standalone build, copy the entire `apps/web/.output` directory to
an empty location outside the workspace. From the copied directory, set
`RECEIPTS_MODE=demo`, `HOST=127.0.0.1` and `PORT=4310` in the environment and run
`node server/index.mjs`. Open the dashboard and visit `/api/ratings`.

For live operation, give the standalone server and the separately launched
`npm run agent` process the same absolute `RECEIPTS_LEDGER_PATH` on the same
host and supply the role-specific settings in [Live configuration](#live-configuration). Only the agent schedules
work. Demo mode seeds the HTTP server's in-memory ledger at startup.

Run `npm run test:browser` against the production Nuxt server in demo mode.
Override `RECEIPTS_TEST_URL` when testing a port other than 4310.

### Verify the web and agent distributions

With Node.js 22.22 or later, run the following from the repository root in PowerShell or a POSIX shell.

```sh
npm ci
npm run test:standalone
```

The check builds both releases, copies them to separate temporary directories outside the
repository, and installs the agent's production dependencies. Installation needs access to the npm
registry or a populated npm cache. The runtime checks use local demo data and need no API keys or
wallet. They load the dashboard, download the Orchid receipt, verify both horizons, reject a
modified probability, and replay the packaged v2 fixtures. Success prints
`Standalone verification passed.` The runner removes its temporary installations after the check.

### Standalone agent

Run `npm run package:agent` and copy the entire `dist/agent` directory to the worker host. From its root, run `npm ci --omit=dev` followed by `npm run replay:rating` or `npm run replay:tracking`. The packaged README covers live startup and sharing the dashboard ledger. When changing agent dependencies, refresh the distribution lockfile from the staged workspace using `npm install --package-lock-only` and copy it back to `distribution/agent/package-lock.json`.
