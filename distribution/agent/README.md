# BlinkTwice standalone agent

Use Node.js 22.22 or later. From this directory run:

```sh
npm ci --omit=dev
npm run replay:rating
npm run replay:tracking -- --fixture
```

Both replays use synthetic fixtures and run offline after installation. To inspect a stored decision, run `npm run replay:rating -- <ledger.sqlite> <rating-id>`. Relative paths resolve from this directory.

For live operation, supply the operator environment described in the project README, or place it in a local .env file here. Set RECEIPTS_MODE to live. Set RECEIPTS_LEDGER_PATH to the same absolute SQLite filename used by the dashboard on the same host. Run `npm run preflight:live` to check market access and funding, then run `npm run agent`. Start only one scheduler per ledger. Keep operator configuration and state outside the build output.

Supply COINGECKO_API_KEY and set MAINNET_KEYPAIR_PATH and DEVNET_KEYPAIR_PATH to absolute filenames outside the installation, readable only by the worker account. Set MAINNET_PUBLISHER_PUBLIC_KEY in both services to the base58 public key of the mainnet signer. The web service verifies receipts with this public key and mainnet RPC. The mainnet signer needs SOL for fees. The devnet treasury needs devnet SOL and devnet USDC. Set RECEIPTS_ISSUANCE_VERSION=2 to issue v2 ratings. In Windows PowerShell, use npm.cmd for commands that forward CLI flags, for example `npm.cmd run replay:tracking -- --fixture`.
