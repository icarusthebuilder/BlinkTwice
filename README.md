# BlinkTwice

> **A token risk rating you can check afterwards.**

BlinkTwice is an autonomous AI analyst for new Solana tokens. It rates each token's risk of collapse, commits the rating
on Solana before the outcome is known, scores itself against CoinGecko's GT Score, and pays out when it does worse.

1. **Scan.** Every 10 minutes it discovers young Solana pools with CoinGecko on-chain data and records why each
   candidate was rated or skipped.
2. **Rate.** It freezes seven CoinGecko evidence sources per token, then the analyst outputs the probability of collapse
   within **6h** and **24h** and a grade from **AAA to D**. Every number it cites must match the frozen evidence.
3. **Commit.** The rating hash is written to **Solana mainnet** with the Memo program before the forecast window opens.
4. **Score and pay.** After each horizon it resolves the outcome from CoinGecko candles and reserves, compares its Brier
   loss with the GT Score benchmark, and pays **devnet USDC** to claimants when it loses.

Built for the **Long Tail** hackathon (CoinGecko × Superteam Earn), **AI Agents** track.

- **Live app:** https://blinktwice.up.railway.app
- **Built during the hackathon:** first commit on 9 December 2026. A small baseline is reused from the author's earlier
  project AlphaInspector (commit `742b064`, 20 November 2026): authority normalization, holder concentration and
  developer-share fields, discovery deduplication, and the idea of a deterministic fallback. Everything else is new, and
  AlphaInspector's past performance is not part of any BlinkTwice score.

**Try it in a minute:** open the live app and pick a rating under *Latest ratings*. Read **Forecast evidence** (each
card names the CoinGecko endpoint it came from), then press **Verify commitment** and open the mainnet transaction.
**Live pools** shows the pools CoinGecko is reporting now and which ones already have a committed rating. **Agent
activity** lists every scan and every skipped candidate.

![Ratings: live forecasts with grade, 6h and 24h collapse risk and mainnet commitment](docs/images/ratings.png)

![Rating: forecast, cited CoinGecko evidence, outcomes, commitment and claim](docs/images/rating.png)

![Live pools: CoinGecko discovery with the committed rating for each pool](docs/images/live-pools.png)

## Does it act on its own, and are its answers grounded in data?

This is the track's question. BlinkTwice answers it in the product.

**It runs unattended:**

- **One scheduler, no human in the loop.** The worker scans, rates, commits, tracks, resolves, pays and reviews on a
  timer. The live deployment started on 15 December 2026 at 17:40 UTC. By 18:45 UTC it had completed 7 scans of 60
  candidates each and issued 8 ratings, 6 of them already committed on mainnet.
- **Every decision is logged.** `GET /api/agent/runs` and the **Agent activity** page list each scan with its candidates
  and the reason each one was skipped.
- **Failures degrade, they do not stop the run.** An unavailable analyst, an invalid answer after one correction, or an
  exhausted usage limit falls back to a versioned deterministic model, and the rating records which path produced it and
  why.

**Its answers are tied to evidence:**

- **Claims are validated, not trusted.** The analyst returns 1 to 12 claims. Each claim copies an evidence id, field,
  unit and value, and the validator rejects any value that is not in the frozen CoinGecko evidence.
