// Offline tests against the built package (run `npm run build` first).
// fetch is mocked throughout; nothing touches the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  CabalSpy,
  CabalSpyRealtime,
  CabalSpyError,
  RateLimitError,
  DemoLimitError,
  DEMO_API_KEY,
  DEMO_UPGRADE,
  CHAINS,
  ConnectionError,
  DEPLOYER_CHAINS,
  DEPLOYER_MIN_TIERS,
  DEPLOYER_TIERS,
  DEPLOYER_TOKEN_STATUSES,
  MARKETCAP_CHAINS,
  MARKETCAP_CHAINS_REST,
  NotFoundError,
  SNIPER_CHAINS,
  UNREALIZED_PNL_CHAINS_REST,
  WebhookVerificationError,
  verifyWebhookSignature,
} from './dist/index.js';

const UPGRADE = {
  test_key: 'https://apidashboard.cabalspy.xyz/',
  pay_per_call: 'https://www.cabalspy.xyz/x402/',
  docs: 'https://docs.cabalspy.xyz',
};

/** Returns a fetch stub that answers with `responses` in order and records calls. */
function mockFetch(...responses) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    const r = responses[Math.min(calls.length - 1, responses.length - 1)];
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: r.headers ?? {} });
  };
  fn.calls = calls;
  return fn;
}

const demoBody = {
  success: true,
  data: { wallets: [] },
  pagination: { limit: 5, has_more: false, next_cursor: null },
  meta: { request_id: 'r1', cached: false, cache_age_seconds: 0, version: 'v1', timestamp: '' },
  demo: { notice: 'Demo data, 15 minutes delayed', remaining_today: 19, upgrade: UPGRADE },
};

test('DEMO_API_KEY is "demo"', () => {
  assert.equal(DEMO_API_KEY, 'demo');
  assert.deepEqual(DEMO_UPGRADE, UPGRADE);
});

test('CabalSpy.demo() sends the demo key to the normal base URL', async () => {
  const fetch = mockFetch({ body: demoBody, headers: { 'X-CabalSpy-Demo': 'true', 'X-Demo-Remaining': '19' } });
  const client = CabalSpy.demo({ fetch });
  assert.equal(client.isDemo, true);
  assert.equal(client.baseUrl, 'https://api.cabalspy.xyz/v1');

  const env = await client.wallets.listRaw({ blockchain: 'solana', type: 'kol' });
  assert.equal(fetch.calls.length, 1);
  assert.match(fetch.calls[0].url, /^https:\/\/api\.cabalspy\.xyz\/v1\/wallets\?/);
  assert.equal(fetch.calls[0].init.headers.Authorization, 'Bearer demo');
  assert.equal(env.demo.remaining_today, 19);
  assert.equal(client.lastDemo.remaining_today, 19);
  assert.equal(client.websocketUrl(), 'wss://stream.cabalspy.xyz/?apiKey=demo');
});

test('a normal key is not flagged as demo', async () => {
  const { demo, ...plain } = demoBody;
  const fetch = mockFetch({ body: plain });
  const client = new CabalSpy({ apiKey: 'real-key', fetch });
  assert.equal(client.isDemo, false);
  await client.wallets.list({ blockchain: 'solana', type: 'kol' });
  assert.equal(client.lastDemo, null);
});

test('missing credentials error points to CabalSpy.demo() and the test key', () => {
  const saved = process.env.CABALSPY_API_KEY;
  delete process.env.CABALSPY_API_KEY;
  try {
    assert.throws(
      () => new CabalSpy({ fetch: mockFetch({ body: demoBody }) }),
      (err) => err instanceof CabalSpyError && /CabalSpy\.demo\(\)/.test(err.message) && err.message.includes(UPGRADE.test_key),
    );
  } finally {
    if (saved !== undefined) process.env.CABALSPY_API_KEY = saved;
  }
});

test('429 demo_limit_reached maps to DemoLimitError and is not retried', async () => {
  const fetch = mockFetch({
    status: 429,
    body: {
      success: false,
      error: { code: 'demo_limit_reached', message: 'Demo limit reached', resets_in_seconds: 3600 },
      demo: true,
      upgrade: UPGRADE,
    },
  });
  const client = CabalSpy.demo({ fetch, maxRetries: 2 });
  await assert.rejects(client.wallets.list({ blockchain: 'solana', type: 'kol' }), (err) => {
    assert.ok(err instanceof DemoLimitError);
    assert.ok(err instanceof RateLimitError);
    assert.equal(err.status, 429);
    assert.equal(err.code, 'demo_limit_reached');
    assert.equal(err.resetsInSeconds, 3600);
    assert.equal(err.retryAfter, 3600);
    assert.deepEqual(err.upgrade, UPGRADE);
    return true;
  });
  assert.equal(fetch.calls.length, 1);
});

test('other 429s stay a plain RateLimitError', async () => {
  const fetch = mockFetch({
    status: 429,
    headers: { 'Retry-After': '0' },
    body: { success: false, error: { code: 'rate_limit_exceeded', message: 'Slow down' } },
  });
  const client = new CabalSpy({ apiKey: 'k', fetch, maxRetries: 0 });
  await assert.rejects(client.wallets.list({ blockchain: 'solana', type: 'kol' }), (err) => {
    assert.ok(err instanceof RateLimitError);
    assert.ok(!(err instanceof DemoLimitError));
    assert.equal(err.retryAfter, 0);
    return true;
  });
});

test('CabalSpyRealtime.demo() connects with the demo key', async () => {
  let opened;
  class FakeWS {
    constructor(url) {
      opened = url;
      this.readyState = 1;
      queueMicrotask(() => this.onopen?.({}));
    }
    send() {}
    close() {}
  }
  const rt = CabalSpyRealtime.demo({ WebSocketImpl: FakeWS, pingInterval: 0, reconnect: false });
  await rt.connect();
  assert.equal(opened, 'wss://stream.cabalspy.xyz/?apiKey=demo');
  rt.close();
});

const callsBody = {
  success: true,
  data: [{ call_id: 'c_1', blockchain: 'solana', tier: 'good', tier_label: 'Good Token' }],
  pagination: { limit: 1, total: 2, has_more: true, next_cursor: 'abc' },
  meta: { request_id: 'r1', cached: false, cache_age_seconds: 0, version: 'v1', timestamp: '' },
};

test('calls.list() joins chains and tiers into the query', async () => {
  const fetch = mockFetch({ body: callsBody });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const calls = await client.calls.list({ blockchain: ['solana', 'bnb'], tier: 'good', limit: 1 });
  assert.equal(calls[0].call_id, 'c_1');
  const url = new URL(fetch.calls[0].url);
  assert.equal(url.pathname, '/v1/calls');
  assert.equal(url.searchParams.get('blockchain'), 'solana,bnb');
  assert.equal(url.searchParams.get('tier'), 'good');
});

test('calls.list() rejects an unknown tier before any request', async () => {
  const fetch = mockFetch({ body: callsBody });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  assert.throws(() => client.calls.list({ tier: ['good', 'nope'] }), (err) => err.parameter === 'tier');
  assert.equal(fetch.calls.length, 0);
});

