# Changelog

## 0.10.0 — 2027-01-01

Swaps, transfers, liquidity moves and trading fees. Nothing is renamed or removed.

New
- `wallets.movements()`, `tokens.movements()` and `transactions.movements()`, each with `movementsRaw()` and `iterateMovements()`: swaps, transfers, liquidity and other moves of KOL and smart money wallets
- Stream `activity` with the event `wallet_activity`
- Trades have `category`, `subcategory`, `paid_with`, `paid_amount`, `network_fee`, `tip`, `platform_fee` and `value_without_fees`. They are null for older trades

## 0.9.2 — 2027-01-01

Shorter package description. No code changes.

## 0.9.1 — 2027-01-01

New README and package description with every data product and current numbers. No code changes.

## 0.9.0 — 2027-01-01

The Sniper API: wallets whose first buy of a token lands within 3 seconds of its first trade. Chains: solana, bnb, base, eth, rh. Tracking started on 2026-12-29.

New
- `client.snipers`: `leaderboard()`, `profile()`, `snipes()`, `activity()`, `calendar()`, `linked()`, `stats()`, with `iterateLeaderboard()`, `iterateSnipes()` and `iterateActivity()`
- `client.tokens`: `snipers()`, `firstBuyers()`, `sniperChart()`, `snipersBatch()`
- `client.deployers.snipers()`: wallets that snipe a dev again and again
- `client.wallets.classify()`: is a wallet a sniper, KOL, smart money wallet or deployer, up to 100 per request
- Stream `sniper` with the events `snipe`, `sniper_buy`, `sniper_sell` and `sniper_exit` and filters for wallets, tokens, devs, value, entry time and win rate. An empty list is refused, because the gateway would read it as "everything"
- Webhooks of type `sniper` follow one wallet: `webhooks.create({ type: 'sniper', url, address })`

Changed types
- `Webhook` is now `DeployerWebhook | SniperWebhook`. Check `type === 'deployer'` before you read `min_tier` or `deployers`
- `verifyWebhookSignature()` returns `DeployerWebhookEvent | SniperWebhookEvent`, told apart by `event`

## 0.8.0 — 2026-12-29

Everything the Deployer API offers, almost bonded tokens and webhooks.

New
- `client.deployers.history()`, `linked()`, `bestTokens()`, `stats()`: how a rating developed, wallets with the same funding source, the best tokens of top deployers, and launch statistics of a chain
- `client.tokens.almostBonded()`: tokens close to completing their curve on solana, bnb and rh
- `client.webhooks`: `create()`, `list()`, `get()`, `update()`, `delete()`, `test()`, `rotateSecret()`, and `verifyWebhookSignature()` to check incoming calls. `create()`, `delete()` and `test()` are repeated after a 429 only, never after a timeout or a server error
- `deployers.feed()` takes `launchpad`, `min_kols`, `min_ath_usd`, `from` and `to`; `deployers.leaderboard()` takes `cursor`; `deployers.iterateLeaderboard()`
- Streams: `deployer` takes `mints` and `min_value_usd`, `holder` takes `mode` and `mc_interval`, `signal` takes `min_token_age` and `max_token_age`
- `client.patch()`, `client.delete()` and their `Raw` variants; `creditsCharged` on every envelope and `client.lastCreditsCharged`
- Types for rugs, streaks, after-bond data, fee sharing, `pending`, `insider_count`, call prices after 30 seconds to 1 hour, and the stream events `dev_buy`, `dev_sell`, `signal`, `kol_bundle`, `holder_update` and `balance_update`

Fixed
- Subscriptions made with `subscribeChannel()` are sent again after a reconnect. Before, the connection came back without them. `unsubscribeChannel()` is new
- The SDK refused values the API accepts: tier `rugger`, token statuses `unknown` and `no_curve`, stream events `dev_buy` and `dev_sell`
- `MARKETCAP_CHAINS_REST` and `MARKETCAP_CHAINS` list all six chains, because the token endpoints return market cap on every chain. `UNREALIZED_PNL_CHAINS_REST` is new and lists solana
- `BundleEntry.confidence` is a text (`low`, `medium`, `high`, `verified`)
- Comments: `include_instant` defaults to true, rate limits count per second, every bond proven on chain counts

`DeployerTier`, `DeployerTokenStatus` and `DeployerEvent` have new members. If you switch over them without a default case, TypeScript may ask you to handle the new ones.

## 0.7.1 — 2026-12-15

- Fix: the reply to `listSubscriptions()` now arrives as `'ack'`, as documented. Before, the SDK dropped it.
- `listSubscriptions(stream?)` takes an optional stream (`'deployer'`, `'signal'`, `'bundle'`, `'holder'`, `'call'`, `'marketcap'`) to list that stream's subscriptions with their filters.

## 0.7.0 — 2026-12-15

Token deployers on solana, bnb, base, eth and rh.

- `client.deployers.profile()` — `GET /v1/deployers/profile`: tier, launch and bonding stats, token performance, the dev's own trading, creator fees, funding source and tracked-wallet buys
- `client.deployers.tokens()`, `tokensRaw()`, `iterateTokens()` — `GET /v1/deployers/tokens`, cursor paginated
- `client.deployers.activity()`, `activityRaw()`, `iterateActivity()` — `GET /v1/deployers/activity`: launches, migrations, dev buys, sells and transfers, fee claims
- `client.tokens.deployer()` (also `client.deployers.forToken()`) — `GET /v1/tokens/deployer`: who created a token
- `client.deployers.leaderboard()`, `leaderboardRaw()` — `GET /v1/deployers/leaderboard`
- `client.deployers.feed()`, `feedRaw()`, `iterateFeed()` — `GET /v1/deployers/feed`, cursor paginated
- Realtime: `{ stream: 'deployer' }` subscription with `events`, `min_tier`, `deployers` and `include_instant`; events `launch` and `migration` (`DeployerStreamEvent`)
- Response types for every deployer endpoint, plus `DEPLOYER_CHAINS`, `DEPLOYER_TIERS` and the other filter constants; invalid chains and filter values are rejected before a request goes out
- Fix: `unsubscribe()` for a `call` subscription without `blockchain` now removes the remembered subscription, so it is not re-sent after a reconnect

## 0.6.0 — 2026-12-03

- Elysium chain (`elysium`, Hyperliquid L2, currency HYPE) with kol and smart wallets

## 0.5.1 — 2026-12-03

- Ethereum has smart money wallets: `eth` accepts type `smart` and smart money signals

## 0.5.0 — 2026-11-15

- `tokens.transactions()` takes `since` (empty polls cost 0 credits) and `cursor`; `tokens.iterateTransactions()`
- `tokens.holders()` takes `cursor`; new `tokens.holdersRaw()`

## 0.4.0 — 2026-10-26

- Curated calls: `calls.list()`, `calls.iterate()`, `calls.stats()` and the `call` stream

## 0.3.0 — 2026-10-07

- Public demo access: `CabalSpy.demo()`, `CabalSpyRealtime.demo()`, `DemoLimitError`

## 0.2.1 — 2026-10-02

- SDK version in the User-Agent, npm trusted publishing
