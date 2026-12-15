# Changelog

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
