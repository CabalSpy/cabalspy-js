# CabalSpy TypeScript SDK: KOL, Smart Money, Deployer, Sniper & Insider API

**The official TypeScript and JavaScript SDK for [CabalSpy](https://www.cabalspy.xyz/), the labeled wallet API.** See who is behind a trade: KOLs, smart money, whales, token deployers (devs), snipers and insiders, in real time on **Solana, BNB Chain, Base, Ethereum, Robinhood Chain and Elysium**.

```bash
npm install cabalspy
```

40+ REST endpoints, 10 WebSocket streams and webhooks, fully typed. Free plan, no credit card. [Website](https://www.cabalspy.xyz/) · [Docs](https://docs.cabalspy.xyz/) · [Free API key](https://apidashboard.cabalspy.xyz/register) · [Pricing](https://www.cabalspy.xyz/pricing/)

## What you get

| Data | What you get | Chains |
|---|---|---|
| **[KOL API](https://www.cabalspy.xyz/kol-api/)** | 3,400+ KOL wallets with name, picture and X profile: live trades, holdings, PnL, win rate, leaderboards | all 6 |
| **[Smart Money API](https://www.cabalspy.xyz/smart-money-api/)** | 3,200+ smart money wallets, picked by their on-chain track record, with the same data | all 6 |
| **Whale wallets** | 25+ whales with trades, holdings and PnL | Solana |
| **[Token Deployer API](https://www.cabalspy.xyz/deployer-api/)** | The dev behind any token: 546,000+ deployer wallets and 3.3M+ launches with tier, bond rate, rug ratio, linked wallets, dev sells and almost bonded tokens | all except Elysium |
| **[Sniper API](https://www.cabalspy.xyz/sniper-api/)** | 37,000+ sniper wallets that buy within 3 seconds of a token's first trade: PnL, win rate, entry speed, hold time, and the first buyers of any token | all except Elysium |
| **[Insider API](https://www.cabalspy.xyz/insider-api/)** | How many insiders hold a token and how much of the supply they own | all 6 (supply share: not Elysium) |
| **Token data** | Holders, trades, buy pressure, price and market cap of any token that tracked wallets trade | all 6 |
| **[Signals](https://www.cabalspy.xyz/use-cases/kol-signals/)** | Cluster buys, entries and exits of KOL and smart money wallets | all 6 |
| **[Bundle detection](https://www.cabalspy.xyz/use-cases/kol-bundle-detection/)** | KOLs that buy together with hidden side wallets | Solana |
| **[Crypto Calls API](https://www.cabalspy.xyz/calls-api/)** | Curated token calls with measured 24-hour performance | Solana, BNB Chain, Ethereum, Robinhood Chain |
| **Live data** | 10 WebSocket streams and signed webhooks for launches, bonds, rugs and the trades of a sniper wallet | see [docs](https://docs.cabalspy.xyz/get-started) |

Tier and bond rate exist on Solana, BNB Chain and Robinhood Chain, almost bonded tokens too. Snipers are tracked since December 29, 2026.

## What you can build

- **[Copy trading bots](https://www.cabalspy.xyz/use-cases/kol-signals/)** that react when several KOL or smart money wallets buy the same token
- **[Dev checks](https://www.cabalspy.xyz/use-cases/dev-check/)** and **[sniper checks](https://www.cabalspy.xyz/use-cases/sniper-check/)** for token pages: who launched it, who sniped it, who still holds
- **[Launch and rug alerts](https://www.cabalspy.xyz/use-cases/launch-alerts/)** for Telegram, Discord or your own app
- **[Wallet trackers](https://www.cabalspy.xyz/use-cases/kol-wallet-tracking/)** and **[leaderboards](https://www.cabalspy.xyz/use-cases/kol-leaderboard/)** with PnL and win rate
- **[Holder tables](https://www.cabalspy.xyz/use-cases/kol-holders-table/)** and **[chart markers](https://www.cabalspy.xyz/use-cases/kol-chart-events/)** for trading terminals

CabalSpy data runs in production at Axiom, Genius Terminal, Trojan and o1.exchange.

## Try it without signing up

The public demo key works on every endpoint except webhooks and on the realtime gateway, no account needed:

```ts
import { CabalSpy } from 'cabalspy';

const client = CabalSpy.demo();
const kols = await client.wallets.list({ blockchain: 'solana', type: 'kol' });
console.log(client.lastDemo?.remaining_today); // requests left today
```

Or with nothing but curl:

```bash
curl "https://demo-api.cabalspy.xyz/v1/wallets?blockchain=solana&type=kol"
```

- 20 requests per IP per UTC day, REST and WebSocket combined (each socket connection counts as one)
- Data 15 minutes delayed, at most 5 rows per list, no pagination
- WebSocket: 1 connection per IP, up to 3 subscriptions, closed after 30 minutes
- A spent budget throws `DemoLimitError` with `.resetsInSeconds` and `.upgrade` links

For real-time data, get a free test key with 1,000 requests a month at [apidashboard.cabalspy.xyz](https://apidashboard.cabalspy.xyz/), or pay per call with x402 via [`cabalspy-x402`](https://www.npmjs.com/package/cabalspy-x402).

## Quick start

```ts
import { CabalSpy } from 'cabalspy';

const client = new CabalSpy({ apiKey: process.env.CABALSPY_API_KEY });

// Who is this wallet? Searches every chain and wallet type.
const wallet = await client.wallets.lookup('DYw8jCTfwHNRJhhmFcbXvVDTqWMEVFBX6ZKUmG5CNSKK');

// Leaderboard of the best KOL wallets on Solana over 7 days
const board = await client.wallets.leaderboard({
  blockchain: 'solana',
  type: 'kol',
  period: '7d',
  limit: 25,
});

// Live cluster signals: 5+ KOLs buying the same token within an hour
const signals = await client.signals.list({
  blockchain: 'solana',
  type: 'kol',
  mode: 'cluster',
  min_wallets: 5,
  hours: 1,
});

// Curated calls (the ones posted in the CabalSpy Discord) and how they performed
const calls = await client.calls.list({ blockchain: 'solana', tier: ['good', 'moderate'] });
const stats = await client.calls.stats({ period: '30d' });
console.log(stats.totals.hit_rate['2x'], '% of calls reached 2x within 24 h');
```

## Swaps, transfers and fees

```ts
const { movements } = await client.wallets.movements({
  blockchain: 'solana', address: 'WALLET', category: ['swap', 'transfer'], limit: 50,
});
```

`transactions.movements()` does the same for all wallets of a chain and `tokens.movements()` for one token. Trades carry
`paid_with`, `network_fee`, `tip`, `platform_fee` and `value_without_fees`; they are null for older trades.

## Realtime

One socket, all streams. Subscriptions survive reconnects automatically.

```ts
import { WebSocket } from 'ws'; // Node < 22 only

const rt = client.realtime({ WebSocketImpl: WebSocket });

rt.on('position_update', (msg) => console.log('trade', msg.data));
rt.on('wallet_activity', (msg) => console.log('move', msg.data.activity.category, msg.data.activity.token_symbol));
rt.on('signal',          (msg) => console.log('signal', msg.data));
rt.on('kol_bundle',      (msg) => console.log('bundle', msg.data));
rt.on('call',            (msg) => console.log('call', msg.data.tier_label, msg.data.token.symbol));
rt.on('migration',       (msg) => console.log('migration', msg.data.token.token_symbol, msg.data.deployer.tier));
rt.on('dev_sell',        (msg) => console.log('dev sold', msg.data.token.token_symbol, msg.data.trade.value_usd));
rt.on('sniper_exit',     (msg) => console.log('sniper out', msg.data.wallet, msg.data.pnl.realized_usd));

await rt.connect();

rt.subscribe({ stream: 'tx', blockchain: 'solana', type: 'kol', token: '*' });
rt.subscribe({ stream: 'activity', blockchain: 'solana', type: 'kol', category: 'swap' }); // or transfer, liquidity, other
rt.subscribe({ stream: 'bundle', token: 'MINT_ADDRESS', mode: 'full', mc_interval: 5 });
rt.subscribe({
  stream: 'signal',
  blockchain: 'solana',
  kol: { min_buy: 2, entry_at: [3, 5, 10], exit_at: [2, 0] },
});
rt.subscribe({ stream: 'call', blockchain: 'solana', tiers: ['good'] }); // or omit blockchain for every chain
rt.subscribe({ stream: 'deployer', events: ['migration'], min_tier: 'good' }); // every chain
rt.subscribe({ stream: 'deployer', blockchain: 'solana', events: ['dev_sell'], min_value_usd: 100 });
rt.subscribe({ stream: 'sniper', blockchain: 'solana', events: ['sniper_exit'], confirmed_only: true, min_value_usd: 100 });
rt.subscribe({ stream: 'holder', blockchain: 'solana', token: 'MINT_ADDRESS', mode: 'full', mc_interval: 5 });
```

Every delivered event costs credits. On the `holder` and `bundle` streams `mode: 'events'` leaves out the updates that
only follow the market cap, and `mc_interval` (1 to 30 seconds) slows them down.

## Chain coverage

| Chain | Identifier | Currency | Wallet types |
|---|---|---|---|
| Solana | `solana` | SOL | `kol`, `smart`, `whale` |
| BNB Chain | `bnb` | BNB | `kol`, `smart` |
| Base | `base` | ETH | `kol`, `smart` |
| Ethereum | `eth` | ETH | `kol`, `smart` |
| Robinhood Chain | `rh` | ETH | `kol`, `smart` |
| Elysium | `elysium` | HYPE | `kol`, `smart` |

### KOL tracking API for Solana

The deepest coverage of the six. Solana is the only chain with `whale` wallets, unrealized PnL on REST, pump.fun bonding curve progress, and the `bundle` stream that detects KOL wallets buying through Jito bundles alongside side wallets.

```ts
await client.signals.list({ blockchain: 'solana', type: 'kol', mode: 'cluster', min_wallets: 5 });
await client.bundle.get({ mint: 'MINT_ADDRESS' });
```

### KOL tracking API for BNB Chain

BNB Chain carries `kol` and `smart` wallets, denominated in BNB.

```ts
await client.wallets.leaderboard({ blockchain: 'bnb', type: 'kol', period: '7d' });
```

### KOL tracking API for Base

Base carries both `kol` and `smart` wallets. Contract addresses are EVM format, values are denominated in ETH.

```ts
await client.transactions.latest({ blockchain: 'base', type: 'smart', limit: 50 });
```

### KOL and smart money tracking API for Ethereum

Ethereum mainnet carries `kol` and `smart` wallets, denominated in ETH.

```ts
await client.wallets.list({ blockchain: 'eth', type: 'smart' });
```

### KOL tracking API for Robinhood Chain

Robinhood Chain is Robinhood's Ethereum L2 on the Arbitrum Orbit stack, live since July 2026, with ETH as the gas token. Both `kol` and `smart` wallets are tracked.

```ts
await client.transactions.volume({ blockchain: 'rh', type: 'kol', hours: 24 });
```

### KOL and smart money tracking API for Elysium

Elysium, the Hyperliquid L2, carries `kol` and `smart` wallets, denominated in HYPE.

```ts
await client.wallets.leaderboard({ blockchain: 'elysium', type: 'kol', period: '7d' });
```

The wallet type is bound to the chain at the type level, so invalid combinations fail to compile:

```ts
client.wallets.list({ blockchain: 'eth', type: 'whale' });
//                                       ~~~~ Type '"whale"' is not assignable to type '"kol" | "smart"'
```

> **Market cap and unrealized PnL**
>
> Market cap and price are filled on every chain, on the token endpoints and on the websocket gateway.
>
> Unrealized PnL (`unrealized_pnl_*`) and remaining value (`remaining_*`) of a position are filled on Solana only over
> **REST** and are `null` on the other chains. The **websocket gateway** fills them on every chain. Realized PnL,
> invested amounts, holdings and counters are available everywhere.
>
> One further difference: REST zeroes `unrealized_pnl_*` once a position is fully sold, the gateway does
> not — over websocket a closed position keeps reporting the negative of its open cost basis.

## REST endpoints

### Wallets

| Method | Endpoint |
|---|---|
| `wallets.list({ blockchain, type, limit?, cursor? })` | `GET /v1/wallets` |
| `wallets.history({ blockchain, address, limit?, cursor? })` | `GET /v1/wallets/history` |
| `wallets.historyPages({ ... })` | auto-follows `next_cursor` |
| `wallets.lookup(address)` | `GET /v1/wallets/lookup` |
| `wallets.leaderboard({ blockchain, type?, period?, limit?, cursor? })` | `GET /v1/wallets/leaderboard` |
| `wallets.tracker({ blockchain, address, period? })` | `GET /v1/wallets/tracker` |
| `wallets.holdings({ blockchain, address })` | `GET /v1/wallets/holdings` |
| `wallets.pnlCalendar({ blockchain, address })` | `GET /v1/wallet/pnl_calendar` |
| `wallets.connections({ blockchain, address, limit? })` | `GET /v1/wallets/connections` |
| `wallets.batch({ blockchain, type?, addresses, fields?, period? })` | `POST /v1/wallets/batch` |
| `wallets.classify({ blockchain, addresses })` | `POST /v1/wallets/classify`, see [Snipers](#snipers) |

`wallets.list` and `wallets.leaderboard` return **everything** when `limit` is omitted. `wallets.history`
defaults to 500 and caps at 1000. Batch requests take at most 100 addresses.

### Tokens

| Method | Endpoint |
|---|---|
| `tokens.transactions({ blockchain, mint, type?, limit?, cursor?, since? })` | `GET /v1/tokens/transactions` |
| `tokens.iterateTransactions({ ... })` | follows `next_cursor` page by page |
| `tokens.stats({ blockchain, mint, type? })` | `GET /v1/tokens/stats` |
| `tokens.holders({ blockchain, mint, type?, limit?, cursor? })` | `GET /v1/tokens/holders` |
| `tokens.batch({ blockchain, type, mints, fields? })` | `POST /v1/tokens/batch` |
| `tokens.deployer({ blockchain, mint })` | `GET /v1/tokens/deployer`, see [Deployers](#deployers) |
| `tokens.almostBonded({ blockchain, min_progress?, max_progress?, min_tier?, sort?, include_stalled?, min_velocity?, max_age_minutes?, launchpad?, limit? })` | `GET /v1/tokens/almost-bonded` |
| `tokens.snipers`, `tokens.firstBuyers`, `tokens.sniperChart`, `tokens.snipersBatch` | see [Snipers](#snipers) |

Omitting `type` merges all wallet types of that chain. Batch takes at most 100 mints.

Market cap and price are filled on every chain; `market_cap_source` says whether the value is live
or taken from the last tracked trade.

To keep a chart or trade tape current, poll with `since` set to the `created_at` of the newest trade
you already have. A poll that finds no new trade costs 0 credits. The bound is inclusive, so
deduplicate by `tx_signature`:

```ts
const res = await client.tokens.transactions({ blockchain: 'solana', mint, since: lastCreatedAt });
```

**Almost bonded tokens** are close to completing their bonding curve. Chains: `solana`, `bnb`, `rh`. Each token has its
progress, speed, estimated minutes left and the record of its deployer:

```ts
const { tokens } = await client.tokens.almostBonded({ blockchain: 'solana', sort: 'eta', min_tier: 'moderate' });
for (const t of tokens) console.log(t.token_symbol, t.progress_pct, '%', t.eta_minutes, 'min', t.deployer?.tier);
```

### Transactions / feed

| Method | Endpoint | Window |
|---|---|---|
| `transactions.latest({ blockchain, type, limit?, mint? })` | `GET /v1/transactions/latest` | – |
| `transactions.timerange({ ..., minutes })` | `GET /v1/transactions/timerange` | max 60 min |
| `transactions.count({ ..., hours })` | `GET /v1/transactions/count` | max 24 h |
| `transactions.volume({ ..., hours })` | `GET /v1/transactions/volume` | max 24 h |

Windows accept `seconds`, `minutes` or `hours`; values above the cap are clamped and reported in `warnings`.

### Signals & analytics

| Method | Endpoint |
|---|---|
| `signals.list({ blockchain, type, mode, ... })` | `GET /v1/signals` |
| `signals.history({ blockchain, type, days?, mode? })` | `GET /v1/signals/history` |
| `analytics.get({ blockchain, type, mode, period?, limit? })` | `GET /v1/analytics` |

- Signal modes: `cluster`, `entry`, `exit`
- Analytics modes: `volume_trend`, `most_traded`, `win_rate`, `top_performers`
- History windows: `7`, `30`, `90`, `all`

Setting any gated filter (`kol`, `smart`, `kol_min_buy`, `kol_exit`, `include_wallets`, `min_win_rate`,
`min_token_age`, …) switches the server into gated mode with an AND gate across types.

### Calls

| Method | Endpoint |
|---|---|
| `calls.list({ blockchain?, tier?, since?, until?, limit?, cursor? })` | `GET /v1/calls` |
| `calls.iterate({ ... })` | every page of `GET /v1/calls` |
| `calls.stats({ period?, blockchain?, tier? })` | `GET /v1/calls/stats` |

- Chains: `solana`, `bnb`, `eth`, `rh` (no calls on `base` and `elysium`)
- Tiers: `gamble`, `moderate`, `good`, `big`, `whale` (`big` and `whale` on Solana only)
- `performance.status` is `pending` for about two days, until the call has been measured over 24 h

### Deployers

546,000+ token deployer wallets and 3.3M+ tracked launches. Look up the wallet that created a token before you buy: its
tier, how often its launches migrate and rug, whether the dev dumps their own tokens, creator fees, funding source and
which KOLs bought in. Chains: `solana`, `bnb`, `base`, `eth`, `rh`. Tiers from the bond history exist on `solana`, `bnb`
and `rh`; on `base` and `eth` a deployer is `unrated` or `rugger`.

```ts
// Who created this token, and how good is their track record?
const { deployer, deployer_position } = await client.tokens.deployer({ blockchain: 'solana', mint: 'MINT_ADDRESS' });
console.log(deployer.tier, deployer.bond_rate_pct, '% bonded, dev sold all:', deployer_position?.sold_all);

// Full profile and every dev sell, across all pages
const profile = await client.deployers.profile({ blockchain: 'solana', address: deployer.wallet });
for await (const e of client.deployers.iterateActivity({ blockchain: 'solana', address: deployer.wallet, types: ['dev_sell'] })) {
  console.log(e.timestamp, e.token_symbol, e.supply_pct, '% of supply');
}

// A new wallet is often not a new dev: who else was funded from the same source?
const { linked_count, group } = await client.deployers.linked({ blockchain: 'solana', address: deployer.wallet });
console.log(linked_count, 'linked wallets,', group?.rug_count ?? 0, 'rugs');

// Since when is this dev good?
const { tier_changes } = await client.deployers.history({ blockchain: 'solana', address: deployer.wallet, days: 90 });

// What the best devs produced, and the baseline of the whole chain
const best = await client.deployers.bestTokens({ blockchain: 'solana', period: '30d', sort: 'after_bond' });
const chain = await client.deployers.stats({ blockchain: 'solana', period: '7d' });
console.log(chain.launches, 'launches,', chain.bond_rate_pct, '% bonded');

// Best deployers this week, and live migrations by good devs
const board = await client.deployers.leaderboard({ blockchain: 'solana', period: '7d', tier: ['elite', 'good'] });
rt.subscribe({ stream: 'deployer', blockchain: 'solana', events: ['migration'], min_tier: 'good' });
```

| Method | Endpoint |
|---|---|
| `deployers.profile({ blockchain, address })` | `GET /v1/deployers/profile` |
| `deployers.tokens({ blockchain, address, status?, limit?, cursor? })` | `GET /v1/deployers/tokens` |
| `deployers.iterateTokens({ ... })` | every page, token by token |
| `deployers.activity({ blockchain, address, types?, mint?, limit?, cursor? })` | `GET /v1/deployers/activity` |
| `deployers.iterateActivity({ ... })` | every page, event by event |
| `tokens.deployer({ blockchain, mint })` (alias `deployers.forToken`) | `GET /v1/tokens/deployer` |
| `deployers.history({ blockchain, address, days?, date? })` | `GET /v1/deployers/history` |
| `deployers.linked({ blockchain, address, limit? })` | `GET /v1/deployers/linked` |
| `deployers.leaderboard({ blockchain, sort?, period?, tier?, limit?, cursor? })` | `GET /v1/deployers/leaderboard` |
| `deployers.iterateLeaderboard({ ... })` | every page, deployer by deployer |
| `deployers.bestTokens({ blockchain, period?, tier?, sort?, include_rugged?, limit? })` | `GET /v1/deployers/best-tokens` |
| `deployers.stats({ blockchain, period? })` | `GET /v1/deployers/stats` |
| `deployers.feed({ blockchain, event?, min_tier?, launchpad?, min_kols?, min_ath_usd?, from?, to?, limit?, cursor? })` | `GET /v1/deployers/feed` |
| `deployers.iterateFeed({ ... })` | every page, event by event |

- Tiers: `elite`, `good`, `moderate`, `rising`, `cold`, `new`, `unrated`, `rugger` (more than 75% of all launches rugged)
- Every bond proven on chain counts, however fast it was. `elite` also needs a record without a single rug
- Token status: `bonding`, `migrated`, `unconfirmed`, `unknown`, `no_curve`, `no_launchpad`
- Activity types: `launch`, `migration`, `dev_buy`, `dev_sell`, `dev_transfer_in`, `dev_transfer_out`, `fee_claim`
- Stream: `{ stream: 'deployer', blockchain?, events?, min_tier?, deployers?, mints?, min_value_usd?, include_instant? }`,
  events `launch`, `migration`, `dev_buy` and `dev_sell` (dev trades only when you list them), up to 500 deployer wallets
  and 500 tokens per subscription, 1 credit per delivered event
- When `pending` is not empty, parts of the answer were still loading. Ask again after a few seconds
- Timestamps on these endpoints are ISO 8601 UTC

### Snipers

A sniper is a wallet whose first buy of a token lands within 3 seconds of the token's first trade (on Ethereum: in the
launch block) and is worth at least $1. Every later trade of the wallet in that token is tracked too. Chains: `solana`,
`bnb`, `base`, `eth`, `rh`. Tracking started on 2026-12-29, so longer periods only hold data since then.

```ts
// The best snipers this week, without KOL wallets
const { leaderboard } = await client.snipers.leaderboard({ blockchain: 'solana', period: '7d', min_snipes: 20, exclude_kol: true });

// How does one of them work, and what is it still holding?
const wallet = leaderboard[0].wallet;
const profile = await client.snipers.profile({ blockchain: 'solana', address: wallet });
console.log(profile.speed.median_entry_seconds, 's after launch, holds', profile.holding.median_hold_seconds, 's');
const { snipes } = await client.snipers.snipes({ blockchain: 'solana', address: wallet, status: 'holding' });

// Who sniped this token, and how much do they still hold?
const { summary, snipers } = await client.tokens.snipers({ blockchain: 'solana', mint: 'MINT_ADDRESS', include: 'trades' });
console.log(summary.snipers_total, 'snipers hold', summary.held_supply_pct, '%');

// Exits of confirmed snipers, live
rt.subscribe({ stream: 'sniper', blockchain: 'solana', events: ['sniper_exit'], confirmed_only: true });
```

| Method | Endpoint |
|---|---|
| `snipers.leaderboard({ blockchain, period?, sort?, min_snipes?, min_win_rate?, min_pnl_usd?, min_volume_usd?, max_median_hold_seconds?, launchpad?, exclude_kol?, limit?, cursor? })` | `GET /v1/snipers/leaderboard` |
| `snipers.profile({ blockchain, address, period? })` | `GET /v1/snipers/profile` |
| `snipers.snipes({ blockchain, address, period?, status?, class?, launchpad?, deployer?, min_invested_usd?, sort?, include?, limit?, cursor? })` | `GET /v1/snipers/snipes` |
| `snipers.activity({ blockchain, address?, mint?, deployer?, type?, min_value_usd?, since?, until?, confirmed_only?, limit?, cursor? })` | `GET /v1/snipers/activity` |
| `snipers.calendar({ blockchain, address, from?, to? })` | `GET /v1/snipers/calendar` |
| `snipers.linked({ blockchain, address, limit?, cursor? })` | `GET /v1/snipers/linked` |
| `snipers.stats({ blockchain, period? })` | `GET /v1/snipers/stats` |
| `snipers.iterateLeaderboard`, `iterateSnipes`, `iterateActivity` | every page, item by item |
| `tokens.snipers({ blockchain, mint, status?, class?, sort?, confirmed_only?, include?, limit?, cursor? })` | `GET /v1/tokens/snipers` |
| `tokens.firstBuyers({ blockchain, mint, role?, status?, limit?, cursor? })` | `GET /v1/tokens/first-buyers` |
| `tokens.sniperChart({ blockchain, mint, interval? })` | `GET /v1/tokens/snipers/chart` |
| `tokens.snipersBatch({ blockchain, mints })` | `POST /v1/tokens/snipers/batch`, up to 50 tokens |
| `deployers.snipers({ blockchain, address, limit?, cursor? })` | `GET /v1/deployers/snipers` |
| `wallets.classify({ blockchain, addresses })` | `POST /v1/wallets/classify`, up to 100 wallets |

- Classes: `block_0` (same block as the first trade), `under_1s`, `under_3s`
- `confirmed_sniper`: at least 10 snipes at 10 different devs within 30 days
- Periods: `1d`, `7d`, `30d`, `all`. PnL is proceeds minus invested of the tracked trades, `null` means not known
- Stream: `{ stream: 'sniper', blockchain?, events?, wallets?, mints?, deployers?, confirmed_only?, min_value_usd?, max_entry_seconds?, min_win_rate? }`,
  events `snipe` (first buy), `sniper_buy` (buys again), `sniper_sell` (sells a part) and `sniper_exit` (sold everything), up to 500
  entries per list, 1 credit per delivered event. Without filters Solana sends about 6 to 10 events per second, so use filters

### Webhooks

Get a signed HTTPS call when a dev launches a token (`launch`), a token bonds (`migration`), gets close to its bond
(`almost_bonded`: `solana`, `bnb`, `rh`) or rugs (`rug`), without an open connection. Each delivered event costs 1 credit,
managing webhooks and tests are free. An account can have 10 webhooks. The public demo cannot use them.

A webhook of type `sniper` follows the trades of exactly one sniper wallet. For many wallets use the `sniper` stream.

```ts
const hook = await client.webhooks.create({
  url: 'https://yourapp.com/hooks/cabalspy',
  events: ['migration', 'rug'],
  chains: ['solana', 'bnb'],
  min_tier: 'good',
});
await saveSecret(hook.id, hook.secret); // the secret is shown only here

await client.webhooks.create({
  type: 'sniper',
  url: 'https://yourapp.com/hooks/cabalspy',
  address: 'SNIPER_WALLET',
  events: ['snipe', 'sniper_exit'], // default: all four
});
```

Check the signature of every call before you trust it. Pass the raw body, not parsed JSON:

```ts
import { verifyWebhookSignature } from 'cabalspy';

export async function POST(request: Request) {
  const payload = await request.text();
  try {
    const event = await verifyWebhookSignature({ payload, headers: request.headers, secret: process.env.CABALSPY_WEBHOOK_SECRET! });
    if (event.event === 'rug') console.log('rug', event.data.token?.token_symbol, event.data.deployer?.wallet);
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 400 });
  }
}
```

| Method | Endpoint |
|---|---|
| `webhooks.create({ url, events?, chains?, min_tier?, deployers?, label? })` | `POST /v1/webhooks` |
| `webhooks.create({ type: 'sniper', url, address, events?, chains?, label? })` | `POST /v1/webhooks`, the type cannot be changed later |
| `webhooks.list()` | `GET /v1/webhooks` |
| `webhooks.get(id)` | `GET /v1/webhooks/{id}`, with the last 50 deliveries |
| `webhooks.update(id, { ..., status? })` | `PATCH /v1/webhooks/{id}`, `status` is `active` or `paused` |
| `webhooks.delete(id)` | `DELETE /v1/webhooks/{id}` |
| `webhooks.test(id)` | `POST /v1/webhooks/{id}/test`, sends a recent real event |
| `webhooks.rotateSecret(id)` | `POST /v1/webhooks/{id}/rotate-secret`, the old secret stops working at once |

A failed check throws `WebhookVerificationError`. Calls older than 5 minutes are refused, change that with
`toleranceSeconds`. A call can arrive twice: use `event.id` to skip duplicates.

### Bundles

| Method | Endpoint |
|---|---|
| `bundle.get({ mint })` | `GET /v1/bundle` — **Solana only** |

Fully typed response including per-wallet positions and side-wallet proof fields.

### System

| Method | Endpoint |
|---|---|
| `system.health()` | `GET /v1/health` |
| `system.meta()` | `GET /v1/meta` |

## Errors

Every failure is a typed subclass of `CabalSpyError`, so you can branch on the kind instead of parsing strings.

```ts
import { NotFoundError, RateLimitError, InsufficientCreditsError } from 'cabalspy';

try {
  await client.wallets.tracker({ blockchain: 'solana', address: addr });
} catch (err) {
  if (err instanceof NotFoundError) return null;              // wallet not tracked
  if (err instanceof InsufficientCreditsError) await topUp(); // billing
  if (err instanceof RateLimitError) console.log(err.retryAfter);
  throw err;
}
```

| Class | Status | Codes |
|---|---|---|
| `BadRequestError` | 400 | `missing_parameter`, `invalid_parameter`, `invalid_body` |
| `AuthenticationError` | 401 | `missing_api_key` |
| `PermissionError` | 403 | `invalid_api_key` |
| `InsufficientCreditsError` | 403 | `insufficient_credits` |
| `NotFoundError` | 404 | `wallet_not_found`, `token_not_found`, `deployer_not_found`, `sniper_not_found`, `webhook_not_found` |
| `RateLimitError` | 429 | `rate_limit_exceeded` |
| `DemoLimitError` | 429 | `demo_limit_reached` (subclass of `RateLimitError`, not retried) |
| `ServerError` | 5xx | `internal_error`, `service_unavailable` |
| `ConnectionError` | – | network failure, timeout |
| `WebhookVerificationError` | – | `verifyWebhookSignature()` refused a call |

`BadRequestError` carries `.parameter` and `.allowed`, so validation failures are actionable. Every error
carries `.requestId` and `.docs`.

### Retries and rate limits

`429` and `5xx` responses plus network errors are retried automatically with exponential backoff and jitter.
When the server sends `Retry-After`, that value wins over the SDK's own backoff. `webhooks.create()`, `delete()` and
`test()` are repeated after `429` only, because after a timeout the first request may have worked.

```ts
const client = new CabalSpy({ apiKey, maxRetries: 3, timeout: 15_000 });

await client.wallets.lookup(addr);
console.log(client.lastRateLimit); // { limit, remaining, reset }
console.log(client.lastCreditsCharged); // credits this request cost
```

Each authenticated request costs 10 credits, managing webhooks is free. Rate limits are per second and per plan.

## Pagination

Cursor-paginated endpoints expose a page iterator. It yields whole envelopes, since the item key differs
per endpoint:

```ts
for await (const page of client.wallets.historyPages({ blockchain: 'solana', address: addr })) {
  console.log(page.pagination?.total, page.data);
}
```

## Configuration

```ts
new CabalSpy({
  apiKey: process.env.CABALSPY_API_KEY, // required (env fallback: CABALSPY_API_KEY)
  baseUrl: 'https://api.cabalspy.xyz/v1',
  wsUrl: 'wss://stream.cabalspy.xyz',
  timeout: 30_000,
  maxRetries: 2,
  headers: {},
  fetch: undefined,                     // custom fetch (proxies, tests)
});
```

Never hardcode the key. Read it from the environment or a secret manager.

## Raw access

Lists and most deployer and sniper methods have a `*Raw` variant returning the full envelope (`data`, `pagination`, `meta`,
`rateLimit`, `creditsCharged`, `status`). For everything else, call the client directly:

```ts
const env = await client.wallets.leaderboardRaw({ blockchain: 'bnb', period: '30d' });
console.log(env.meta.cached, env.meta.cache_age_seconds);

const custom = await client.get('/some/new/endpoint', { blockchain: 'solana' });
```

## FAQ

### What is a KOL wallet?

KOL stands for Key Opinion Leader: a trader or crypto personality whose token calls move markets. CabalSpy tracks their onchain wallets with a public identity attached — name, avatar, Twitter and Telegram handle — so you can verify whether they actually bought what they promoted.

### How is smart money different from a KOL?

A KOL is identified by influence, a smart money wallet by track record. KOL trades carry social signal; smart money trades carry statistical signal. CabalSpy exposes both as separate wallet types on the same endpoints, so you can query either or merge them.

### What is a token deployer?

The wallet that created a token. CabalSpy rates deployers by their launch history: how many of their launchpad tokens migrated to a DEX, how many rugged, how high they went, and whether the dev sells into the first buyers. `client.tokens.deployer()` answers "who made this and can I trust them" in one call.

### What does bundle detection do?

On Solana, KOL wallets often buy through Jito bundles together with side wallets they control, which hides the true size of a position. The `bundle` endpoint and stream group those wallets, report how sure the detection is (`low` to `verified`) and expose the evidence — fee match, block index, adjacency to the KOL transaction.

### Does it work in the browser?

The SDK runs anywhere `fetch` exists, but your API key would be readable in a browser bundle. Use it server side and proxy requests from your frontend.

### Is there a free tier?

Yes. `CabalSpy.demo()` needs no account (20 requests a day, 15 minutes delayed), and a free test key at [apidashboard.cabalspy.xyz](https://apidashboard.cabalspy.xyz/) gives 1,000 real-time requests a month. Paid limits and credits are per plan, see [docs.cabalspy.xyz](https://docs.cabalspy.xyz).

## Docs

Full API reference: [docs.cabalspy.xyz](https://docs.cabalspy.xyz)

## Related

- [SDK overview](https://www.cabalspy.xyz/sdks/) on cabalspy.xyz · [KOL API](https://www.cabalspy.xyz/kol-api/) · [Smart Money API](https://www.cabalspy.xyz/smart-money-api/) · [Deployer API](https://docs.cabalspy.xyz/deployer-profile) · [CabalSpy ID](https://docs.cabalspy.xyz/cabalspy-id/overview) · [use cases](https://www.cabalspy.xyz/use-cases/)
- SDKs: [TypeScript](https://www.npmjs.com/package/cabalspy) · [Python](https://pypi.org/project/cabalspy/) · [Rust](https://crates.io/crates/cabalspy)
- x402 clients (pay per request, no API key): [TypeScript](https://www.npmjs.com/package/cabalspy-x402) · [Python](https://pypi.org/project/cabalspy-x402/)
- [MCP server](https://www.cabalspy.xyz/mcp/) — for Claude, Cursor and VS Code
- [CabalSpy Terminal](https://app.cabalspy.xyz/) — trade with the same wallet data

## License

MIT
