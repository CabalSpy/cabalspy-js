// Offline tests against the built package (run `npm run build` first).
// fetch is mocked throughout; nothing touches the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CabalSpy,
  CabalSpyRealtime,
  CabalSpyError,
  RateLimitError,
  DemoLimitError,
  DEMO_API_KEY,
  DEMO_UPGRADE,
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