test('calls.iterate() follows next_cursor', async () => {
  const last = { ...callsBody, data: [{ call_id: 'c_2' }], pagination: { limit: 1, total: 2, has_more: false, next_cursor: null } };
  const fetch = mockFetch({ body: callsBody }, { body: last });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const ids = [];
  for await (const call of client.calls.iterate({ limit: 1 })) ids.push(call.call_id);
  assert.deepEqual(ids, ['c_1', 'c_2']);
  assert.equal(new URL(fetch.calls[1].url).searchParams.get('cursor'), 'abc');
});

test('calls.stats() calls /v1/calls/stats', async () => {
  const fetch = mockFetch({ body: { ...callsBody, data: { period: '30d' } } });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const stats = await client.calls.stats({ period: '30d', blockchain: 'eth' });
  assert.equal(stats.period, '30d');
  const url = new URL(fetch.calls[0].url);
  assert.equal(url.pathname, '/v1/calls/stats');
  assert.equal(url.searchParams.get('period'), '30d');
});

test('the call stream defaults to every chain and validates tiers', async () => {
  const sent = [];
  class FakeWS {
    constructor() {
      this.readyState = 1;
      queueMicrotask(() => this.onopen?.({}));
    }
    send(m) { sent.push(JSON.parse(m)); }
    close() {}
  }
  const rt = new CabalSpyRealtime('wss://x', 'k', { WebSocketImpl: FakeWS, pingInterval: 0, reconnect: false });
  await rt.connect();
  rt.subscribe({ stream: 'call', tiers: ['good'] });
  assert.deepEqual(sent.at(-1), { op: 'subscribe', stream: 'call', tiers: ['good'], blockchain: '*' });
  assert.throws(() => rt.subscribe({ stream: 'call', blockchain: 'base' }), (err) => err.parameter === 'blockchain');
  rt.close();
});

const txBody = (cursor) => ({
  success: true,
  data: { token: { mint: 'm' }, transactions: [{ tx_signature: cursor ?? 'last' }] },
  pagination: { limit: 1, has_more: Boolean(cursor), next_cursor: cursor },
  meta: { request_id: 'r1', cached: false, cache_age_seconds: 0, version: 'v1', timestamp: '' },
});