- **The commitment comes first.** Example: rating
  [`3e66401b…`](https://blinktwice.up.railway.app/#/ratings/3e66401bbd1edc096a7ee6cd20a9e73ddb1602e5787b65d5f1c0a390dfbbaac0)
  was committed in mainnet transaction
  [`CM8afKyU…`](https://explorer.solana.com/tx/CM8afKyUsmSgaTvjXBmQsZ55NqvRLMuzP65PQcRsmyRkH5cLGV4vsJGhLGDAicYcHknUtBJJUWNvVdsRABXq2qX),
  signed by the publisher `Hwyrdc8y6o4wptohTYu4qqBgNGWqKisiguZRWtQnSfmc` with the memo `receipts:v1:<rating hash>`.
- **It is scored against an outside benchmark.** The same outcome scores the agent and CoinGecko's GT Score with the
  same Brier loss. The **Track record** page shows both, with calibration and the largest losses.
- **Being wrong costs something.** When the agent loses to the benchmark, the difference is paid from its treasury to
  the wallets that claimed the rating.

The live track record is young. On 15 December 2026 no horizon had resolved yet, so the page showed 0 scored forecasts.
The first 6h results are due on 16 December 2026. No accuracy is claimed until outcomes exist.

## How CoinGecko API is used

CoinGecko on-chain data (GeckoTerminal data) drives every step: discovery, evidence, the GT Score benchmark, and the
outcome that scores each forecast. All requests go to `https://pro-api.coingecko.com/api/v3` with the `x-cg-pro-api-key`
header and network id `solana`. The page footer carries the attribution "Data provided by CoinGecko · On-chain data
provided by GeckoTerminal", and each evidence card shows the endpoint and collection time.

| Step | Endpoint | Used for |
| --- | --- | --- |
| Discover | `GET /onchain/networks/solana/new_pools` | Fresh pools every 10 minutes |
| Discover | `GET /onchain/pools/megafilter?networks=solana&pool_created_hour_max=72&sort=pool_created_at_desc` | Young pools with reserve and h1 volume |
| Discover | `GET /onchain/networks/solana/dexes/pumpswap/pools` | Pump.fun graduations |
| Evidence + benchmark | `GET /onchain/networks/solana/tokens/{mint}/info` | GT Score (benchmark), mint and freeze authority, developer holding, top-10 share, holder count |
| Evidence | `GET /onchain/networks/solana/tokens/{mint}/top_holders?include_pnl_details=true` | Holder concentration and unrealized PnL |
| Evidence | `GET /onchain/networks/solana/tokens/{mint}/holders_chart?days=7` | Holder trend |
| Evidence | `GET /onchain/networks/solana/tokens/{mint}/top_traders?sort=realized_pnl_usd_desc` | Profit already taken |
| Evidence + tracking | `GET /onchain/networks/solana/pools/{pool}` | Reserve, h1 buys and sells, 30-minute reserve measurements after commitment |
| Evidence + resolution | `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute?aggregate=5&currency=usd&token=base` | Reference price and collapse detection |
| Evidence | `GET /onchain/networks/solana/pools/{pool}/trades` | Recent sell pressure |

A pool is eligible for a rating when it is 1 to 72 hours old, has `reserve_in_usd` ≥ $10,000 and h1 volume ≥ $5,000,
returns token info (so a GT Score benchmark exists), and its mint was not rated in the previous 24 hours. Endpoints that
answer 401, 402 or 403 are recorded as unavailable evidence, and the run continues.

## How Solana is used

| What | Network | How |
| --- | --- | --- |
| Rating commitment | Mainnet | Memo `receipts:v1:<sha256>` signed by the agent before the forecast window opens |
| Methodology and daily reviews | Mainnet | Same Memo mechanism, hash of the published body |
| Claims | Off-chain wallet signature | The user signs a domain-specific message with a Solana wallet. It is free. |
| Payouts | Devnet USDC | Checked SPL transfer from the agent treasury when the agent loses to the benchmark |

- **The block time is the clock.** The finalized block time of the memo transaction opens the forecast window and the
  30-minute claim window. A commitment that lands after its reference candle went stale is rejected.
- **Anyone can verify.** **Verify commitment** on a rating page checks the content hash and the mainnet transaction.
  `npm run --silent audit:rating -- --base-url https://blinktwice.up.railway.app` prints the same check as JSON for the
  latest rating, with its forecast, citations and outcomes. It needs no key or wallet and spends no SOL.
- **Payouts cannot double pay.** Each transfer creates an on-chain marker in the same transaction, and signed
  transactions are journaled before broadcast, so a restart never pays a wallet twice.
- **Users never pay.** One wallet signature covers both horizons. Each rating reserves 2 devnet USDC, 1 per horizon.

`receipts` is the protocol prefix in memos and package names. BlinkTwice is the product name.

## Run it

Requires Node.js ≥ 22.22 (it uses the built-in `node:sqlite`).

```sh
git clone https://github.com/riadinadiroh8585y-alt/BlinkTwice.git && cd BlinkTwice
npm ci
npm run build
npm start                   # http://127.0.0.1:4310
```

This starts the **demo**: two seeded ratings and three legacy receipts, with no API key, wallet or RPC access. Demo data
is synthetic and labeled `simulated`. It shows the mechanics and is not a track record.

To see real CoinGecko pools locally, copy the environment file and add a key:

```sh
cp .env.example .env        # then set COINGECKO_API_KEY
npm run preflight:market    # checks every CoinGecko endpoint used, sends no transaction
npm start                   # Live pools now shows current CoinGecko discovery data
```

Other commands:

```sh
npm test                    # unit and API tests on synthetic fixtures, no key needed
npm run replay:rating       # replay one analyst decision offline from a fixture
npm run audit:rating -- --base-url http://127.0.0.1:4310   # read-only audit of a running server
npm run test:browser        # with the server running: end-to-end browser check of the demo
npm run screenshots         # with the server running: regenerate docs/images
```

**Live mode** runs two processes that share one SQLite ledger: the web server (`npm start`) and one worker (`npm run
agent`).

| Environment | Live settings |
| --- | --- |
| Both | `RECEIPTS_MODE=live`, `COINGECKO_API_KEY`, the same absolute `RECEIPTS_LEDGER_PATH`, and the publisher's `MAINNET_PUBLISHER_PUBLIC_KEY` |
| Worker only | `RECEIPTS_ISSUANCE_VERSION=2`, `MAINNET_KEYPAIR_PATH`, `DEVNET_KEYPAIR_PATH`, and one analyst setting from [The method in brief](#the-method-in-brief) |

Fund the publisher with mainnet SOL (about 5,000 lamports per commitment) and the treasury with devnet SOL and devnet
USDC. Then run `npm run preflight:live`: it checks every endpoint, both keypairs, both clusters and the balances, and
sends no transaction. Each row reports pass, fail or unverified, and the exit code is 0 only when every row passes.
Start the worker only then.

The live app serves the dashboard from [Railway](https://railway.com) (`ops/railway`) and forwards `/api` to the web
server and worker on a VPS (`ops/blinktwice-agent.service`).

## Architecture

One **Nuxt** app serves a Vue SPA and Nitro API routes. The forecasting, tracking and settlement code is a
framework-free TypeScript package shared with the worker.

```
packages/engine      CoinGecko client, eligibility, evidence, rating rules and validation,
                     analyst backends, tracking and resolution, Brier scoring, SQLite ledger,
                     Solana commitments and payouts
packages/contracts   API types and wallet claim messages shared by the server and the browser
apps/agent           The worker (scheduler), preflight, offline replays, independent verify CLI
apps/web             Nuxt app: Ratings, Rating, Live pools, Agent activity, Track record,
                     Daily reviews, Ledger and Scorecard pages, plus the Nitro API and SSE feed
ops                  Railway front end, worker service unit, analyst container
test                 Unit, API and browser tests on synthetic fixtures
```

### The method in brief

- **Event.** A collapse is a five-minute candle low, or a scheduled 30-minute reserve measurement, at or below 20% of
  its pinned USD reference. Any observed breach proves collapse. Survival requires complete candle and reserve coverage.
  Gaps leave the horizon unresolved.
- **Analyst.** The analyst returns `p6h`, `p24h`, a grade and its claims. One correction is allowed. After that a
  versioned logistic fallback rates the token from the same evidence. The backend is a worker setting, and every rating
  records the provider and model that produced it:
  - `ANTHROPIC_API_KEY` (optional `CLAUDE_MODEL`): Claude reads the evidence through up to 12 tool calls.
  - `ANALYST_BACKEND=codex` (`CODEX_COMMAND`, optional `CODEX_MODEL`): the Codex CLI receives all frozen evidence in one
    prompt and answers under a JSON schema in a read-only sandbox.
  - `ANALYST_BACKEND=claude-code` (optional `CLAUDE_CODE_MODEL`): Claude Code runs without tools in a locked-down
    container (`ops/claude`) and answers under the same schema.
  - None of these: the deterministic fallback, recorded with its reason.
- **Benchmark.** `clamp(1 − GT Score / 100, 0.02, 0.98)`, scored with the same Brier loss on the same outcome.
  Skill = 1 − mean agent Brier / mean benchmark Brier.
- **Grades** from `p24h`: AAA < 5%, AA < 10%, A < 20%, BBB < 35%, BB < 50%, B < 65%, CCC < 80%, D ≥ 80%.
- **Payout.** When the agent's Brier loss exceeds the benchmark's, the difference times the 1 USDC horizon stake is
  split equally among claimants, rounded down to micro-USDC.
- **Daily review.** Each UTC day the worker freezes the previous day's results and commits the review hash on mainnet.

The live ratings issued so far were produced by `claude-sonnet-5-5`. The model name is shown on each rating page.

The read-only API behind the dashboard: `GET /api/ratings`, `/api/ratings/:id`, `/api/ratings/:id/verify`,
`/api/ratings/track-record?horizon=6h|24h`, `/api/agent/runs` and the server-sent event feed `/api/feed`. The Ledger
and Scorecard pages also show the legacy v1 receipt format.

## Limits, stated plainly

- Ratings are forecasts, not advice. A grade describes the modelled risk of one event, a fall to 20% of the reference,
  and nothing else.
- The live track record is short. It starts on 15 December 2026, and skill against GT Score is meaningless until enough
  horizons have resolved.
- Payouts use devnet USDC, which has no monetary value. The reserve is an allocation in an operator-controlled treasury,
  not an escrow program.
- The methodology is versioned and committed, but its weights are not re-fitted automatically.
- Receipts and evidence are served by the operator. The mainnet memo proves what was committed and when. Checking the
  market data independently requires your own CoinGecko key.

## License

MIT. Data © CoinGecko / GeckoTerminal, used under the CoinGecko API terms; BlinkTwice is not affiliated with or endorsed
by CoinGecko.