test('tokens.transactions() passes since and cursor', async () => {
  const fetch = mockFetch({ body: txBody(null) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  await client.tokens.transactions({ blockchain: 'solana', mint: 'm', since: '2026-11-04T00:00:00Z', limit: 50, cursor: 'c1' });
  const url = new URL(fetch.calls[0].url);
  assert.equal(url.pathname, '/v1/tokens/transactions');
  assert.equal(url.searchParams.get('since'), '2026-11-04T00:00:00Z');
  assert.equal(url.searchParams.get('cursor'), 'c1');
  assert.equal(url.searchParams.get('limit'), '50');
});

test('tokens.iterateTransactions() follows next_cursor', async () => {
  const fetch = mockFetch({ body: txBody('c2') }, { body: txBody(null) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const pages = [];
  for await (const page of client.tokens.iterateTransactions({ blockchain: 'solana', mint: 'm', limit: 1 })) pages.push(page);
  assert.equal(pages.length, 2);
  assert.equal(new URL(fetch.calls[1].url).searchParams.get('cursor'), 'c2');
});

test('tokens.holders() passes cursor', async () => {
  const fetch = mockFetch({ body: txBody(null) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  await client.tokens.holdersRaw({ blockchain: 'bnb', mint: 'm', limit: 10, cursor: 'h1' });
  const url = new URL(fetch.calls[0].url);
  assert.equal(url.pathname, '/v1/tokens/holders');
  assert.equal(url.searchParams.get('cursor'), 'h1');
});

const META = { request_id: 'r1', cached: false, cache_age_seconds: 0, version: 'v1', timestamp: '' };
const envelope = (data, pagination) => ({ success: true, data, ...(pagination ? { pagination } : {}), meta: META });
const W = 'AFzqFnDeployerWallet';

test('deployers.profile() calls /v1/deployers/profile', async () => {
  const fetch = mockFetch({ body: envelope({ wallet: W, quality: { tier: 'elite', confidence: 'high', reasons: [] } }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const p = await client.deployers.profile({ blockchain: 'solana', address: W });
  assert.equal(p.quality.tier, 'elite');
  const url = new URL(fetch.calls[0].url);
  assert.equal(url.pathname, '/v1/deployers/profile');
  assert.equal(url.searchParams.get('blockchain'), 'solana');
  assert.equal(url.searchParams.get('address'), W);
  assert.equal(fetch.calls[0].init.headers.Authorization, 'Bearer k');
});

test('deployers reject elysium and unknown filters before any request', () => {
  const fetch = mockFetch({ body: envelope({}) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  assert.throws(() => client.deployers.profile({ blockchain: 'elysium', address: W }), (err) => err.parameter === 'blockchain');
  assert.throws(() => client.deployers.tokensRaw({ blockchain: 'bnb', address: W, status: 'rugged' }), (err) => err.parameter === 'status');
  assert.throws(() => client.deployers.activity({ blockchain: 'base', address: W, types: ['dev_sell', 'nope'] }), (err) => err.parameter === 'types');
  assert.throws(() => client.deployers.leaderboard({ blockchain: 'eth', sort: 'pnl' }), (err) => err.parameter === 'sort');
  assert.throws(() => client.deployers.leaderboard({ blockchain: 'eth', tier: ['elite', 'legendary'] }), (err) => err.parameter === 'tier');
  assert.throws(() => client.deployers.feed({ blockchain: 'rh', min_tier: 'unrated' }), (err) => err.parameter === 'min_tier');
  assert.throws(() => client.tokens.deployer({ blockchain: 'elysium', mint: 'm' }), (err) => err.parameter === 'blockchain');
  assert.equal(fetch.calls.length, 0);
});

test('deployers.tokens() passes status, limit and cursor', async () => {
  const fetch = mockFetch({ body: envelope({ wallet: W, tokens: [{ mint: 't1' }] }, { limit: 20, has_more: false, next_cursor: null }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const res = await client.deployers.tokens({ blockchain: 'solana', address: W, status: 'migrated', limit: 20, cursor: 'c0' });
  assert.equal(res.tokens[0].mint, 't1');
  const url = new URL(fetch.calls[0].url);
  assert.equal(url.pathname, '/v1/deployers/tokens');
  assert.equal(url.searchParams.get('status'), 'migrated');
  assert.equal(url.searchParams.get('limit'), '20');
  assert.equal(url.searchParams.get('cursor'), 'c0');
});

test('deployers.iterateTokens() follows next_cursor and yields tokens', async () => {
  const fetch = mockFetch(
    { body: envelope({ tokens: [{ mint: 't1' }, { mint: 't2' }] }, { limit: 2, has_more: true, next_cursor: 'n1' }) },
    { body: envelope({ tokens: [{ mint: 't3' }] }, { limit: 2, has_more: false, next_cursor: null }) },
  );
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const mints = [];
  for await (const t of client.deployers.iterateTokens({ blockchain: 'bnb', address: W, limit: 2 })) mints.push(t.mint);
  assert.deepEqual(mints, ['t1', 't2', 't3']);
  assert.equal(new URL(fetch.calls[0].url).searchParams.get('cursor'), null);
  assert.equal(new URL(fetch.calls[1].url).searchParams.get('cursor'), 'n1');
});

test('deployers.activity() joins types into CSV', async () => {
  const fetch = mockFetch({ body: envelope({ wallet: W, events: [{ type: 'dev_sell' }], dev_trades_scope: { tokens_read: [], note: '' } }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const res = await client.deployers.activity({ blockchain: 'solana', address: W, types: ['dev_sell', 'dev_transfer_out'], mint: 'm', limit: 200 });
  assert.equal(res.events[0].type, 'dev_sell');
  const url = new URL(fetch.calls[0].url);
  assert.equal(url.pathname, '/v1/deployers/activity');
  assert.equal(url.searchParams.get('types'), 'dev_sell,dev_transfer_out');
  assert.equal(url.searchParams.get('mint'), 'm');
  assert.equal(url.searchParams.get('limit'), '200');
});

test('deployers.iterateActivity() follows next_cursor', async () => {
  const fetch = mockFetch(
    { body: envelope({ events: [{ type: 'launch' }] }, { limit: 1, has_more: true, next_cursor: 'a1' }) },
    { body: envelope({ events: [{ type: 'migration' }] }, { limit: 1, has_more: false, next_cursor: null }) },
  );
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const types = [];
  for await (const e of client.deployers.iterateActivity({ blockchain: 'eth', address: W, types: 'launch,migration' })) types.push(e.type);
  assert.deepEqual(types, ['launch', 'migration']);
  assert.equal(new URL(fetch.calls[1].url).searchParams.get('cursor'), 'a1');
  assert.equal(new URL(fetch.calls[1].url).searchParams.get('types'), 'launch,migration');
});

test('tokens.deployer() and deployers.forToken() call /v1/tokens/deployer', async () => {
  const body = envelope({ token: { mint: 'm' }, deployer: { wallet: W, tier: 'good' }, other_tokens: [] });
  const fetch = mockFetch({ body }, { body });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const a = await client.tokens.deployer({ blockchain: 'base', mint: 'm' });
  const b = await client.deployers.forToken({ blockchain: 'base', mint: 'm' });
  assert.equal(a.deployer.tier, 'good');
  assert.equal(b.deployer.wallet, W);
  for (const call of fetch.calls) {
    const url = new URL(call.url);
    assert.equal(url.pathname, '/v1/tokens/deployer');
    assert.equal(url.searchParams.get('blockchain'), 'base');
    assert.equal(url.searchParams.get('mint'), 'm');
  }
});

test('deployers.leaderboard() passes sort, period and tiers', async () => {
  const fetch = mockFetch({ body: envelope({ period: '7d', sort: 'bond_rate', leaderboard: [{ rank: 1, tier: 'elite' }] }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const res = await client.deployers.leaderboard({ blockchain: 'solana', sort: 'bond_rate', period: '7d', tier: ['elite', 'good'], limit: 10 });
  assert.equal(res.leaderboard[0].rank, 1);
  const url = new URL(fetch.calls[0].url);
  assert.equal(url.pathname, '/v1/deployers/leaderboard');
  assert.equal(url.searchParams.get('sort'), 'bond_rate');
  assert.equal(url.searchParams.get('period'), '7d');
  assert.equal(url.searchParams.get('tier'), 'elite,good');
  assert.equal(url.searchParams.get('limit'), '10');
});

test('deployers.feed() passes filters and iterateFeed() follows next_cursor', async () => {
  const fetch = mockFetch(
    { body: envelope({ events: [{ event: 'migration' }] }, { limit: 1, has_more: true, next_cursor: 'f1' }) },
    { body: envelope({ events: [{ event: 'launch' }] }, { limit: 1, has_more: false, next_cursor: null }) },
  );
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const events = [];
  for await (const e of client.deployers.iterateFeed({ blockchain: 'solana', event: 'all', min_tier: 'good', include_instant: true, limit: 1 })) {
    events.push(e.event);
  }
  assert.deepEqual(events, ['migration', 'launch']);
  const first = new URL(fetch.calls[0].url);
  assert.equal(first.pathname, '/v1/deployers/feed');
  assert.equal(first.searchParams.get('event'), 'all');
  assert.equal(first.searchParams.get('min_tier'), 'good');
  assert.equal(first.searchParams.get('include_instant'), 'true');
  assert.equal(new URL(fetch.calls[1].url).searchParams.get('cursor'), 'f1');
});

test('the deployer stream defaults to every chain, validates filters and dispatches events', async () => {
  const sent = [];
  let socket;
  class FakeWS {
    constructor() {
      socket = this;
      this.readyState = 1;
      queueMicrotask(() => this.onopen?.({}));
    }
    send(m) { sent.push(JSON.parse(m)); }
    close() {}
  }
  const rt = new CabalSpyRealtime('wss://x', 'k', { WebSocketImpl: FakeWS, pingInterval: 0, reconnect: false });
  const got = [];
  rt.on('migration', (msg) => got.push(msg));
  await rt.connect();

  rt.subscribe({ stream: 'deployer', events: ['migration'], min_tier: 'good' });
  assert.deepEqual(sent.at(-1), { op: 'subscribe', stream: 'deployer', events: ['migration'], min_tier: 'good', blockchain: '*' });
  rt.subscribe({ stream: 'deployer', blockchain: 'bnb', deployers: ['0xabc'], include_instant: true });
  assert.deepEqual(sent.at(-1), { op: 'subscribe', stream: 'deployer', blockchain: 'bnb', deployers: ['0xabc'], include_instant: true });

  assert.throws(() => rt.subscribe({ stream: 'deployer', blockchain: 'elysium' }), (err) => err.parameter === 'blockchain');
  assert.throws(() => rt.subscribe({ stream: 'deployer', events: ['rug'] }), (err) => err.parameter === 'events');
  assert.throws(() => rt.subscribe({ stream: 'deployer', min_tier: 'unrated' }), (err) => err.parameter === 'min_tier');
  const tooMany = Array.from({ length: 501 }, (_, i) => `w${i}`);
  assert.throws(() => rt.subscribe({ stream: 'deployer', deployers: tooMany }), (err) => err.parameter === 'deployers');

  socket.onmessage({
    data: JSON.stringify({
      success: true,
      channel: 'deployer.solana',
      event: 'migration',
      data: { blockchain: 'solana', currency: 'SOL', timestamp: '2026-12-15T12:43:42Z', token: { token_symbol: 'X' }, deployer: { tier: 'cold' }, tracked_wallets: null },
    }),
  });
  assert.equal(got.length, 1);
  assert.equal(got[0].data.deployer.tier, 'cold');

  rt.unsubscribe({ stream: 'deployer', events: ['migration'], min_tier: 'good' });
  assert.equal(sent.at(-1).op, 'unsubscribe');
  assert.equal(sent.at(-1).blockchain, '*');
  rt.close();
});

test('listSubscriptions replies arrive as ack, also per stream', async () => {
  const sent = [];
  let socket;
  class FakeWS {
    constructor() {
      socket = this;
      this.readyState = 1;
      queueMicrotask(() => this.onopen?.({}));
    }
    send(m) { sent.push(JSON.parse(m)); }
    close() {}
  }
  const rt = new CabalSpyRealtime('wss://x', 'k', { WebSocketImpl: FakeWS, pingInterval: 0, reconnect: false });
  const acks = [];
  rt.on('ack', (a) => acks.push(a));
  await rt.connect();

  rt.listSubscriptions();
  assert.deepEqual(sent.at(-1), { op: 'subscriptions' });
  rt.listSubscriptions('deployer');
  assert.deepEqual(sent.at(-1), { op: 'subscriptions', stream: 'deployer' });

  socket.onmessage({ data: JSON.stringify({ success: true, type: 'subscriptions', subscriptions: ['tx.solana.kol'], count: 1 }) });
  socket.onmessage({ data: JSON.stringify({ success: true, type: 'deployer_subscriptions', subscriptions: [{ channel: 'deployer.solana', min_tier: 'good' }] }) });
  assert.equal(acks.length, 2);
  assert.equal(acks[0].type, 'subscriptions');
  assert.equal(acks[1].subscriptions[0].channel, 'deployer.solana');
  rt.close();
});

// ── 0.8.0 ──────────────────────────────────────────────────────────────────

const query = (call) => Object.fromEntries(new URL(call.url).searchParams);
const path = (call) => new URL(call.url).pathname;

/** A connected realtime client on a fake socket. `sent` collects the messages, `receive` delivers one. */
async function fakeRealtime() {
  const sent = [];
  let socket;
  class FakeWS {
    constructor() {
      socket = this;
      this.readyState = 1;
      queueMicrotask(() => this.onopen?.({}));
    }
    send(m) { sent.push(JSON.parse(m)); }
    close() {}
  }
  const rt = new CabalSpyRealtime('wss://x', 'k', { WebSocketImpl: FakeWS, pingInterval: 0, reconnect: false });
  await rt.connect();
  return { rt, sent, receive: (msg) => socket.onmessage({ data: JSON.stringify(msg) }) };
}

test('chain and tier constants match the API', () => {
  assert.deepEqual([...MARKETCAP_CHAINS_REST], [...CHAINS]);
  assert.deepEqual([...MARKETCAP_CHAINS], [...CHAINS]);
  assert.deepEqual([...UNREALIZED_PNL_CHAINS_REST], ['solana']);
  assert.ok(CHAINS.includes('elysium'));
  assert.ok(!DEPLOYER_CHAINS.includes('elysium'));
  assert.ok(DEPLOYER_TIERS.includes('rugger'));
  assert.ok(!DEPLOYER_MIN_TIERS.includes('rugger'));
});

test('deployers.leaderboard() accepts the tier rugger', async () => {
  const fetch = mockFetch({ body: envelope({ leaderboard: [] }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  await client.deployers.leaderboard({ blockchain: 'base', tier: ['unrated', 'rugger'] });
  assert.equal(query(fetch.calls[0]).tier, 'unrated,rugger');
});

test('deployers.tokens() accepts every token status', async () => {
  const fetch = mockFetch({ body: envelope({ tokens: [] }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  for (const status of DEPLOYER_TOKEN_STATUSES) await client.deployers.tokens({ blockchain: 'base', address: W, status });
  assert.deepEqual(fetch.calls.map((c) => query(c).status), ['all', 'migrated', 'bonding', 'unconfirmed', 'unknown', 'no_curve', 'no_launchpad']);
});

test('deployers.iterateLeaderboard() follows next_cursor', async () => {
  const fetch = mockFetch(
    { body: envelope({ leaderboard: [{ rank: 1 }] }, { limit: 1, has_more: true, next_cursor: 'l1' }) },
    { body: envelope({ leaderboard: [{ rank: 2 }] }, { limit: 1, has_more: false, next_cursor: null }) },
  );
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const ranks = [];
  for await (const d of client.deployers.iterateLeaderboard({ blockchain: 'solana', limit: 1 })) ranks.push(d.rank);
  assert.deepEqual(ranks, [1, 2]);
  assert.equal(query(fetch.calls[1]).cursor, 'l1');
});

test('deployers.feed() passes the new filters and refuses stream-only events', async () => {
  const fetch = mockFetch({ body: envelope({ events: [] }, { limit: 20, has_more: false, next_cursor: null }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  await client.deployers.feed({
    blockchain: 'solana', event: 'migration', launchpad: 'pumpfun', min_kols: 3, min_ath_usd: 100000, from: '2026-12-20', to: '2026-12-21T10:00:00Z',
  });
  assert.deepEqual(query(fetch.calls[0]), {
    blockchain: 'solana', event: 'migration', launchpad: 'pumpfun', min_kols: '3', min_ath_usd: '100000', from: '2026-12-20', to: '2026-12-21T10:00:00Z',
  });
  assert.throws(() => client.deployers.feedRaw({ blockchain: 'solana', event: 'dev_sell' }), (err) => err.parameter === 'event');
  assert.equal(fetch.calls.length, 1);
});

test('deployers.iterateFeed() goes on after an empty page while has_more is true', async () => {
  const fetch = mockFetch(
    { body: envelope({ events: [] }, { limit: 20, has_more: true, next_cursor: 'e1' }) },
    { body: envelope({ events: [{ event: 'migration' }] }, { limit: 20, has_more: false, next_cursor: null }) },
  );
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const events = [];
  for await (const e of client.deployers.iterateFeed({ blockchain: 'solana', min_kols: 20 })) events.push(e.event);
  assert.deepEqual(events, ['migration']);
});

test('deployers.history() passes days or date', async () => {
  const fetch = mockFetch({ body: envelope({ wallet: W, current_tier: 'good', tier_changes: [], history: [] }) }, { body: envelope({ wallet: W, date: '2026-12-01', record: null }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  assert.equal((await client.deployers.history({ blockchain: 'solana', address: W, days: 90 })).current_tier, 'good');
  assert.equal((await client.deployers.history({ blockchain: 'solana', address: W, date: '2026-12-01' })).record, null);
  assert.equal(path(fetch.calls[0]), '/v1/deployers/history');
  assert.deepEqual(query(fetch.calls[0]), { blockchain: 'solana', address: W, days: '90' });
  assert.deepEqual(query(fetch.calls[1]), { blockchain: 'solana', address: W, date: '2026-12-01' });
});

test('deployers.linked() calls /v1/deployers/linked', async () => {
  const fetch = mockFetch({ body: envelope({ wallet: W, linked_count: 3, linked_deployers: [{ relation: 'same_funding_source' }] }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const res = await client.deployers.linked({ blockchain: 'bnb', address: W, limit: 50 });
  assert.equal(res.linked_deployers[0].relation, 'same_funding_source');
  assert.equal(path(fetch.calls[0]), '/v1/deployers/linked');
  assert.deepEqual(query(fetch.calls[0]), { blockchain: 'bnb', address: W, limit: '50' });
});

test('deployers.bestTokens() joins tiers and sends include_rugged', async () => {
  const fetch = mockFetch({ body: envelope({ tokens: [{ rank: 1 }] }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  await client.deployers.bestTokens({ blockchain: 'solana', period: '30d', tier: ['elite', 'rising'], sort: 'after_bond', include_rugged: false });
  assert.equal(path(fetch.calls[0]), '/v1/deployers/best-tokens');
  assert.deepEqual(query(fetch.calls[0]), { blockchain: 'solana', period: '30d', tier: 'elite,rising', sort: 'after_bond', include_rugged: 'false' });
  await client.deployers.bestTokens({ blockchain: 'solana', tier: 'all' });
  assert.equal(query(fetch.calls[1]).tier, 'all');
});

test('deployers.stats() accepts 24h', async () => {
  const fetch = mockFetch({ body: envelope({ launches: 10, period: '24h' }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  assert.equal((await client.deployers.stats({ blockchain: 'eth', period: '24h' })).launches, 10);
  assert.equal(path(fetch.calls[0]), '/v1/deployers/stats');
  assert.deepEqual(query(fetch.calls[0]), { blockchain: 'eth', period: '24h' });
});

test('tokens.almostBonded() passes every filter', async () => {
  const fetch = mockFetch({ body: envelope({ count: 1, tokens: [{ mint: 'm', progress_pct: 91 }] }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const res = await client.tokens.almostBonded({
    blockchain: 'solana', min_progress: 85, max_progress: 95, min_tier: 'good', sort: 'eta', include_stalled: false,
    min_velocity: 0.5, max_age_minutes: 60, launchpad: ['pumpfun', 'meteora-dbc'], limit: 10,
  });
  assert.equal(res.tokens[0].progress_pct, 91);
  assert.equal(path(fetch.calls[0]), '/v1/tokens/almost-bonded');
  assert.deepEqual(query(fetch.calls[0]), {
    blockchain: 'solana', min_progress: '85', max_progress: '95', min_tier: 'good', sort: 'eta', include_stalled: 'false',
    min_velocity: '0.5', max_age_minutes: '60', launchpad: 'pumpfun,meteora-dbc', limit: '10',
  });
});

test('the new methods reject chains and values the API does not have', () => {
  const fetch = mockFetch({ body: envelope({}) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  for (const name of ['history', 'linked', 'bestTokens', 'stats']) {
    assert.throws(() => client.deployers[name]({ blockchain: 'elysium', address: W }), (err) => err.parameter === 'blockchain', name);
  }
  for (const blockchain of ['base', 'eth', 'elysium']) {
    assert.throws(() => client.tokens.almostBonded({ blockchain }), (err) => err.parameter === 'blockchain', blockchain);
  }
  assert.throws(() => client.deployers.stats({ blockchain: 'eth', period: '90d' }), (err) => err.parameter === 'period');
  assert.throws(() => client.deployers.bestTokens({ blockchain: 'eth', tier: 'cold' }), (err) => err.parameter === 'tier');
  assert.throws(() => client.deployers.bestTokens({ blockchain: 'eth', sort: 'pnl' }), (err) => err.parameter === 'sort');
  assert.throws(() => client.tokens.almostBonded({ blockchain: 'bnb', sort: 'ath' }), (err) => err.parameter === 'sort');
  assert.equal(fetch.calls.length, 0);
});

test('wallets.history() checks the optional type against the chain', async () => {
  const fetch = mockFetch({ body: envelope({ trades: [] }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  await client.wallets.history({ blockchain: 'elysium', address: W, type: 'smart' });
  assert.equal(query(fetch.calls[0]).type, 'smart');
  assert.throws(() => client.wallets.history({ blockchain: 'elysium', address: W, type: 'whale' }), (err) => err.parameter === 'type');
});

test('credits charged come from the response header', async () => {
  const fetch = mockFetch({ body: envelope({}), headers: { 'X-Credits-Charged': '0' } }, { body: envelope({}) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  assert.equal((await client.getRaw('/x')).creditsCharged, 0);
  assert.equal(client.lastCreditsCharged, 0);
  assert.equal((await client.getRaw('/x')).creditsCharged, null);
  assert.equal(client.lastCreditsCharged, null);
});

const HOOK = { id: 'wh_1', url: 'https://yourapp.com/hook', status: 'active', events: ['migration'], chains: ['solana'], min_tier: 'all', deployers: [] };

test('webhooks: the seven operations use the right method, path and body', async () => {
  const fetch = mockFetch(
    { status: 201, body: envelope({ ...HOOK, secret: 'whsec_a' }) },
    { body: envelope({ webhooks: [HOOK], limit: 10 }) },
    { body: envelope({ ...HOOK, recent_deliveries: [] }) },
    { body: envelope({ ...HOOK, status: 'paused' }) },
    { body: envelope({ delivered: true, status: 200, payload: { test: true } }) },
    { body: envelope({ ...HOOK, secret: 'whsec_b' }) },
    { body: envelope({ id: 'wh_1', deleted: true }) },
  );
  const { webhooks } = new CabalSpy({ apiKey: 'k', fetch });
  const created = await webhooks.create({ url: HOOK.url, events: ['migration', 'rug'], chains: ['solana', 'rh'], min_tier: 'good', deployers: [W], label: 'Bot' });
  assert.equal(created.secret, 'whsec_a');
  assert.deepEqual(await webhooks.list(), [HOOK]);
  assert.deepEqual((await webhooks.get('wh_1')).recent_deliveries, []);
  assert.equal((await webhooks.update('wh_1', { status: 'paused' })).status, 'paused');
  assert.equal((await webhooks.test('wh_1')).payload.test, true);
  assert.equal((await webhooks.rotateSecret('wh_1')).secret, 'whsec_b');
  assert.equal((await webhooks.delete('wh_1')).deleted, true);

  assert.deepEqual(fetch.calls.map((c) => `${c.init.method} ${path(c)}`), [
    'POST /v1/webhooks',
    'GET /v1/webhooks',
    'GET /v1/webhooks/wh_1',
    'PATCH /v1/webhooks/wh_1',
    'POST /v1/webhooks/wh_1/test',
    'POST /v1/webhooks/wh_1/rotate-secret',
    'DELETE /v1/webhooks/wh_1',
  ]);
  assert.deepEqual(JSON.parse(fetch.calls[0].init.body), {
    url: HOOK.url, events: ['migration', 'rug'], chains: ['solana', 'rh'], min_tier: 'good', deployers: [W], label: 'Bot',
  });
  assert.deepEqual(JSON.parse(fetch.calls[3].init.body), { status: 'paused' });
  assert.equal(fetch.calls[6].init.body, undefined);
});

test('webhooks check their input before any request', () => {
  const fetch = mockFetch({ body: envelope({}) });
  const { webhooks } = new CabalSpy({ apiKey: 'k', fetch });
  const url = HOOK.url;
  assert.throws(() => webhooks.create({}), (err) => err.parameter === 'url');
  assert.throws(() => webhooks.create({ url, events: ['dev_sell'] }), (err) => err.parameter === 'events');
  assert.throws(() => webhooks.create({ url, chains: ['elysium'] }), (err) => err.parameter === 'chains');
  assert.throws(() => webhooks.create({ url, min_tier: 'best' }), (err) => err.parameter === 'min_tier');
  assert.throws(() => webhooks.create({ url, deployers: Array(501).fill(W) }), (err) => err.parameter === 'deployers');
  assert.throws(() => webhooks.update('wh_1', { status: 'disabled' }), (err) => err.parameter === 'status');
  assert.throws(() => webhooks.delete(''), (err) => err.parameter === 'id');
  assert.equal(fetch.calls.length, 0);
});

test('webhooks.create(), test() and delete() are not repeated after a timeout or a server error', async () => {
  let calls = 0;
  const offline = new CabalSpy({ apiKey: 'k', maxRetries: 2, fetch: async () => { calls += 1; throw new Error('socket hang up'); } });
  await assert.rejects(offline.webhooks.create({ url: HOOK.url }), ConnectionError);
  await assert.rejects(offline.webhooks.test('wh_1'), ConnectionError);
  await assert.rejects(offline.webhooks.delete('wh_1'), ConnectionError);
  assert.equal(calls, 3);

  const down = mockFetch({ status: 503, body: { success: false, error: { code: 'service_unavailable', message: 'down' } } });
  await assert.rejects(new CabalSpy({ apiKey: 'k', maxRetries: 2, fetch: down }).webhooks.create({ url: HOOK.url }), (err) => err.status === 503);
  assert.equal(down.calls.length, 1);

  const limited = mockFetch(
    { status: 429, headers: { 'Retry-After': '0' }, body: { success: false, error: { code: 'rate_limit_exceeded', message: 'slow' } } },
    { status: 201, body: envelope({ ...HOOK, secret: 'whsec_a' }) },
  );
  assert.equal((await new CabalSpy({ apiKey: 'k', fetch: limited }).webhooks.create({ url: HOOK.url })).id, 'wh_1');
  assert.equal(limited.calls.length, 2);
});

test('webhook errors keep the code of the API', async () => {
  const error = (status, code) => ({ status, body: { success: false, error: { code, message: code } } });
  const fetch = mockFetch(error(404, 'webhook_not_found'), error(409, 'webhook_limit_reached'));
  const { webhooks } = new CabalSpy({ apiKey: 'k', fetch });
  await assert.rejects(webhooks.get('wh_x'), (err) => err instanceof NotFoundError && err.code === 'webhook_not_found');
  await assert.rejects(webhooks.create({ url: HOOK.url }), (err) => err.status === 409 && err.code === 'webhook_limit_reached');
});

const SECRET = 'whsec_test_secret';
const EVENT = { id: 'evt_1', event: 'migration', created_at: '2026-12-23T10:06:17Z', test: false, data: { blockchain: 'solana', token: { token_name: 'Größe 🐋' }, deployer: { tier: 'good' } } };
/** Signs like the documentation describes it, with node:crypto instead of the SDK. */
const signed = (payload, { secret = SECRET, at = Math.floor(Date.now() / 1000) } = {}) => ({
  'x-cabalspy-timestamp': String(at),
  'x-cabalspy-signature': `sha256=${createHmac('sha256', secret).update(`${at}.${payload}`).digest('hex')}`,
});

test('verifyWebhookSignature() returns the event for text, bytes and every kind of headers', async () => {
  const payload = JSON.stringify(EVENT);
  const headers = signed(payload);
  const bytes = new TextEncoder().encode(payload);
  assert.deepEqual(await verifyWebhookSignature({ payload, headers, secret: SECRET }), EVENT);
  assert.deepEqual(await verifyWebhookSignature({ payload: Buffer.from(payload), headers: new Headers(headers), secret: SECRET }), EVENT);
  assert.deepEqual(await verifyWebhookSignature({ payload: bytes.buffer, headers, secret: SECRET }), EVENT);
  const upper = { 'X-CabalSpy-Timestamp': headers['x-cabalspy-timestamp'], 'X-CabalSpy-Signature': [headers['x-cabalspy-signature']] };
  assert.deepEqual(await verifyWebhookSignature({ payload, headers: upper, secret: SECRET }), EVENT);
});

test('verifyWebhookSignature() refuses changed, foreign, old and incomplete calls', async () => {
  const payload = JSON.stringify(EVENT);
  const now = Math.floor(Date.now() / 1000);
  const refuse = (options, code) =>
    assert.rejects(verifyWebhookSignature({ payload, headers: signed(payload), secret: SECRET, ...options }), (err) => {
      assert.ok(err instanceof WebhookVerificationError);
      assert.equal(err.code, code);
      return true;
    });
  await refuse({ payload: payload.replace('good', 'elite') }, 'invalid_signature');
  await refuse({ secret: 'whsec_other' }, 'invalid_signature');
  await refuse({ headers: { ...signed(payload), 'x-cabalspy-timestamp': String(now - 10) } }, 'invalid_signature');
  await refuse({ headers: { ...signed(payload), 'x-cabalspy-signature': 'sha256=abc' } }, 'invalid_signature');
  await refuse({ headers: signed(payload, { at: now - 400 }) }, 'timestamp_out_of_range');
  await refuse({ headers: signed(payload, { at: now + 400 }) }, 'timestamp_out_of_range');
  await refuse({ toleranceSeconds: NaN }, 'timestamp_out_of_range');
  await refuse({ headers: { ...signed(payload), 'x-cabalspy-timestamp': 'soon' } }, 'invalid_timestamp');
  await refuse({ headers: {} }, 'missing_headers');
  await refuse({ secret: '' }, 'missing_secret');
  await refuse({ payload: 'not json', headers: signed('not json') }, 'invalid_payload');
  const old = { payload, headers: signed(payload, { at: now - 400 }), secret: SECRET, toleranceSeconds: 600 };
  assert.equal((await verifyWebhookSignature(old)).id, 'evt_1');
});

test('the deployer stream takes dev trades, mints and min_value_usd', async () => {
  const { rt, sent, receive } = await fakeRealtime();
  const sub = { stream: 'deployer', blockchain: 'solana', events: ['dev_buy', 'dev_sell'], mints: ['m1'], min_value_usd: 100 };
  rt.subscribe(sub);
  assert.deepEqual(sent.at(-1), { op: 'subscribe', ...sub });
  assert.throws(() => rt.subscribe({ stream: 'deployer', mints: Array(501).fill('m') }), (err) => err.parameter === 'mints');
  assert.throws(() => rt.subscribe({ stream: 'deployer', min_value_usd: -1 }), (err) => err.parameter === 'min_value_usd');

  const got = [];
  rt.on('dev_sell', (msg) => got.push(msg));
  receive({ success: true, channel: 'deployer.solana', event: 'dev_sell', data: { trade: { value_usd: 194 }, holding: { sold_all: false } } });
  assert.equal(got[0].data.trade.value_usd, 194);
  rt.close();
});

test('the holder and signal streams take their new options, also on elysium', async () => {
  const { rt, sent } = await fakeRealtime();
  const holder = { stream: 'holder', blockchain: 'elysium', token: '0xabc', mode: 'full', mc_interval: 5 };
  rt.subscribe(holder);
  assert.deepEqual(sent.at(-1), { op: 'subscribe', ...holder });
  assert.throws(() => rt.subscribe({ ...holder, mc_interval: 31 }), (err) => err.parameter === 'mc_interval');
  assert.throws(() => rt.subscribe({ ...holder, mode: 'fast' }), (err) => err.parameter === 'mode');
  assert.throws(() => rt.subscribe({ stream: 'bundle', mc_interval: 0 }), (err) => err.parameter === 'mc_interval');

  const signal = { stream: 'signal', blockchain: 'elysium', kol: { entry_at: [3] }, min_token_age: 1, max_token_age: 48 };
  rt.subscribe(signal);
  assert.deepEqual(sent.at(-1), { op: 'subscribe', ...signal });
  rt.close();
});

test('channel subscriptions come back after a reconnect, ended ones do not', async () => {
  const sockets = [];
  class FakeWS {
    constructor() { this.readyState = 0; this.sent = []; sockets.push(this); setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 0); }
    send(data) { this.sent.push(JSON.parse(data)); }
    close() { this.readyState = 3; }
  }
  const rt = new CabalSpyRealtime('wss://x', 'k', { WebSocketImpl: FakeWS, pingInterval: 0, reconnectDelay: 1 });
  await rt.connect();
  rt.subscribe({ stream: 'tx', blockchain: 'solana', type: 'kol', token: '*' });
  rt.subscribeChannel('tx.solana.smart.*');
  rt.subscribeChannel('tx.bnb.kol.*');
  rt.subscribeChannel('tx.base.kol.*');
  rt.unsubscribeChannel('tx.bnb.kol.*');
  rt.unsubscribe({ stream: 'tx', blockchain: 'base', type: 'kol', token: '*' });
  sockets[0].readyState = 3;
  sockets[0].onclose({ code: 1001 });
  for (let i = 0; i < 100 && !sockets[1]?.sent.length; i++) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(sockets[1].sent, [
    { op: 'subscribe', stream: 'tx', blockchain: 'solana', type: 'kol', token: '*' },
    { op: 'subscribe', channel: 'tx.solana.smart.*' },
  ]);
  rt.close();
});

// ── 0.9.0 ──────────────────────────────────────────────────────────────────

test('sniper GET methods call the right path with every parameter', async () => {
  const fetch = mockFetch({ body: envelope({}) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const page = { limit: 10, cursor: 'c1' };
  const cases = [
    [client.snipers.leaderboard.bind(client.snipers), '/v1/snipers/leaderboard', {
      blockchain: 'solana', period: '7d', sort: 'net_pnl', min_snipes: 20, min_win_rate: 50, min_pnl_usd: 100, min_volume_usd: 1000,
      max_median_hold_seconds: 60, launchpad: 'pumpfun', exclude_kol: true, ...page,
    }],
    [client.snipers.profile.bind(client.snipers), '/v1/snipers/profile', { blockchain: 'bnb', address: W, period: 'all' }],
    [client.snipers.snipes.bind(client.snipers), '/v1/snipers/snipes', {
      blockchain: 'solana', address: W, period: '1d', status: 'sold_all', class: 'block_0', launchpad: 'pumpfun', deployer: 'D',
      min_invested_usd: 50, sort: 'hold', include: 'trades', ...page,
    }],
    [client.snipers.activity.bind(client.snipers), '/v1/snipers/activity', {
      blockchain: 'rh', address: W, mint: 'm', deployer: 'D', type: 'sniper_exit', min_value_usd: 5, since: '2026-12-30', until: 1767139200000,
      confirmed_only: true, ...page,
    }],
    [client.snipers.calendar.bind(client.snipers), '/v1/snipers/calendar', { blockchain: 'eth', address: W, from: '2026-12-29', to: '2026-12-31' }],
    [client.snipers.linked.bind(client.snipers), '/v1/snipers/linked', { blockchain: 'base', address: W, ...page }],
    [client.snipers.stats.bind(client.snipers), '/v1/snipers/stats', { blockchain: 'solana', period: '30d' }],
    [client.tokens.snipers.bind(client.tokens), '/v1/tokens/snipers', {
      blockchain: 'solana', mint: 'm', status: 'holding', class: 'under_1s', sort: 'pnl', confirmed_only: true, include: 'trades', ...page,
    }],
    [client.tokens.firstBuyers.bind(client.tokens), '/v1/tokens/first-buyers', {
      blockchain: 'solana', mint: 'm', role: 'same_block_group', status: 'unknown', ...page,
    }],
    [client.tokens.sniperChart.bind(client.tokens), '/v1/tokens/snipers/chart', { blockchain: 'solana', mint: 'm', interval: '1m' }],
    [client.deployers.snipers.bind(client.deployers), '/v1/deployers/snipers', { blockchain: 'solana', address: 'D', ...page }],
  ];
  for (const [call, url, params] of cases) {
    await call(params);
    assert.equal(path(fetch.calls.at(-1)), url);
    assert.deepEqual(query(fetch.calls.at(-1)), Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), url);
  }
});

test('tokens.snipersBatch() and wallets.classify() post their lists', async () => {
  const fetch = mockFetch({ body: envelope({ tokens: [{ mint: 'm', found: false, summary: null }] }) }, { body: envelope({ wallets: [{ is_sniper: true }] }) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  assert.equal((await client.tokens.snipersBatch({ blockchain: 'solana', mints: ['m'] })).tokens[0].found, false);
  assert.equal((await client.wallets.classify({ blockchain: 'bnb', addresses: [W] })).wallets[0].is_sniper, true);
  assert.deepEqual(fetch.calls.map((c) => `${c.init.method} ${path(c)}`), ['POST /v1/tokens/snipers/batch', 'POST /v1/wallets/classify']);
  assert.deepEqual(JSON.parse(fetch.calls[0].init.body), { blockchain: 'solana', mints: ['m'] });
  assert.deepEqual(JSON.parse(fetch.calls[1].init.body), { blockchain: 'bnb', addresses: [W] });
});

test('sniper methods reject wrong chains, choices and list sizes before any request', () => {
  const fetch = mockFetch({ body: envelope({}) });
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const parameter = (name) => (err) => err.code !== undefined && err.parameter === name;
  assert.ok(!SNIPER_CHAINS.includes('elysium'));
  for (const name of ['leaderboard', 'profile', 'snipes', 'activity', 'calendar', 'linked', 'stats', 'iterateSnipes']) {
    assert.throws(() => client.snipers[name]({ blockchain: 'elysium', address: W }), parameter('blockchain'), name);
  }
  for (const name of ['snipers', 'firstBuyers', 'sniperChart']) {
    assert.throws(() => client.tokens[name]({ blockchain: 'elysium', mint: 'm' }), parameter('blockchain'), name);
  }
  assert.throws(() => client.deployers.snipers({ blockchain: 'elysium', address: W }), parameter('blockchain'));
  assert.throws(() => client.snipers.leaderboard({ blockchain: 'solana', period: '6h' }), parameter('period'));
  assert.throws(() => client.snipers.leaderboard({ blockchain: 'solana', sort: 'pnl' }), parameter('sort'));
  assert.throws(() => client.snipers.snipes({ blockchain: 'solana', address: W, class: 'under_5s' }), parameter('class'));
  assert.throws(() => client.snipers.activity({ blockchain: 'solana', type: 'launch' }), parameter('type'));
  assert.throws(() => client.tokens.firstBuyers({ blockchain: 'solana', mint: 'm', role: 'kol' }), parameter('role'));
  assert.throws(() => client.tokens.sniperChart({ blockchain: 'solana', mint: 'm', interval: '2m' }), parameter('interval'));
  assert.throws(() => client.tokens.snipersBatch({ blockchain: 'solana', mints: [] }), parameter('mints'));
  assert.throws(() => client.tokens.snipersBatch({ blockchain: 'solana', mints: Array(51).fill('m') }), parameter('mints'));
  assert.throws(() => client.wallets.classify({ blockchain: 'solana', addresses: Array(101).fill(W) }), parameter('addresses'));
  assert.equal(fetch.calls.length, 0);
});

test('snipers.iterateSnipes() follows next_cursor and an unknown wallet is a NotFoundError', async () => {
  const fetch = mockFetch(
    { body: envelope({ snipes: [{ token: { mint: 'a' } }] }, { limit: 1, has_more: true, next_cursor: 's1' }) },
    { body: envelope({ snipes: [{ token: { mint: 'b' } }] }, { limit: 1, has_more: false, next_cursor: null }) },
    { status: 404, body: { success: false, error: { code: 'sniper_not_found', message: 'not seen' } } },
  );
  const client = new CabalSpy({ apiKey: 'k', fetch });
  const mints = [];
  for await (const s of client.snipers.iterateSnipes({ blockchain: 'solana', address: W, limit: 1 })) mints.push(s.token.mint);
  assert.deepEqual(mints, ['a', 'b']);
  assert.equal(query(fetch.calls[1]).cursor, 's1');
  await assert.rejects(client.snipers.profile({ blockchain: 'solana', address: W }), (err) => err instanceof NotFoundError && err.code === 'sniper_not_found');
});

test('the sniper stream takes its filters, defaults to every chain and replaces a subscription', async () => {
  const { rt, sent, receive } = await fakeRealtime();
  const sub = {
    stream: 'sniper', blockchain: 'solana', events: ['snipe', 'sniper_exit'], wallets: [W], mints: ['m'], deployers: ['D'],
    confirmed_only: true, min_value_usd: 100, max_entry_seconds: 1, min_win_rate: 50,
  };
  rt.subscribe(sub);
  assert.deepEqual(sent.at(-1), { op: 'subscribe', ...sub });
  rt.subscribe({ stream: 'sniper', events: ['snipe'] });
  assert.deepEqual(sent.at(-1), { op: 'subscribe', stream: 'sniper', events: ['snipe'], blockchain: '*' });
  rt.unsubscribe({ stream: 'sniper' });
  assert.deepEqual(sent.at(-1), { op: 'unsubscribe', stream: 'sniper', blockchain: '*' });
  rt.listSubscriptions('sniper');
  assert.deepEqual(sent.at(-1), { op: 'subscriptions', stream: 'sniper' });

  const bad = { blockchain: 'elysium', events: ['launch'], wallets: Array(501).fill(W), mints: [], min_value_usd: -1, max_entry_seconds: NaN, min_win_rate: 101 };
  for (const [name, value] of Object.entries(bad)) {
    assert.throws(() => rt.subscribe({ stream: 'sniper', [name]: value }), (err) => err.parameter === name, name);
  }

  const got = [];
  rt.on('sniper_exit', (msg) => got.push(msg.data.pnl.realized_usd));
  receive({ success: true, channel: 'sniper.solana', event: 'sniper_exit', data: { wallet: W, exit_type: 'sold_all', pnl: { realized_usd: -8.24 } } });
  assert.deepEqual(got, [-8.24]);
  rt.close();
});

test('sniper webhooks need one address and refuse deployer fields', async () => {
  const fetch = mockFetch({ status: 201, body: envelope({ id: 'wh_2', type: 'sniper', address: W, secret: 'whsec_c' }) });
  const { webhooks } = new CabalSpy({ apiKey: 'k', fetch });
  const url = HOOK.url;
  const created = await webhooks.create({ type: 'sniper', url, address: W, events: ['snipe', 'sniper_exit'], chains: ['solana'], label: 'Bot' });
  assert.equal(created.address, W);
  assert.deepEqual(JSON.parse(fetch.calls[0].init.body), { type: 'sniper', url, address: W, events: ['snipe', 'sniper_exit'], chains: ['solana'], label: 'Bot' });
  await webhooks.update('wh_2', { address: 'other', events: ['sniper_sell'] });
  assert.deepEqual(JSON.parse(fetch.calls[1].init.body), { address: 'other', events: ['sniper_sell'] });

  assert.throws(() => webhooks.create({ type: 'sniper', url }), (err) => err.parameter === 'address');
  assert.throws(() => webhooks.create({ type: 'sniper', url, address: W, events: ['rug'] }), (err) => err.parameter === 'events');
  assert.throws(() => webhooks.create({ type: 'sniper', url, address: W, min_tier: 'good' }), (err) => err.parameter === 'min_tier');
  assert.throws(() => webhooks.create({ url, address: W }), (err) => err.parameter === 'address');
  assert.throws(() => webhooks.create({ url, events: ['snipe'] }), (err) => err.parameter === 'events');
  assert.throws(() => webhooks.create({ type: 'kol', url }), (err) => err.parameter === 'type');
  assert.equal(fetch.calls.length, 2);
});

test('verifyWebhookSignature() returns sniper events', async () => {
  const payload = JSON.stringify({ id: 'evt_2', event: 'sniper_exit', created_at: '2026-12-31T18:18:27Z', test: false, data: { wallet: W, exit_type: 'sold_all' } });
  const event = await verifyWebhookSignature({ payload, headers: signed(payload), secret: SECRET });
  assert.equal(event.event, 'sniper_exit');
  assert.equal(event.data.wallet, W);
});

test('movements() sends the category to all three routes and returns the moves', async () => {
  const move = { tx_signature: 's', category: 'swap', subcategory: 'token_token' };
  const urls = [];
  const fetch = async (url) => {
    urls.push(new URL(String(url)));
    const last = urls.at(-1).searchParams.has('cursor');
    return new Response(JSON.stringify({ success: true, data: { movements: [move] }, pagination: { limit: 1, total: null, has_more: !last, next_cursor: last ? null : 'c' }, meta: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const c = new CabalSpy({ apiKey: 'k', fetch });
  const r = await c.wallets.movements({ blockchain: 'solana', address: 'w', category: ['swap', 'transfer'] });
  assert.deepEqual(r.movements, [move]);
  await c.tokens.movements({ blockchain: 'bnb', mint: 'm', category: 'transfer' });
  await c.transactions.movements({ blockchain: 'base', type: 'smart', category: 'liquidity' });
  await c.transactions.movements({ blockchain: 'base', type: 'smart', category: 'other', minutes: 5 });
  assert.deepEqual(urls.map((u) => u.pathname), ['/v1/wallets/history', '/v1/tokens/transactions', '/v1/transactions/latest', '/v1/transactions/timerange']);
  assert.deepEqual(urls.map((u) => u.searchParams.get('category')), ['swap,transfer', 'transfer', 'liquidity', 'other']);
  let pages = 0;
  for await (const page of c.wallets.iterateMovements({ blockchain: 'solana', address: 'w', category: 'swap' })) pages += page.data.movements.length;
  assert.equal(pages, 2);
  const before = urls.length;
  for (const bad of [{ category: 'trade' }, { category: [] }, { category: 'swap', type: 'whale' }]) {
    await assert.rejects(async () => c.transactions.movements({ blockchain: 'solana', type: 'kol', ...bad }));
  }
  assert.equal(urls.length, before);
});

test('activity subscriptions of different categories are kept apart', () => {
  const rt = new CabalSpyRealtime('wss://x', 'k', { pingInterval: 0, reconnect: false });
  const base = { stream: 'activity', blockchain: 'solana', type: 'kol' };
  rt.subscribe({ ...base, category: 'swap' });
  rt.subscribe({ ...base, category: 'transfer' });
  assert.equal(rt.subs.size, 2);
  rt.unsubscribe({ ...base, category: 'swap' });
  assert.deepEqual([...rt.subs.values()].map((s) => s.category), ['transfer']);
  rt.subscribeChannel('activity.solana.kol.swap');
  rt.unsubscribe({ ...base, category: 'swap' });
  assert.equal(rt.channels.size, 0);
  for (const bad of [{ type: 'whale' }, { category: 'trade' }, { blockchain: undefined }]) {
    assert.throws(() => rt.subscribe({ ...base, ...bad }));
  }
});
