/**
 * CabalSpy SDK — multichain KOL, smart money, whale and token deployer tracking.
 *
 * Covers the full v1 REST API and the realtime gateway.
 * Chains: solana, bnb, base, eth, rh (Robinhood Chain), elysium (Hyperliquid L2).
 *
 * Auth: Authorization: Bearer <API_KEY> (or ?api_key=).
 * Every authenticated request costs 10 credits.
 *
 * No key yet? CabalSpy.demo() uses the public demo key: 20 requests per IP per
 * day, data 15 minutes delayed, at most 5 rows per list.
 */

// ═══════════════════════════════════════════════════════════════════════════
//  CHAINS AND TYPES
// ═══════════════════════════════════════════════════════════════════════════

export const CHAINS = ['solana', 'bnb', 'base', 'eth', 'rh', 'elysium'] as const;
export type Chain = (typeof CHAINS)[number];

/** Wallet types per chain. Mirrors CHAIN_REGISTRY.wallet_types on the server. */
export interface WalletTypesByChain {
  solana: 'kol' | 'smart' | 'whale';
  bnb: 'kol' | 'smart';
  base: 'kol' | 'smart';
  eth: 'kol' | 'smart';
  rh: 'kol' | 'smart';
  elysium: 'kol' | 'smart';
}

/** The wallet types a given chain actually supports, enforced at compile time. */
export type WalletTypeFor<C extends Chain> = WalletTypesByChain[C];
export type WalletType = WalletTypesByChain[Chain];

export type Period = '6h' | '1d' | '7d' | '30d';
export type Currency = 'SOL' | 'BNB' | 'ETH' | 'HYPE';

export const WALLET_TYPES_BY_CHAIN: Record<Chain, readonly WalletType[]> = {
  solana: ['kol', 'smart', 'whale'],
  bnb: ['kol', 'smart'],
  base: ['kol', 'smart'],
  eth: ['kol', 'smart'],
  rh: ['kol', 'smart'],
  elysium: ['kol', 'smart'],
};

export const CURRENCY_BY_CHAIN: Record<Chain, Currency> = {
  solana: 'SOL',
  bnb: 'BNB',
  base: 'ETH',
  eth: 'ETH',
  rh: 'ETH',
  elysium: 'HYPE',
};

/**
 * Chains for which the REST API returns market cap, price and unrealized PNL.
 * On every other chain those REST fields come back null.
 *
 * The websocket gateway is different: it computes market cap for all chains
 * through its own price service, so `position_update`, `holder_update` and
 * `signal` events carry populated market cap and unrealized PNL on bnb, base,
 * eth and rh as well. Same field names, different availability per surface.
 */
export const MARKETCAP_CHAINS_REST: readonly Chain[] = ['solana'];

/** @deprecated Renamed to MARKETCAP_CHAINS_REST — the rule is REST-only. */
export const MARKETCAP_CHAINS: readonly Chain[] = ['solana'];

export function walletTypeIsValid(chain: Chain, type: string): boolean {
  return (WALLET_TYPES_BY_CHAIN[chain] as readonly string[]).includes(type);
}

// ═══════════════════════════════════════════════════════════════════════════
//  RESPONSE ENVELOPE
// ═══════════════════════════════════════════════════════════════════════════

export interface ResponseMeta {
  request_id: string;
  cached: boolean;
  cache_age_seconds: number;
  version: string;
  timestamp: string;
}

export interface Pagination {
  limit: number;
  total: number;
  has_more: boolean;
  next_cursor: string | null;
}

/** Shape of every successful API response. */
export interface ApiResponse<T> {
  success: true;
  data: T;
  pagination?: Pagination;
  meta: ResponseMeta;
  /** Present only on responses served with the public demo key. */
  demo?: DemoInfo;
}

// ═══════════════════════════════════════════════════════════════════════════
//  DEMO
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Public demo key. Works like a normal key on the REST API and the gateway,
 * with limits: 20 requests per IP per UTC day shared between REST and
 * WebSocket, data delayed by 15 minutes, at most 5 rows per list and no
 * pagination. Use CabalSpy.demo() rather than passing it by hand.
 */
export const DEMO_API_KEY = 'demo';

/** Where to go once the demo is not enough. */
export interface DemoUpgradeLinks {
  /** Free test key, 1,000 real-time requests per month. */
  test_key: string;
  /** Pay per call with x402, no account. See the cabalspy-x402 package. */
  pay_per_call: string;
  docs: string;
}

export const DEMO_UPGRADE: DemoUpgradeLinks = {
  test_key: 'https://apidashboard.cabalspy.xyz/',
  pay_per_call: 'https://www.cabalspy.xyz/x402/',
  docs: 'https://docs.cabalspy.xyz',
};

/** Top-level `demo` block on every response served with the demo key. */
export interface DemoInfo {
  notice: string;
  /** Requests left today for this IP. */
  remaining_today: number;
  upgrade: DemoUpgradeLinks;
}

export interface RateLimitInfo {
  limit: number | null;
  remaining: number | null;
  /** Unix seconds at which the current minute window resets. */
  reset: number | null;
}

/** Response body plus the metadata carried in HTTP headers. */
export interface Envelope<T> extends ApiResponse<T> {
  rateLimit: RateLimitInfo;
  status: number;
}

// ═══════════════════════════════════════════════════════════════════════════
//  ERRORS
// ═══════════════════════════════════════════════════════════════════════════

export interface ApiErrorBody {
  code: string;
  message: string;
  request_id: string;
  docs: string;
  parameter?: string;
  allowed?: unknown[];
  /** Only on demo_limit_reached. */
  resets_in_seconds?: number;
}

/** Base class for every error thrown by this SDK. */
export class CabalSpyError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly docs?: string;
  readonly parameter?: string;
  readonly allowed?: unknown[];
  readonly rateLimit: RateLimitInfo;

  constructor(
    message: string,
    opts: {
      status?: number;
      code?: string;
      requestId?: string;
      docs?: string;
      parameter?: string;
      allowed?: unknown[];
      rateLimit?: RateLimitInfo;
    } = {},
  ) {
    super(message);
    this.name = new.target.name;
    this.status = opts.status ?? 0;
    this.code = opts.code ?? 'unknown_error';
    this.requestId = opts.requestId;
    this.docs = opts.docs;
    this.parameter = opts.parameter;
    this.allowed = opts.allowed;
    this.rateLimit = opts.rateLimit ?? { limit: null, remaining: null, reset: null };
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** 400 — missing_parameter / invalid_parameter / invalid_body */
export class BadRequestError extends CabalSpyError {}
/** 401 — missing_api_key */
export class AuthenticationError extends CabalSpyError {}
/** 403 — invalid_api_key / insufficient_credits */
export class PermissionError extends CabalSpyError {}
/** 403 — insufficient_credits. Separate class so billing can be handled on its own. */
export class InsufficientCreditsError extends PermissionError {}
/** 404 — wallet_not_found / token_not_found */
export class NotFoundError extends CabalSpyError {}
/** 429 — rate_limit_exceeded */
export class RateLimitError extends CabalSpyError {
  /** Seconds until the next request is allowed, taken from Retry-After. */
  readonly retryAfter: number | null;
  constructor(message: string, opts: ConstructorParameters<typeof CabalSpyError>[1] & { retryAfter?: number | null } = {}) {
    super(message, opts);
    this.retryAfter = opts.retryAfter ?? null;
  }
}
/**
 * 429 — demo_limit_reached. The daily demo budget for this IP (or the global
 * demo ceiling) is spent. Not retried: the budget resets at the next UTC day.
 */
export class DemoLimitError extends RateLimitError {
  /** Seconds until the demo budget resets. */
  readonly resetsInSeconds: number | null;
  /** Free test key, pay per call and docs links. */
  readonly upgrade: DemoUpgradeLinks;
  constructor(
    message: string,
    opts: ConstructorParameters<typeof RateLimitError>[1] & {
      resetsInSeconds?: number | null;
      upgrade?: Partial<DemoUpgradeLinks>;
    } = {},
  ) {
    super(message, opts);
    this.resetsInSeconds = opts.resetsInSeconds ?? null;
    this.upgrade = { ...DEMO_UPGRADE, ...opts.upgrade };
  }
}
/** 5xx — internal_error / service_unavailable */
export class ServerError extends CabalSpyError {}
/** Network failure, timeout or aborted connection. */
export class ConnectionError extends CabalSpyError {}
/** Response was not valid JSON, or did not have the expected envelope. */
export class InvalidResponseError extends CabalSpyError {}

function errorFromStatus(
  status: number,
  body: ApiErrorBody | null,
  rateLimit: RateLimitInfo,
  retryAfter: number | null,
  fallbackMessage: string,
  upgrade?: Partial<DemoUpgradeLinks>,
): CabalSpyError {
  const opts = {
    status,
    code: body?.code ?? `http_${status}`,
    requestId: body?.request_id,
    docs: body?.docs,
    parameter: body?.parameter,
    allowed: body?.allowed,
    rateLimit,
  };
  const msg = body?.message ?? fallbackMessage;

  if (status === 400) return new BadRequestError(msg, opts);
  if (status === 401) return new AuthenticationError(msg, opts);
  if (status === 403) {
    return body?.code === 'insufficient_credits'
      ? new InsufficientCreditsError(msg, opts)
      : new PermissionError(msg, opts);
  }
  if (status === 404) return new NotFoundError(msg, opts);
  if (status === 429 && body?.code === 'demo_limit_reached') {
    const resetsInSeconds = body.resets_in_seconds ?? retryAfter;
    return new DemoLimitError(msg, { ...opts, retryAfter: retryAfter ?? resetsInSeconds, resetsInSeconds, upgrade });
  }
  if (status === 429) return new RateLimitError(msg, { ...opts, retryAfter });
  if (status >= 500) return new ServerError(msg, opts);
  return new CabalSpyError(msg, opts);
}

// ═══════════════════════════════════════════════════════════════════════════
//  CLIENT CONFIGURATION
// ═══════════════════════════════════════════════════════════════════════════

export interface CabalSpyOptions {
  /** API key. Falls back to process.env.CABALSPY_API_KEY. */
  apiKey?: string;
  /** REST base URL including /v1. Falls back to CABALSPY_BASE_URL, then the default. */
  baseUrl?: string;
  /** WebSocket gateway. Falls back to CABALSPY_WS_URL, then the default. */
  wsUrl?: string;
  /** Per-request timeout in milliseconds. Default: 30_000 */
  timeout?: number;
  /** Retries on 429, 5xx and network errors. Default: 2 */
  maxRetries?: number;
  /** Extra headers added to every request. */
  headers?: Record<string, string>;
  /** Custom fetch implementation, for Node < 18, tests or proxies. */
  fetch?: typeof globalThis.fetch;

  /**
   * Pay per call instead of using an API key.
   *
   * Pass an x402 client configured with your signer, and every request that
   * comes back with HTTP 402 is paid and retried automatically. No account, no
   * key, no signup — the agent's wallet is the credential.
   *
   * ```ts
   * import { wrapFetchWithPayment, x402Client } from '@x402/fetch';
   * import { ExactSvmScheme } from '@x402/svm';
   *
   * const payer = new x402Client()
   *   .register('solana:mainnet', new ExactSvmScheme(signer));
   *
   * const client = new CabalSpy({ payments: wrapFetchWithPayment(fetch, payer) });
   * ```
   *
   * `@x402/fetch` and `@x402/svm` are optional peer dependencies; install them
   * only if you want this. An API key still takes precedence when both are set,
   * so an existing integration never starts spending unexpectedly.
   */
  payments?: typeof globalThis.fetch;
}

const DEFAULT_BASE_URL = 'https://api.cabalspy.xyz/v1';
const DEFAULT_WS_URL = 'wss://stream.cabalspy.xyz';
const SDK_VERSION = '0.7.1';

type QueryValue = string | number | boolean | undefined | null;
type Query = Record<string, QueryValue>;

function buildQuery(params: Query): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.append(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

function parseIntHeader(h: Headers, name: string): number | null {
  const raw = h.get(name);
  if (raw == null) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : null;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ═══════════════════════════════════════════════════════════════════════════
//  HTTP CORE
// ═══════════════════════════════════════════════════════════════════════════

export class CabalSpy {
  readonly baseUrl: string;
  readonly wsUrl: string;
  readonly timeout: number;
  readonly maxRetries: number;

  private readonly apiKey: string;
  private readonly extraHeaders: Record<string, string>;
  private readonly fetchImpl: typeof globalThis.fetch;

  /** True when requests are paid per call rather than authenticated by key. */
  readonly paysPerCall: boolean = false;

  /** True when the client uses the public demo key. */
  readonly isDemo: boolean = false;

  /** Rate limit state from the most recent request. */
  lastRateLimit: RateLimitInfo = { limit: null, remaining: null, reset: null };

  /** The `demo` block of the most recent response, null outside the demo. */
  lastDemo: DemoInfo | null = null;

  readonly system: SystemResource;
  readonly wallets: WalletsResource;
  readonly tokens: TokensResource;
  readonly transactions: TransactionsResource;
  readonly signals: SignalsResource;
  readonly analytics: AnalyticsResource;
  readonly bundle: BundleResource;
  readonly calls: CallsResource;
  readonly deployers: DeployersResource;

  constructor(options: CabalSpyOptions = {}) {
    const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
    const envKey = env?.CABALSPY_API_KEY;
    const key = options.apiKey ?? envKey;
    if (!key && !options.payments) {
      throw new CabalSpyError(
        'Missing credentials. Pass { apiKey }, set CABALSPY_API_KEY, or pass { payments } ' +
          'to pay per call with x402. To try it without signing up, use CabalSpy.demo(); ' +
          `a free test key is at ${DEMO_UPGRADE.test_key}`,
        { code: 'missing_api_key' },
      );
    }
    this.apiKey = key ?? '';
    this.isDemo = key === DEMO_API_KEY;
    this.paysPerCall = !key && Boolean(options.payments);
    // Environment fallbacks matter for wrappers that cannot pass options, such
    // as an MCP server, where the only configuration channel is the environment.
    this.baseUrl = (options.baseUrl ?? env?.CABALSPY_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.wsUrl = (options.wsUrl ?? env?.CABALSPY_WS_URL ?? DEFAULT_WS_URL).replace(/\/+$/, '');
    this.timeout = options.timeout ?? 30_000;
    this.maxRetries = options.maxRetries ?? 2;
    this.extraHeaders = options.headers ?? {};

    const f = options.fetch ?? globalThis.fetch;
    if (typeof f !== 'function') {
      throw new CabalSpyError(
        'No fetch implementation available. Use Node 18+ or pass { fetch }.',
        { code: 'no_fetch' },
      );
    }
    // The payment layer is itself a fetch: it forwards the call, and on a 402 it
    // signs, pays and retries. Everything above it — the retry logic, the error
    // mapping, the resources — is unchanged and unaware that money moved.
    this.fetchImpl = options.payments ?? f.bind(globalThis);

    this.system = new SystemResource(this);
    this.wallets = new WalletsResource(this);
    this.tokens = new TokensResource(this);
    this.transactions = new TransactionsResource(this);
    this.signals = new SignalsResource(this);
    this.analytics = new AnalyticsResource(this);
    this.bundle = new BundleResource(this);
    this.calls = new CallsResource(this);
    this.deployers = new DeployersResource(this);
  }

  /**
   * Client on the public demo key, no signup needed.
   *
   *   const client = CabalSpy.demo();
   *   await client.wallets.list({ blockchain: 'solana', type: 'kol' });
   *
   * 20 requests per IP per UTC day (REST and WebSocket combined), data delayed
   * by 15 minutes, at most 5 rows per list. A spent budget throws
   * DemoLimitError. For real-time data get a free test key or pay per call.
   */
  static demo(options: Omit<CabalSpyOptions, 'apiKey' | 'payments'> = {}): CabalSpy {
    return new CabalSpy({ ...options, apiKey: DEMO_API_KEY });
  }

  /** GET returning the full envelope: data, pagination, meta and rate limit headers. */
  async getRaw<T>(path: string, query: Query = {}): Promise<Envelope<T>> {
    return this.request<T>('GET', path + buildQuery(query));
  }

  /** GET returning only the data payload. */
  async get<T>(path: string, query: Query = {}): Promise<T> {
    return (await this.getRaw<T>(path, query)).data;
  }

  /** POST returning the full envelope. */
  async postRaw<T>(path: string, body: unknown): Promise<Envelope<T>> {
    return this.request<T>('POST', path, body);
  }

  /** POST returning only the data payload. */
  async post<T>(path: string, body: unknown): Promise<T> {
    return (await this.postRaw<T>(path, body)).data;
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Envelope<T>> {
    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    let lastError: CabalSpyError | undefined;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      if (attempt > 0) await sleep(backoffDelay(attempt, lastError));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeout);

      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          method,
          signal: controller.signal,
          headers: {
            // Omitted when paying per call: an empty bearer token would be
            // rejected before the server ever offers a price.
            ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
            Accept: 'application/json',
            'User-Agent': `cabalspy-sdk/${SDK_VERSION}`,
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            ...this.extraHeaders,
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
      } catch (err) {
        clearTimeout(timer);
        const aborted = (err as Error)?.name === 'AbortError';
        lastError = new ConnectionError(
          aborted ? `Request timed out after ${this.timeout} ms: ${method} ${path}` : `Network error: ${(err as Error).message}`,
          { code: aborted ? 'timeout' : 'connection_error' },
        );
        continue; // Network errors are retryable
      } finally {
        clearTimeout(timer);
      }

      const rateLimit: RateLimitInfo = {
        limit: parseIntHeader(res.headers, 'X-RateLimit-Limit'),
        remaining: parseIntHeader(res.headers, 'X-RateLimit-Remaining'),
        reset: parseIntHeader(res.headers, 'X-RateLimit-Reset'),
      };
      this.lastRateLimit = rateLimit;

      const text = await res.text();
      let parsed: unknown = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = null;
        }
      }

      if (!res.ok) {
        const errBody = (parsed as { error?: ApiErrorBody } | null)?.error ?? null;
        const retryAfter = parseIntHeader(res.headers, 'Retry-After');
        const upgrade = (parsed as { upgrade?: Partial<DemoUpgradeLinks> } | null)?.upgrade;
        const error = errorFromStatus(
          res.status, errBody, rateLimit, retryAfter, `HTTP ${res.status} on ${method} ${path}`, upgrade,
        );

        if (isRetryable(error) && attempt < this.maxRetries) {
          lastError = error;
          continue;
        }
        throw error;
      }

      if (parsed == null || typeof parsed !== 'object' || !('data' in (parsed as object))) {
        throw new InvalidResponseError(
          `Unexpected response shape on ${method} ${path}: no data field`,
          { status: res.status, code: 'invalid_response', rateLimit },
        );
      }

      const env = parsed as ApiResponse<T>;
      this.lastDemo = env.demo ?? null;
      return { ...env, rateLimit, status: res.status };
    }

    throw lastError ?? new ConnectionError(`Request failed: ${method} ${path}`);
  }

  /**
   * Walks a cursor-paginated route and yields whole pages, not individual
   * items: the key holding the array differs from endpoint to endpoint.
   *
   *   for await (const page of client.pages(c => c.wallets.historyRaw({ ... })))
   */
  async *pages<T>(
    fetchPage: (cursor: string | undefined) => Promise<Envelope<T>>,
    maxPages = 100,
  ): AsyncGenerator<Envelope<T>, void, void> {
    let cursor: string | undefined;
    for (let i = 0; i < maxPages; i++) {
      const page = await fetchPage(cursor);
      yield page;
      const next = page.pagination?.next_cursor;
      if (!page.pagination?.has_more || !next) return;
      cursor = next;
    }
  }

  /** Builds the gateway URL including the auth query parameter. */
  websocketUrl(): string {
    return `${this.wsUrl}/?apiKey=${encodeURIComponent(this.apiKey)}`;
  }

  /** Opens a realtime client against the gateway. */
  realtime(options: RealtimeOptions = {}): CabalSpyRealtime {
    return new CabalSpyRealtime(this.wsUrl, this.apiKey, options);
  }
}

function isRetryable(err: CabalSpyError): boolean {
  // The demo budget resets daily, so retrying only burns time.
  if (err instanceof DemoLimitError) return false;
  return err instanceof RateLimitError || err instanceof ServerError || err instanceof ConnectionError;
}

function backoffDelay(attempt: number, lastError?: CabalSpyError): number {
  // The server's Retry-After takes precedence over our own backoff.
  if (lastError instanceof RateLimitError && lastError.retryAfter != null) {
    return Math.min(lastError.retryAfter * 1000, 60_000);
  }
  const base = 500 * 2 ** (attempt - 1); // 500, 1000, 2000 …
  return Math.min(base, 8_000) + Math.random() * 250; // Jitter gegen Thundering Herd
}

// ═══════════════════════════════════════════════════════════════════════════
//  RESOURCES
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Rejects a chain and wallet type combination the API does not have, before a
 * request goes out.
 *
 * The type system already prevents this for TypeScript callers, but plain
 * JavaScript, a value cast to `any`, or a chain read from configuration at
 * runtime all bypass that. Without this check such a call costs credits and
 * comes back as a 400 from the server. The Python and Rust SDKs validate the
 * same way.
 */
function assertChainType(chain: string, type?: string | null): void {
  if (!(CHAINS as readonly string[]).includes(chain)) {
    throw new BadRequestError(`Unknown blockchain '${chain}'`, {
      code: 'invalid_parameter',
      parameter: 'blockchain',
      allowed: [...CHAINS],
    });
  }
  if (type == null) return;
  const allowed = WALLET_TYPES_BY_CHAIN[chain as Chain];
  if (!(allowed as readonly string[]).includes(type)) {
    throw new BadRequestError(`${chain} supports only: ${allowed.join(', ')}`, {
      code: 'invalid_parameter',
      parameter: 'type',
      allowed: [...allowed],
    });
  }
}

abstract class Resource {
  constructor(protected readonly client: CabalSpy) {}
}

// ── System ────────────────────────────────────────────────────────────────

export interface HealthResponse {
  status: 'ok' | 'degraded';
  version: string;
  components: {
    redis: 'connected' | 'error';
    mysql: 'connected' | 'error';
    websockets: Record<string, Record<string, boolean>>;
  };
  latency_ms: number;
}

export interface MetaResponse {
  chains: Chain[];
  wallet_types: WalletType[];
  periods: Period[];
  currencies: Record<Chain, Currency>;
  wallet_counts: Record<string, Record<string, number>>;
  limits: { max_limit: number; batch_max_mints: number; batch_max_addresses: number };
}

/**
 * /v1/health and /v1/meta.
 * Both respond without the success/data envelope and without auth, so they need
 * their own code path.
 */
export class SystemResource extends Resource {
  private async plain<T>(path: string): Promise<T> {
    try {
      const env = await this.client.getRaw<T>(path);
      return env.data;
    } catch (err) {
      if (err instanceof InvalidResponseError) {
        // health and meta return the object directly, so fetch it unwrapped.
        return (await this.rawFetch<T>(path)) as T;
      }
      throw err;
    }
  }

  private async rawFetch<T>(path: string): Promise<T> {
    const res = await fetch(`${this.client.baseUrl}${path}`);
    if (!res.ok) {
      throw errorFromStatus(res.status, null, { limit: null, remaining: null, reset: null }, null, `HTTP ${res.status} on GET ${path}`);
    }
    return (await res.json()) as T;
  }

  /** GET /v1/health — Redis, MySQL and websocket status per chain and wallet type. */
  health(): Promise<HealthResponse> {
    return this.plain<HealthResponse>('/health');
  }

  /** GET /v1/meta — available chains, types, periods, limits and wallet counts. */
  meta(): Promise<MetaResponse> {
    return this.plain<MetaResponse>('/meta');
  }
}

// ── Wallets ───────────────────────────────────────────────────────────────

export interface ListWalletsParams<C extends Chain = Chain> {
  blockchain: C;
  type: WalletTypeFor<C>;
  /** Omitting limit returns every wallet. */
  limit?: number;
  cursor?: string;
}

export interface WalletHistoryParams {
  blockchain: Chain;
  address: string;
  /** Server default is 500, maximum 1000. */
  limit?: number;
  cursor?: string;
}

export interface LeaderboardParams<C extends Chain = Chain> {
  blockchain: C;
  /** Default: kol */
  type?: WalletTypeFor<C>;
  /** Default: 1d */
  period?: Period;
  /** Omitting limit returns every entry. */
  limit?: number;
  cursor?: string;
}

export interface TrackerParams {
  blockchain: Chain;
  address: string;
  /** Default: 1d */
  period?: Period;
}

export interface AddressParams {
  blockchain: Chain;
  address: string;
}

export type BatchWalletField = 'profile' | 'period_stats' | 'win_rate_distribution' | 'open_positions';

export interface WalletsBatchParams<C extends Chain = Chain> {
  blockchain: C;
  /** Default: kol */
  type?: WalletTypeFor<C>;
  /** Maximum 100. The server truncates anything beyond that. */
  addresses: string[];
  /** Default: ['profile', 'period_stats'] */
  fields?: BatchWalletField[];
  /** Default: 7d */
  period?: Period;
}

export interface WalletLookupResult {
  found: boolean;
  wallet_address: string;
  name?: string;
  image_url?: string;
  twitter?: string;
  telegram?: string;
  blockchain?: Chain;
  type?: WalletType;
  currency?: Currency;
  [key: string]: unknown;
}

export const BATCH_MAX_ADDRESSES = 100;

/**
 * Every wallet endpoint. `type` is bound to the chain through WalletTypeFor<C>,
 * so client.wallets.list({ blockchain: 'eth', type: 'whale' }) is a compile
 * error, because whale wallets exist on solana only.
 */
export class WalletsResource extends Resource {
  /** GET /v1/wallets — every tracked wallet for one chain and wallet type. */
  list<C extends Chain>(params: ListWalletsParams<C>): Promise<unknown> {
    assertChainType(params.blockchain, params.type);
    return this.client.get('/wallets', { ...params });
  }

  listRaw<C extends Chain>(params: ListWalletsParams<C>): Promise<Envelope<unknown>> {
    assertChainType(params.blockchain, params.type);
    return this.client.getRaw('/wallets', { ...params });
  }

  /** GET /v1/wallets/history — trade history, cursor paginated. */
  history(params: WalletHistoryParams): Promise<unknown> {
    assertChainType(params.blockchain);
    return this.client.get('/wallets/history', { ...params });
  }

  historyRaw(params: WalletHistoryParams): Promise<Envelope<unknown>> {
    assertChainType(params.blockchain);
    return this.client.getRaw('/wallets/history', { ...params });
  }

  /**
   * Follows next_cursor through the entire history and yields pages.
   *
   * This endpoint returns its pagination block inside `data` rather than at the
   * envelope level, unlike every other paginated route. The iterator reads both
   * places, so callers do not have to care.
   */
  async *historyPages(params: WalletHistoryParams, maxPages = 100) {
    let cursor = params.cursor;
    for (let i = 0; i < maxPages; i++) {
      const page = await this.historyRaw({ ...params, cursor });
      const inner = (page.data as { pagination?: Pagination } | null)?.pagination;
      const pagination = page.pagination ?? inner;
      yield { ...page, pagination };
      const next = pagination?.next_cursor;
      if (!pagination?.has_more || !next) return;
      cursor = next;
    }
  }

  /**
   * GET /v1/wallets/lookup — searches an address across every chain and wallet
   * type. Deliberately takes no blockchain argument.
   */
  lookup(address: string): Promise<WalletLookupResult> {
    return this.client.get<WalletLookupResult>('/wallets/lookup', { address });
  }

  /** GET /v1/wallets/leaderboard — ranking for the given period. */
  leaderboard<C extends Chain>(params: LeaderboardParams<C>): Promise<unknown> {
    assertChainType(params.blockchain, params.type);
    return this.client.get('/wallets/leaderboard', { ...params });
  }

  leaderboardRaw<C extends Chain>(params: LeaderboardParams<C>): Promise<Envelope<unknown>> {
    assertChainType(params.blockchain, params.type);
    return this.client.getRaw('/wallets/leaderboard', { ...params });
  }

  /** GET /v1/wallets/tracker — period stats and open positions for one wallet. */
  tracker(params: TrackerParams): Promise<WalletTrackerResponse> {
    assertChainType(params.blockchain);
    return this.client.get<WalletTrackerResponse>('/wallets/tracker', { ...params });
  }

  /** GET /v1/wallets/holdings — current onchain holdings, independent of period. */
  holdings(params: AddressParams): Promise<{ active_holdings: unknown }> {
    assertChainType(params.blockchain);
    return this.client.get('/wallets/holdings', { ...params });
  }

  /**
   * GET /v1/wallet/pnl_calendar — daily PNL calendar.
   * Note: this endpoint only exists under /wallet/, singular.
   */
  pnlCalendar(params: AddressParams): Promise<unknown> {
    assertChainType(params.blockchain);
    return this.client.get('/wallet/pnl_calendar', { ...params });
  }

  /** GET /v1/wallets/connections — wallets whose traded tokens overlap, 30d window. */
  connections(params: AddressParams & { limit?: number }): Promise<unknown> {
    assertChainType(params.blockchain);
    return this.client.get('/wallets/connections', { ...params });
  }

  /** POST /v1/wallets/batch — up to 100 addresses in a single request. */
  batch<C extends Chain>(params: WalletsBatchParams<C>): Promise<Record<string, unknown>> {
    assertChainType(params.blockchain, params.type);
    if (params.addresses.length === 0) {
      throw new BadRequestError('addresses must not be empty', {
        code: 'missing_parameter',
        parameter: 'addresses',
      });
    }
    if (params.addresses.length > BATCH_MAX_ADDRESSES) {
      throw new BadRequestError(
        `At most ${BATCH_MAX_ADDRESSES} addresses per request, received ${params.addresses.length}`,
        { code: 'invalid_parameter', parameter: 'addresses' },
      );
    }
    return this.client.post('/wallets/batch', params);
  }
}

// ── Tokens ────────────────────────────────────────────────────────────────

export interface TokenParams<C extends Chain = Chain> {
  blockchain: C;
  mint: string;
  /** Optional. Omitting it merges every wallet type of that chain. */
  type?: WalletTypeFor<C>;
}

export interface TokenHoldersParams<C extends Chain = Chain> extends TokenParams<C> {
  limit?: number;
  /** next_cursor from the previous page, sent with the same limit. */
  cursor?: string;
}

export interface TokenTransactionsParams<C extends Chain = Chain> extends TokenHoldersParams<C> {
  /**
   * Only trades at or after this time: Unix seconds, Unix milliseconds or an
   * ISO 8601 timestamp in UTC. Inclusive, so deduplicate by tx_signature.
   */
  since?: string | number;
}

export type TokenBatchField =
  | 'token'
  | 'total_holders'
  | 'total_holdings'
  | 'total_statistics'
  | 'traders';

export interface TokensBatchParams<C extends Chain = Chain> {
  blockchain: C;
  type: WalletTypeFor<C>;
  /** Maximum 100. The server truncates anything beyond that. */
  mints: string[];
  /** Default: everything except traders. */
  fields?: TokenBatchField[];
}

export const BATCH_MAX_MINTS = 100;

export class TokensResource extends Resource {
  /**
   * GET /v1/tokens/transactions — trades by tracked wallets in this token,
   * newest first. Pass `since` (the `created_at` of the newest trade you
   * already have) to poll for new trades only: a poll that finds nothing new
   * costs 0 credits. The bound is inclusive, so deduplicate by `tx_signature`.
   */
  transactions<C extends Chain>(params: TokenTransactionsParams<C>): Promise<unknown> {
    assertChainType(params.blockchain, params.type);
    return this.client.get('/tokens/transactions', { ...params });
  }

  /** Like transactions(), with pagination (next_cursor) and meta. */
  transactionsRaw<C extends Chain>(params: TokenTransactionsParams<C>): Promise<Envelope<unknown>> {
    assertChainType(params.blockchain, params.type);
    return this.client.getRaw('/tokens/transactions', { ...params });
  }

  /** Follows next_cursor through all transactions of this token and yields pages. */
  iterateTransactions<C extends Chain>(params: TokenTransactionsParams<C>): AsyncGenerator<Envelope<unknown>, void, void> {
    assertChainType(params.blockchain, params.type);
    return this.client.pages((cursor) => this.transactionsRaw({ ...params, cursor: cursor ?? params.cursor }));
  }

  /**
   * GET /v1/tokens/stats — aggregated token statistics, with market cap and
   * price on every chain. `market_cap_source` says whether the value is live
   * or taken from the last tracked trade.
   */
  stats<C extends Chain>(params: TokenParams<C>): Promise<TokenStatsResponse> {
    assertChainType(params.blockchain, params.type);
    return this.client.get<TokenStatsResponse>('/tokens/stats', { ...params });
  }

  /** GET /v1/tokens/holders — tracked holders, sorted by balance. */
  holders<C extends Chain>(params: TokenHoldersParams<C>): Promise<unknown> {
    assertChainType(params.blockchain, params.type);
    return this.client.get('/tokens/holders', { ...params });
  }

  /** Like holders(), with pagination (next_cursor) and meta. */
  holdersRaw<C extends Chain>(params: TokenHoldersParams<C>): Promise<Envelope<unknown>> {
    assertChainType(params.blockchain, params.type);
    return this.client.getRaw('/tokens/holders', { ...params });
  }

  /**
   * GET /v1/tokens/deployer — who created this token: the deployer's tier and
   * bond rate, the dev's position in the token, KOL buys and the deployer's
   * other tokens. Chains: solana, bnb, base, eth, rh.
   */
  deployer(params: TokenDeployerParams): Promise<TokenDeployerResponse> {
    return this.client.deployers.forToken(params);
  }

  /** POST /v1/tokens/batch — up to 100 mints in a single request. */
  batch<C extends Chain>(params: TokensBatchParams<C>): Promise<Record<string, unknown>> {
    assertChainType(params.blockchain, params.type);
    if (params.mints.length === 0) {
      throw new BadRequestError('mints must not be empty', {
        code: 'missing_parameter',
        parameter: 'mints',
      });
    }
    if (params.mints.length > BATCH_MAX_MINTS) {
      throw new BadRequestError(
        `At most ${BATCH_MAX_MINTS} mints per request, received ${params.mints.length}`,
        { code: 'invalid_parameter', parameter: 'mints' },
      );
    }
    return this.client.post('/tokens/batch', params);
  }
}

// ── Transactions / Feed ───────────────────────────────────────────────────

export interface FeedBaseParams<C extends Chain = Chain> {
  blockchain: C;
  type: WalletTypeFor<C>;
  /** Restrict to transactions in this token only. */
  mint?: string;
}

/** Time window. seconds, minutes and hours are clamped server side. */
export interface TimeWindow {
  seconds?: number;
  minutes?: number;
  hours?: number;
}

export interface CountResult {
  blockchain: Chain;
  type: WalletType;
  mode: 'count';
  count: number;
  wallet_count: number;
  time_window_seconds: number;
  mint?: string;
  warnings?: string[];
}

export interface VolumeResult {
  blockchain: Chain;
  type: WalletType;
  mode: 'volume';
  volume: number;
  volume_usd: number | null;
  currency: Currency;
  time_window_seconds: number;
  mint?: string;
  warnings?: string[];
}

/** Maximum time windows accepted by the server. */
export const TIMERANGE_MAX_SECONDS = 60 * 60;
export const VOLUME_MAX_SECONDS = 24 * 60 * 60;

export class TransactionsResource extends Resource {
  /** GET /v1/transactions/latest — most recent trades by tracked wallets. */
  latest<C extends Chain>(params: FeedBaseParams<C> & { limit?: number }): Promise<TransactionsListResponse> {
    assertChainType(params.blockchain, params.type);
    return this.client.get<TransactionsListResponse>('/transactions/latest', { ...params });
  }

  latestRaw<C extends Chain>(params: FeedBaseParams<C> & { limit?: number }): Promise<Envelope<unknown>> {
    assertChainType(params.blockchain, params.type);
    return this.client.getRaw('/transactions/latest', { ...params });
  }

  /** GET /v1/transactions/timerange — trades in the last N, up to 60 minutes. */
  timerange<C extends Chain>(params: FeedBaseParams<C> & TimeWindow & { limit?: number }): Promise<TransactionsListResponse> {
    assertChainType(params.blockchain, params.type);
    return this.client.get<TransactionsListResponse>('/transactions/timerange', { ...params });
  }

  /** GET /v1/transactions/count — trade count and unique wallets, up to 24 hours. */
  count<C extends Chain>(params: FeedBaseParams<C> & TimeWindow): Promise<CountResult> {
    assertChainType(params.blockchain, params.type);
    return this.client.get<CountResult>('/transactions/count', { ...params });
  }

  /** GET /v1/transactions/volume — volume in native currency and USD, up to 24 hours. */
  volume<C extends Chain>(params: FeedBaseParams<C> & TimeWindow): Promise<VolumeResult> {
    assertChainType(params.blockchain, params.type);
    return this.client.get<VolumeResult>('/transactions/volume', { ...params });
  }

  /**
   * GET /v1/feed — legacy alias taking mode as a query parameter.
   * @deprecated Use latest, timerange, count or volume instead.
   */
  feed<C extends Chain>(
    params: FeedBaseParams<C> & TimeWindow & { mode: 'latest' | 'timerange' | 'count' | 'volume'; limit?: number },
  ): Promise<unknown> {
    assertChainType(params.blockchain, params.type);
    return this.client.get('/feed', { ...params });
  }
}

// ── Signals ───────────────────────────────────────────────────────────────

export type SignalMode = 'cluster' | 'entry' | 'exit';

export interface SignalsParams<C extends Chain = Chain> {
  blockchain: C;
  type: WalletTypeFor<C>;
  mode: SignalMode;
  limit?: number;
  /** Default 3. Minimum number of buying wallets to count as a cluster. */
  min_wallets?: number;
  /** Default 0. Minimum buy value in native currency. */
  min_value?: number;
  /** Default 1. Observation window in hours. */
  hours?: number;
}

/**
 * Optional gated filters. Setting any one of these switches the server into
 * gated mode, which applies an AND gate across wallet types.
 */
export interface SignalGatedFilters {
  /** Entry thresholds for kol as CSV, for example "3,5,10". */
  kol?: string;
  smart?: string;
  kol_min_buy?: number;
  kol_max_buy?: number;
  /** Exit thresholds as remaining holders, CSV in descending order. */
  kol_exit?: string;
  smart_min_buy?: number;
  smart_max_buy?: number;
  smart_exit?: string;
  /** Comma separated list of wallet addresses. */
  include_wallets?: string;
  exclude_wallets?: string;
  /** Between 0 and 100. */
  min_win_rate?: number;
  /** Token age in hours. */
  min_token_age?: number;
  max_token_age?: number;
}

export interface SignalsHistoryParams<C extends Chain = Chain> {
  blockchain: C;
  type: WalletTypeFor<C>;
  /** Default: 200 */
  limit?: number;
  /** Default: 30 */
  days?: 7 | 30 | 90 | 'all';
  mode?: SignalMode;
}

export class SignalsResource extends Resource {
  /**
   * GET /v1/signals — live clusters, entries and exits.
   */
  list<C extends Chain>(params: SignalsParams<C> & SignalGatedFilters): Promise<SignalsResponse<ClusterSignal>> {
    assertChainType(params.blockchain, params.type);
    return this.client.get<SignalsResponse<ClusterSignal>>('/signals', { ...params } as Query);
  }

  listRaw<C extends Chain>(params: SignalsParams<C> & SignalGatedFilters): Promise<Envelope<unknown>> {
    assertChainType(params.blockchain, params.type);
    return this.client.getRaw('/signals', { ...params } as Query);
  }

  /** GET /v1/signals/history — backtest over 7, 30 or 90 days, or 'all'. */
  history<C extends Chain>(params: SignalsHistoryParams<C> & SignalGatedFilters): Promise<unknown> {
    assertChainType(params.blockchain, params.type);
    return this.client.get('/signals/history', { ...params } as Query);
  }

  historyRaw<C extends Chain>(params: SignalsHistoryParams<C> & SignalGatedFilters): Promise<Envelope<unknown>> {
    assertChainType(params.blockchain, params.type);
    return this.client.getRaw('/signals/history', { ...params } as Query);
  }
}

// ── Analytics ─────────────────────────────────────────────────────────────

export type AnalyticsMode = 'volume_trend' | 'most_traded' | 'win_rate' | 'top_performers';

export interface AnalyticsParams<C extends Chain = Chain> {
  blockchain: C;
  type: WalletTypeFor<C>;
  mode: AnalyticsMode;
  /** Default: 7d */
  period?: Period;
  limit?: number;
}

export class AnalyticsResource extends Resource {
  /** GET /v1/analytics — four modes, available on every chain. */
  get<C extends Chain>(params: AnalyticsParams<C>): Promise<unknown> {
    assertChainType(params.blockchain, params.type);
    return this.client.get('/analytics', { ...params });
  }

  getRaw<C extends Chain>(params: AnalyticsParams<C>): Promise<Envelope<unknown>> {
    assertChainType(params.blockchain, params.type);
    return this.client.getRaw('/analytics', { ...params });
  }
}

// ── Bundle ────────────────────────────────────────────────────────────────

export interface BundleTokenBlock {
  mint: string;
  symbol: string;
  name: string;
  supply: number | null;
  market_cap: number | null;
  market_cap_usd: number | null;
  market_cap_currency: 'SOL' | null;
  price: number | null;
  price_usd: number | null;
  sol_price_usd: number | null;
  pool: string | null;
  on_curve: boolean | null;
  bonding_curve_progress: number | null;
}

export interface BundlePosition {
  held: number;
  peak: number;
  bought_tokens: number;
  sold_tokens: number;
  bag_pct: number | null;
  supply_pct: number | null;
  invested: number;
  invested_usd: number | null;
  max_single_buy: number;
  buy_txn: number;
  sell_txn: number;
  sold_value: number;
  sold_value_usd: number | null;
  realized_pnl_sol: number;
  realized_pnl_usd: number | null;
  entry_market_cap: number | null;
  entry_market_cap_usd: number | null;
  unrealized_pnl_sol: number | null;
  unrealized_pnl_usd: number | null;
  unrealized_pnl_pct: number | null;
  remaining_sol: number | null;
  remaining_usd: number | null;
  first_buy_at: string | null;
  last_activity_at: string | null;
}

export interface BundleProfile {
  name: string;
  image_url: string;
  twitter: string;
  telegram: string;
  blockchain: 'solana';
  currency: 'SOL';
  type: 'kol' | null;
}

export interface BundleWallet {
  address: string;
  is_kol: boolean;
  transaction_type: 'buy' | 'sell';
  signature: string | null;
  entry_source: string | null;
  position_source: 'live';
  profile: BundleProfile;
  position: BundlePosition;
  /** Present on side wallets only, never on the KOL wallet itself. */
  fee_lamports?: number | null;
  block_index?: number | null;
  adjacent_to_kol?: boolean | null;
  same_fee?: boolean | null;
  occurrences?: number | null;
}

export interface BundleEntry {
  bundle_id: string | null;
  kol_wallet: string | null;
  kol_profile: BundleProfile | null;
  confidence: number | null;
  jito_confirmed: boolean | null;
  proof_type: string | null;
  slot: number | null;
  wallet_count: number;
  proof: unknown;
  verify_hint: unknown;
  detected_at: string | null;
  bundle_wallets: BundleWallet[];
}

export interface BundleResponse {
  blockchain: 'solana';
  token: BundleTokenBlock;
  bundles: BundleEntry[];
}

/**
 * GET /v1/bundle — snapshot of the bundle stream.
 * Solana only. Other chains are rejected with 400 invalid_parameter.
 */
export class BundleResource extends Resource {
  get(params: { mint: string; blockchain?: 'solana' }): Promise<BundleResponse> {
    return this.client.get<BundleResponse>('/bundle', {
      blockchain: params.blockchain ?? 'solana',
      mint: params.mint,
    });
  }
}

// ── Calls ─────────────────────────────────────────────────────────────────

/** Chains with curated calls. Base has none. */
export const CALL_CHAINS = ['solana', 'bnb', 'eth', 'rh'] as const;
export type CallChain = (typeof CALL_CHAINS)[number];

/** big and whale exist on solana only. */
export const CALL_TIERS = ['gamble', 'moderate', 'good', 'big', 'whale'] as const;
export type CallTier = (typeof CALL_TIERS)[number];

export interface CallWallet {
  address: string;
  type: 'kol' | 'smart';
  /** Profile name, empty when unknown. */
  name: string;
  amount_native: number | null;
  bought_at: string | null;
}

export interface CallPerformance {
  /** pending: younger than about two days, not measured yet. */
  status: 'pending' | 'ok' | 'no_data' | 'not_evaluated';
  /** Highest price within 24 h after the call, divided by the price at the call. */
  peak_multiple: number | null;
  peak_market_cap: number | null;
  minutes_to_peak: number | null;
  /** Price 24 h after the call, divided by the price at the call. */
  close_24h_multiple: number | null;
  evaluated_at: string | null;
}

export interface Call {
  /** Stable id, the same in REST and on the call stream. */
  call_id: string;
  blockchain: CallChain;
  tier: CallTier;
  /** As shown in Discord, for example 'Moderate Gamble'. */
  tier_label: string;
  called_at: string;
  token: { mint: string; symbol: string; name: string; logo: string | null };
  /** USD. */
  market_cap_at_call: number | null;
  trigger: {
    kol_count: number;
    smart_count: number;
    native_symbol: Currency;
    total_native: number | null;
    /** Empty on Big Token calls, which carry counts only. */
    wallets: CallWallet[];
  };
  /** Trading and chart links. Solana calls include terminal, the CabalSpy Terminal page. */
  links: Record<string, string>;
  /** REST only. The call stream sends calls before they can be measured. */
  performance?: CallPerformance;
}

export interface CallsParams {
  blockchain?: CallChain | CallChain[];
  tier?: CallTier | CallTier[];
  /** ISO 8601 or Unix seconds/milliseconds. */
  since?: string | number;
  until?: string | number;
  /** 1–200. Default: 50 */
  limit?: number;
  cursor?: string;
}

export interface CallStatsParams {
  /** Default: 7d */
  period?: '1d' | '7d' | '30d' | '90d';
  blockchain?: CallChain | CallChain[];
  tier?: CallTier | CallTier[];
}

export interface CallStatsBlock {
  calls: number;
  evaluated: number;
  pending: number;
  no_data: number;
  not_evaluated: number;
  /** Percent of evaluated calls, null when nothing was evaluated. */
  hit_rate: { '2x': number | null; '5x': number | null; '10x': number | null };
  median_peak_multiple: number | null;
  median_minutes_to_peak: number | null;
}

export interface CallStatsResponse {
  period: '1d' | '7d' | '30d' | '90d';
  window: { from: string; to: string };
  method: string;
  totals: CallStatsBlock;
  chains: Partial<Record<CallChain, CallStatsBlock & { tiers: Partial<Record<CallTier, CallStatsBlock>> }>>;
  best_calls: Array<{
    call_id: string;
    blockchain: CallChain;
    tier: CallTier;
    symbol: string;
    mint: string;
    called_at: string;
    market_cap_at_call: number | null;
    peak_multiple: number;
  }>;
}

function assertChoices(value: string | readonly string[] | undefined, allowed: readonly string[], parameter: string): string | undefined {
  if (value === undefined) return undefined;
  const list = typeof value === 'string' ? value.split(',') : [...value];
  const bad = list.map((v) => v.trim()).filter((v) => v && !allowed.includes(v));
  if (bad.length) {
    throw new BadRequestError(`Unknown ${parameter} '${bad[0]}'`, {
      code: 'invalid_parameter',
      parameter,
      allowed: [...allowed],
    });
  }
  return list.join(',');
}

function callsQuery(params: CallsParams | CallStatsParams): Query {
  const q: Query = { ...(params as Record<string, QueryValue>) };
  q.blockchain = assertChoices(params.blockchain, CALL_CHAINS, 'blockchain');
  q.tier = assertChoices(params.tier, CALL_TIERS, 'tier');
  return q;
}

/**
 * The curated CabalSpy calls, the same ones posted in Discord.
 * For calls as they happen, subscribe to { stream: 'call' } on the realtime client.
 */
export class CallsResource extends Resource {
  /** GET /v1/calls — newest first, with 24 h performance. */
  list(params: CallsParams = {}): Promise<Call[]> {
    return this.client.get<Call[]>('/calls', callsQuery(params));
  }

  /** Like list(), with pagination (next_cursor) and meta. */
  listRaw(params: CallsParams = {}): Promise<Envelope<Call[]>> {
    return this.client.getRaw<Call[]>('/calls', callsQuery(params));
  }

  /** Walks every page: for await (const call of client.calls.iterate({ tier: 'good' })) */
  async *iterate(params: CallsParams = {}, maxPages = 100): AsyncGenerator<Call, void, void> {
    let cursor = params.cursor;
    for (let i = 0; i < maxPages; i++) {
      const page = await this.listRaw({ ...params, cursor });
      for (const call of page.data) yield call;
      cursor = page.pagination?.next_cursor ?? undefined;
      if (!page.pagination?.has_more || !cursor) return;
    }
  }

  /** GET /v1/calls/stats — hit rates per chain and tier. */
  stats(params: CallStatsParams = {}): Promise<CallStatsResponse> {
    return this.client.get<CallStatsResponse>('/calls/stats', callsQuery(params));
  }
}

// ── Deployers ─────────────────────────────────────────────────────────────

/** Chains with deployer tracking. Elysium has none. */
export const DEPLOYER_CHAINS = ['solana', 'bnb', 'base', 'eth', 'rh'] as const;
export type DeployerChain = (typeof DEPLOYER_CHAINS)[number];

/**
 * Deployer tiers, best first. `unrated` means the deployer has no launchpad
 * launches. See https://docs.cabalspy.xyz/deployer-profile#deployer-tiers
 */
export const DEPLOYER_TIERS = ['elite', 'good', 'moderate', 'rising', 'cold', 'new', 'unrated'] as const;
export type DeployerTier = (typeof DEPLOYER_TIERS)[number];

/** Minimum tier filter for the feed and the deployer stream. 'all' means everyone. */
export const DEPLOYER_MIN_TIERS = ['all', 'elite', 'good', 'moderate', 'rising', 'cold', 'new'] as const;
export type DeployerMinTier = (typeof DEPLOYER_MIN_TIERS)[number];

export type DeployerTierConfidence = 'high' | 'medium' | 'low';

/**
 * bonding: still on the launchpad curve. migrated: moved to a DEX pool.
 * unconfirmed: the launchpad reported a bond the pool data does not confirm yet.
 * no_launchpad: created directly on a DEX.
 */
export type DeployerTokenStatus = 'bonding' | 'migrated' | 'unconfirmed' | 'no_launchpad';
export const DEPLOYER_TOKEN_STATUSES = ['all', 'migrated', 'bonding', 'unconfirmed', 'no_launchpad'] as const;

export const DEPLOYER_ACTIVITY_TYPES = [
  'launch', 'migration', 'dev_buy', 'dev_sell', 'dev_transfer_in', 'dev_transfer_out', 'fee_claim',
] as const;
export type DeployerActivityType = (typeof DEPLOYER_ACTIVITY_TYPES)[number];

export const DEPLOYER_LEADERBOARD_SORTS = ['tier', 'migrated', 'bond_rate', 'recent'] as const;
export type DeployerLeaderboardSort = (typeof DEPLOYER_LEADERBOARD_SORTS)[number];

export const DEPLOYER_PERIODS = ['7d', '30d', '90d', 'all'] as const;
export type DeployerPeriod = (typeof DEPLOYER_PERIODS)[number];

/** Events on the deployer feed and the deployer stream. */
export const DEPLOYER_EVENTS = ['launch', 'migration'] as const;
export type DeployerEvent = (typeof DEPLOYER_EVENTS)[number];

/** Maximum deployer wallets in one deployer stream subscription. */
export const DEPLOYER_STREAM_MAX_WALLETS = 500;

/** Profile block. Deployers without a public identity have empty strings. */
export interface DeployerProfileBlock {
  name: string;
  image_url: string;
  twitter: string;
  telegram: string;
  blockchain: DeployerChain;
  currency: Currency;
  type: 'deployer';
}

export interface DeployerLaunchStats {
  total_launches: number;
  launches_24h: number;
  launches_7d: number;
  launches_30d: number;
  first_launch_at: string | null;
  last_launch_at: string | null;
  avg_days_between_launches: number | null;
  launchpads: Array<{ name: string; count: number }>;
}

export interface DeployerBondingStats {
  /** Launches on a launchpad, excluding tokens bonded the moment they launched. */
  launchpad_launches: number;
  migrated_count: number;
  bonding_count: number;
  unconfirmed_count: number;
  /** Tokens bonded at launch (launchpads without a curve). Not counted in the bond rate. */
  instant_bond_count: number;
  bond_rate_pct: number | null;
  /** Bond rate over the last 10 launchpad launches. */
  recent_bond_rate_pct: number | null;
  /** Newest first, for example ['migrated', 'not_migrated', ...]. */
  recent_outcomes: string[];
  current_streak: { type: string; count: number } | null;
  trend: 'improving' | 'stable' | 'declining' | null;
  fastest_bond_minutes: number | null;
  median_time_to_bond_minutes: number | null;
  avg_time_to_bond_minutes: number | null;
  last_bond_at: string | null;
}

export interface DeployerPerformance {
  tokens_covered: number;
  reached_100k: number;
  reached_1m: number;
  median_ath_market_cap_usd: number | null;
  avg_ath_market_cap_usd: number | null;
  best_token: { mint: string; token_symbol: string; ath_market_cap_usd: number | null; ath_at: string | null } | null;
  traded_24h_count: number;
  total_volume_24h_usd: number | null;
}

/** How the dev trades their own tokens. */
export interface DeployerTradingStats {
  tokens_traded: number;
  buy_txn: number;
  sell_txn: number;
  total_buy: number;
  total_buy_usd: number | null;
  total_sell: number;
  total_sell_usd: number | null;
  realized_pnl: number;
  realized_pnl_usd: number | null;
  closed_count: number;
  win_count: number;
  win_rate_percentage: number | null;
  fully_sold_count: number;
  median_time_to_full_exit_minutes: number | null;
}

export interface DeployerCreatorFees {
  claims_count: number;
  total_claimed: number;
  total_claimed_usd: number | null;
  last_claim_at: string | null;
  /** false when the deployer has more tokens than fees were read for. */
  complete: boolean;
}

export interface DeployerFunding {
  from: string;
  /** For example an exchange hot wallet, null when unknown. */
  source_name: string | null;
  amount: number | null;
  currency: Currency;
  funded_at: string | null;
  signature: string | null;
}

export interface DeployerTrackedWalletsSummary {
  kol_count: number;
  smart_count: number;
  tokens_bought: number;
  tokens_bought_pct: number | null;
  total_buy: number;
  total_buy_usd: number | null;
  top_tokens: Array<{
    mint: string;
    token_symbol: string;
    kol_count: number;
    smart_count: number;
    total_buy_usd: number | null;
  }>;
}

/**
 * GET /v1/deployers/profile. Timestamps in this family of endpoints are
 * ISO 8601 UTC with a Z suffix, so `new Date()` is safe here.
 */
export interface DeployerProfile {
  wallet: string;
  profile: DeployerProfileBlock;
  labels: string[];
  trading_platform: string | null;
  quality: { tier: DeployerTier; confidence: DeployerTierConfidence; reasons: string[] };
  launch_stats: DeployerLaunchStats;
  bonding_stats: DeployerBondingStats;
  performance: DeployerPerformance | null;
  trading_stats: DeployerTradingStats | null;
  creator_fees: DeployerCreatorFees | null;
  funding: DeployerFunding | null;
  tracked_wallets: DeployerTrackedWalletsSummary | null;
}

export interface DeployerTokenBonding {
  status: DeployerTokenStatus;
  /** 0 to 100. */
  progress: number | null;
  bonded_at: string | null;
  time_to_bond_minutes: number | null;
  /** Bonded the moment it launched (launchpad without a curve). */
  instant: boolean | null;
  method: 'launchpad_milestone' | 'pool_migration' | null;
  /** The migration was seen as it happened. */
  detected_live?: boolean | null;
  pool: string | null;
  pool_address?: string | null;
}

/** Market block. Values can be null right after a migration, before pool trades come in. */
export interface DeployerTokenMarket {
  price?: number | null;
  price_usd?: number | null;
  market_cap_usd: number | null;
  market_cap?: number | null;
  market_cap_currency?: Currency | null;
  ath_market_cap_usd?: number | null;
  ath_at?: string | null;
  drawdown_from_ath_pct?: number | null;
  liquidity_usd?: number | null;
  holders_count?: number | null;
  volume_24h_usd?: number | null;
  buy_txn_24h?: number | null;
  sell_txn_24h?: number | null;
  traders_24h?: number | null;
  price_change_1h_pct?: number | null;
  price_change_24h_pct?: number | null;
  total_fees_usd?: number | null;
  last_trade_at?: string | null;
}

/** Share of the supply in percent. The launch_* fields describe the supply at launch. */
export interface DeployerTokenDistribution {
  top10_pct: number | null;
  dev_pct: number | null;
  insiders_pct: number | null;
  insiders_count?: number | null;
  bundlers_pct: number | null;
  bundlers_count?: number | null;
  snipers_pct: number | null;
  snipers_count?: number | null;
  launch_top10_pct?: number | null;
  launch_dev_pct?: number | null;
  launch_bundlers_pct?: number | null;
  launch_snipers_pct?: number | null;
}

/** Fields a chain does not have are null. */
export interface DeployerTokenSecurity {
  mint_authority_revoked: boolean | null;
  freezable: boolean | null;
  transfer_pausable: boolean | null;
  buy_tax_pct: number | null;
  sell_tax_pct: number | null;
  dexscreener_paid: boolean | null;
  twitter_reuse_count: number | null;
}

/** The dev's own trades in one token. */
export interface DeployerPosition {
  invested?: number;
  invested_usd: number | null;
  sold_value?: number;
  sold_value_usd: number | null;
  realized_pnl?: number;
  realized_pnl_usd: number | null;
  unrealized_pnl_usd?: number | null;
  bought_tokens?: number;
  sold_tokens?: number;
  held?: number;
  held_usd?: number | null;
  bag_pct?: number | null;
  supply_pct: number | null;
  sold_all: boolean;
  buy_txn?: number;
  sell_txn?: number;
  first_trade_at?: string | null;
  last_trade_at?: string | null;
}

/** KOL and Smart Money activity on one token. */
export interface DeployerTokenTrackedWallets {
  kol_count: number;
  smart_count: number;
  total_buy?: number;
  total_buy_usd: number | null;
  total_sell?: number;
  total_sell_usd?: number | null;
  first_buy_at?: string | null;
  first_buyer: { wallet: string; name: string; type: 'kol' | 'smart' } | null;
}

export interface DeployerToken {
  mint: string;
  token_name: string;
  token_symbol: string;
  image_url?: string | null;
  launchpad: string | null;
  launchpad_url?: string | null;
  launched_at: string | null;
  token_supply?: number | null;
  token_decimals?: number | null;
  socials?: { twitter: string; telegram: string; website: string } | null;
  bonding: DeployerTokenBonding;
  market?: DeployerTokenMarket | null;
  distribution?: DeployerTokenDistribution | null;
  security?: DeployerTokenSecurity | null;
  deployer_position?: DeployerPosition | null;
  tracked_wallets?: DeployerTokenTrackedWallets | null;
}

/** GET /v1/deployers/tokens */
export interface DeployerTokensResponse {
  wallet: string;
  blockchain: DeployerChain;
  currency: Currency;
  tokens: DeployerToken[];
}

export interface DeployerActivityEvent {
  type: DeployerActivityType;
  timestamp: string;
  /** null on fee claims that are not tied to one token. */
  mint: string | null;
  token_symbol: string | null;
  /** Native value of a trade or fee claim. Null for transfers, launches and migrations. */
  value: number | null;
  value_usd: number | null;
  token_amount: number | null;
  supply_pct: number | null;
  /** The other wallet of a transfer. */
  counterparty: string | null;
  protocol: string | null;
  signature: string | null;
  /** On migrations: the token was bonded the moment it launched. */
  instant?: boolean;
}

/** GET /v1/deployers/activity */
export interface DeployerActivityResponse {
  wallet: string;
  blockchain: DeployerChain;
  currency: Currency;
  /**
   * Without `mint`, dev trades, transfers and fee claims are read for the
   * deployer's newest tokens only; launches and migrations cover all tokens.
   */
  dev_trades_scope: { tokens_read: string[]; note: string };
  events: DeployerActivityEvent[];
}

/** Compact deployer card, as returned by tokens/deployer, the feed and the stream. */
export interface DeployerCard {
  wallet: string;
  profile?: DeployerProfileBlock;
  tier: DeployerTier;
  tier_confidence: DeployerTierConfidence;
  /** tokens/deployer only. */
  quality_reasons?: string[];
  total_launches: number;
  migrated_count: number;
  instant_bond_count: number;
  bond_rate_pct: number | null;
  recent_bond_rate_pct: number | null;
  last_launch_at: string | null;
  last_bond_at: string | null;
  /** tokens/deployer only. */
  labels?: string[];
}

/** GET /v1/tokens/deployer */
export interface TokenDeployerResponse {
  token: DeployerToken;
  deployer: DeployerCard;
  deployer_position: DeployerPosition | null;
  tracked_wallets: DeployerTokenTrackedWallets | null;
  other_tokens: Array<{
    mint: string;
    token_symbol: string;
    launched_at: string | null;
    bonding_status: DeployerTokenStatus;
    ath_market_cap_usd: number | null;
  }>;
}

export interface DeployerLeaderboardEntry {
  rank: number;
  wallet: string;
  profile: DeployerProfileBlock;
  tier: DeployerTier;
  tier_confidence: DeployerTierConfidence;
  total_launches: number;
  last_launch_at: string | null;
  /** All-time numbers. */
  bonding_stats: Pick<
    DeployerBondingStats,
    | 'launchpad_launches' | 'migrated_count' | 'instant_bond_count' | 'bond_rate_pct'
    | 'recent_bond_rate_pct' | 'median_time_to_bond_minutes' | 'last_bond_at' | 'trend'
  >;
  /** Numbers inside the chosen period. */
  period_stats: { launchpad_launches: number; migrated_count: number; bond_rate_pct: number | null };
}

/** GET /v1/deployers/leaderboard */
export interface DeployerLeaderboardResponse {
  blockchain: DeployerChain;
  currency: Currency;
  period: DeployerPeriod;
  sort: DeployerLeaderboardSort;
  /** How many deployers are known on this chain and since when launches are tracked live. */
  coverage: { deployers_known: number; tracking_since: string | null };
  leaderboard: DeployerLeaderboardEntry[];
}

/** One launch or migration, on the feed (REST) and as `data` on the deployer stream. */
export interface DeployerFeedEvent {
  event: DeployerEvent;
  /** Launch time or migration time. */
  timestamp: string;
  token: DeployerToken;
  /** The deployer card at the time of the request (feed) or event (stream). */
  deployer: DeployerCard;
  /** KOL and Smart Money buys so far. Null on stream launches. */
  tracked_wallets: DeployerTokenTrackedWallets | null;
}

/** GET /v1/deployers/feed */
export interface DeployerFeedResponse {
  blockchain: DeployerChain;
  currency: Currency;
  events: DeployerFeedEvent[];
}

/** `data` of a launch or migration event on the deployer stream. */
export interface DeployerStreamData extends Omit<DeployerFeedEvent, 'event'> {
  blockchain: DeployerChain;
  currency: Currency;
}

/** A full message on the deployer stream: rt.on('launch' | 'migration', (msg: DeployerStreamEvent) => ...) */
export interface DeployerStreamEvent extends GatewayEnvelope<DeployerStreamData> {
  event: DeployerEvent;
}

export interface DeployerAddressParams {
  blockchain: DeployerChain;
  /** The deployer wallet, the one that created the tokens. */
  address: string;
}

export interface DeployerTokensParams extends DeployerAddressParams {
  /** Default: all */
  status?: (typeof DEPLOYER_TOKEN_STATUSES)[number];
  /** 1–100. Default: 20 */
  limit?: number;
  cursor?: string;
}

export interface DeployerActivityParams extends DeployerAddressParams {
  /** Omit for every type. */
  types?: DeployerActivityType | DeployerActivityType[];
  /** Only events for this token. Dev trades are then read for this token in full. */
  mint?: string;
  /** 1–200. Default: 50 */
  limit?: number;
  cursor?: string;
}

export interface TokenDeployerParams {
  blockchain: DeployerChain;
  mint: string;
}

export interface DeployerLeaderboardParams {
  blockchain: DeployerChain;
  /** Default: tier (tier, then migrations) */
  sort?: DeployerLeaderboardSort;
  /** Default: 30d. Only deployers who launched in the period are ranked. */
  period?: DeployerPeriod;
  /** Only these tiers, for example ['elite', 'good']. */
  tier?: DeployerTier | DeployerTier[];
  /** 1–100. Default: 50 */
  limit?: number;
}

export interface DeployerFeedParams {
  blockchain: DeployerChain;
  /** Default: all */
  event?: 'all' | DeployerEvent;
  /** Only deployers at this tier or better. Default: all */
  min_tier?: DeployerMinTier;
  /** Also list tokens bonded the moment they launched. Default: false */
  include_instant?: boolean;
  /** 1–100. Default: 20 */
  limit?: number;
  cursor?: string;
}

function assertDeployerChain(chain: string): void {
  if (!(DEPLOYER_CHAINS as readonly string[]).includes(chain)) {
    throw new BadRequestError(`Deployers are available on ${DEPLOYER_CHAINS.join(', ')} only, not '${chain}'`, {
      code: 'invalid_parameter',
      parameter: 'blockchain',
      allowed: [...DEPLOYER_CHAINS],
    });
  }
}

function assertOne(value: string | undefined, allowed: readonly string[], parameter: string): void {
  if (value !== undefined && !allowed.includes(value)) {
    throw new BadRequestError(`Unknown ${parameter} '${value}'`, {
      code: 'invalid_parameter',
      parameter,
      allowed: [...allowed],
    });
  }
}

/** Walks a cursor-paginated deployer route and yields the items under `key`. */
async function* iterateItems<T, D>(
  fetchPage: (cursor: string | undefined) => Promise<Envelope<D>>,
  items: (data: D) => T[],
  cursor: string | undefined,
  maxPages: number,
): AsyncGenerator<T, void, void> {
  for (let i = 0; i < maxPages; i++) {
    const page = await fetchPage(cursor);
    for (const item of items(page.data) ?? []) yield item;
    cursor = page.pagination?.next_cursor ?? undefined;
    if (!page.pagination?.has_more || !cursor) return;
  }
}

/**
 * Token deployers: the wallets that create tokens, with tier, bond rate,
 * launch history, the dev's own trading, creator fees and KOL buys.
 * Chains: solana, bnb, base, eth, rh.
 *
 * For launches and migrations as they happen, subscribe to
 * { stream: 'deployer' } on the realtime client.
 */
export class DeployersResource extends Resource {
  /** GET /v1/deployers/profile — tier, launch and bonding stats, performance, dev trading, fees, funding. */
  profile(params: DeployerAddressParams): Promise<DeployerProfile> {
    assertDeployerChain(params.blockchain);
    return this.client.get<DeployerProfile>('/deployers/profile', { ...params });
  }

  profileRaw(params: DeployerAddressParams): Promise<Envelope<DeployerProfile>> {
    assertDeployerChain(params.blockchain);
    return this.client.getRaw<DeployerProfile>('/deployers/profile', { ...params });
  }

  /** GET /v1/deployers/tokens — every token the deployer created, newest first. */
  tokens(params: DeployerTokensParams): Promise<DeployerTokensResponse> {
    return this.tokensRaw(params).then((env) => env.data);
  }

  /** Like tokens(), with pagination (next_cursor) and meta. */
  tokensRaw(params: DeployerTokensParams): Promise<Envelope<DeployerTokensResponse>> {
    assertDeployerChain(params.blockchain);
    assertOne(params.status, DEPLOYER_TOKEN_STATUSES, 'status');
    return this.client.getRaw<DeployerTokensResponse>('/deployers/tokens', { ...params });
  }

  /** Walks every page: for await (const token of client.deployers.iterateTokens({ ... })) */
  iterateTokens(params: DeployerTokensParams, maxPages = 100): AsyncGenerator<DeployerToken, void, void> {
    assertDeployerChain(params.blockchain);
    assertOne(params.status, DEPLOYER_TOKEN_STATUSES, 'status');
    return iterateItems((cursor) => this.tokensRaw({ ...params, cursor }), (d) => d.tokens, params.cursor, maxPages);
  }

  /**
   * GET /v1/deployers/activity — launches, migrations, dev buys and sells,
   * transfers and fee claims, newest first.
   */
  activity(params: DeployerActivityParams): Promise<DeployerActivityResponse> {
    return this.activityRaw(params).then((env) => env.data);
  }

  /** Like activity(), with pagination (next_cursor) and meta. */
  activityRaw(params: DeployerActivityParams): Promise<Envelope<DeployerActivityResponse>> {
    return this.client.getRaw<DeployerActivityResponse>('/deployers/activity', activityQuery(params));
  }

  /** Walks every page: for await (const event of client.deployers.iterateActivity({ ... })) */
  iterateActivity(params: DeployerActivityParams, maxPages = 100): AsyncGenerator<DeployerActivityEvent, void, void> {
    activityQuery(params);
    return iterateItems((cursor) => this.activityRaw({ ...params, cursor }), (d) => d.events, params.cursor, maxPages);
  }

  /** GET /v1/tokens/deployer — who created this token. Same as client.tokens.deployer(). */
  forToken(params: TokenDeployerParams): Promise<TokenDeployerResponse> {
    assertDeployerChain(params.blockchain);
    return this.client.get<TokenDeployerResponse>('/tokens/deployer', { ...params });
  }

  /** GET /v1/deployers/leaderboard — the best deployers for a period. */
  leaderboard(params: DeployerLeaderboardParams): Promise<DeployerLeaderboardResponse> {
    return this.client.get<DeployerLeaderboardResponse>('/deployers/leaderboard', leaderboardQuery(params));
  }

  leaderboardRaw(params: DeployerLeaderboardParams): Promise<Envelope<DeployerLeaderboardResponse>> {
    return this.client.getRaw<DeployerLeaderboardResponse>('/deployers/leaderboard', leaderboardQuery(params));
  }

  /** GET /v1/deployers/feed — recent launches and migrations with the deployer card. */
  feed(params: DeployerFeedParams): Promise<DeployerFeedResponse> {
    return this.feedRaw(params).then((env) => env.data);
  }

  /** Like feed(), with pagination (next_cursor) and meta. */
  feedRaw(params: DeployerFeedParams): Promise<Envelope<DeployerFeedResponse>> {
    return this.client.getRaw<DeployerFeedResponse>('/deployers/feed', feedQuery(params));
  }

  /** Walks every page: for await (const event of client.deployers.iterateFeed({ ... })) */
  iterateFeed(params: DeployerFeedParams, maxPages = 100): AsyncGenerator<DeployerFeedEvent, void, void> {
    feedQuery(params);
    return iterateItems((cursor) => this.feedRaw({ ...params, cursor }), (d) => d.events, params.cursor, maxPages);
  }
}

function activityQuery(params: DeployerActivityParams): Query {
  assertDeployerChain(params.blockchain);
  const q: Query = { ...(params as unknown as Record<string, QueryValue>) };
  q.types = assertChoices(params.types, DEPLOYER_ACTIVITY_TYPES, 'types');
  return q;
}

function leaderboardQuery(params: DeployerLeaderboardParams): Query {
  assertDeployerChain(params.blockchain);
  assertOne(params.sort, DEPLOYER_LEADERBOARD_SORTS, 'sort');
  assertOne(params.period, DEPLOYER_PERIODS, 'period');
  const q: Query = { ...(params as unknown as Record<string, QueryValue>) };
  q.tier = assertChoices(params.tier, DEPLOYER_TIERS, 'tier');
  return q;
}

function feedQuery(params: DeployerFeedParams): Query {
  assertDeployerChain(params.blockchain);
  assertOne(params.event, ['all', ...DEPLOYER_EVENTS], 'event');
  assertOne(params.min_tier, DEPLOYER_MIN_TIERS, 'min_tier');
  return { ...params };
}

// ═══════════════════════════════════════════════════════════════════════════
//  REALTIME (WEBSOCKET GATEWAY)
// ═══════════════════════════════════════════════════════════════════════════

export type StreamName = 'tx' | 'count' | 'signal' | 'bundle' | 'holder' | 'balance' | 'call' | 'deployer';

export interface GatewayEnvelope<T = unknown> {
  success: boolean;
  channel: string;
  event: string;
  data: T;
  meta?: { request_id?: string; version?: string; timestamp?: string };
}

export interface GatewayAck {
  success: boolean;
  type: string;
  stream?: StreamName;
  channel?: string;
  filters?: unknown;
  warnings?: string[];
  message?: string;
  /** Reply to listSubscriptions(): channel names for the core streams, filter objects for signal, bundle, holder, call and deployer. */
  subscriptions?: Array<string | Record<string, unknown>>;
  /** Reply to listSubscriptions('marketcap'). */
  tokens?: string[];
  count?: number;
}

/**
 * tx: trades by tracked wallets. Event: position_update
 *
 * Unlike the REST endpoints, these events carry market cap and unrealized PNL
 * on every chain, not just Solana.
 */
export interface TxSubscription<C extends Chain = Chain> {
  stream: 'tx';
  blockchain: C;
  type: WalletTypeFor<C>;
  /** Mint or contract address, or '*' for all. Default: '*' */
  token?: string;
}

/** count: number of buying wallets per token. Event: wallet_count */
export interface CountSubscription {
  stream: 'count';
  blockchain: Chain;
  token?: string;
}

/** Filter block for one wallet type on the signal stream. */
export interface SignalTypeBlock {
  /** Minimum buy value per wallet in native currency. */
  min_buy?: number;
  /** Upper bound per wallet. */
  max_wallet_buy?: number;
  /** Entry thresholds, up to 3 values, for example [3, 5, 10]. */
  entry_at?: number[];
  /** Exit thresholds as remaining holders, up to 2 values, descending. */
  exit_at?: number[];
}

/** signal: cluster, entry and exit signals. Event: signal */
export interface SignalSubscription {
  stream: 'signal';
  blockchain: Chain;
  token?: string;
  kol?: SignalTypeBlock;
  /** Unavailable on eth. The server rejects the subscription. */
  smart?: SignalTypeBlock;
  include_wallets?: string[];
  exclude_wallets?: string[];
  min_win_rate?: number;
}

/** bundle: KOL bundles. Events: init, kol_bundle. Solana only. */
export interface BundleSubscription {
  stream: 'bundle';
  blockchain?: 'solana';
  token?: string;
  /** events sends real detections only, full adds market cap driven updates. */
  mode?: 'events' | 'full';
  /** Between 1 and 30. Throttles market cap updates when mode is 'full'. */
  mc_interval?: number;
}

/** holder: holder balances for a token. Events: init, holder_update, position_update */
export interface HolderSubscription<C extends Chain = Chain> {
  stream: 'holder';
  blockchain: C;
  token?: string;
  /** Default: every wallet type of that chain. */
  wallet_types?: WalletTypeFor<C>[];
}

/** balance: native balance of a wallet. Events: init, balance_update */
export interface BalanceSubscription<C extends Chain = Chain> {
  stream: 'balance';
  blockchain: C;
  wallet: string;
  wallet_types?: WalletTypeFor<C>[];
}

/**
 * call: the curated CabalSpy calls, the moment they go to Discord. Event: call
 * (data is a Call without performance).
 */
export interface CallSubscription {
  stream: 'call';
  /** '*' for every chain. Default: '*' */
  blockchain?: CallChain | '*';
  /** Default: every tier. */
  tiers?: CallTier[];
}

/**
 * deployer: token launches and migrations with the deployer's tier and track
 * record. Events: launch, migration (data is DeployerStreamData). One
 * subscription per chain: subscribing to the same chain again replaces its
 * filters. Each delivered event costs 1 credit.
 */
export interface DeployerSubscription {
  stream: 'deployer';
  /** '*' for every chain. Default: '*' */
  blockchain?: DeployerChain | '*';
  /** Default: both. */
  events?: DeployerEvent[];
  /** Only deployers at this tier or better. Default: all */
  min_tier?: DeployerMinTier;
  /** Only these deployer wallets, up to 500. */
  deployers?: string[];
  /** Also send migrations of tokens bonded the moment they launched. Default: false */
  include_instant?: boolean;
}

/**
 * Distributed across every chain so the chain/type pairing is enforced inside
 * subscribe() too. Without the mapped type, WalletTypeFor<Chain> would collapse
 * into the union of all types and { blockchain: 'base', type: 'whale' } would
 * be accepted.
 */
export type Subscription =
  | { [C in Chain]: TxSubscription<C> }[Chain]
  | CountSubscription
  | SignalSubscription
  | BundleSubscription
  | CallSubscription
  | DeployerSubscription
  | { [C in Chain]: HolderSubscription<C> }[Chain]
  | { [C in Chain]: BalanceSubscription<C> }[Chain];

export interface RealtimeOptions {
  /** Reconnect automatically. Default: true */
  reconnect?: boolean;
  /** Initial delay in ms, doubling up to maxReconnectDelay. Default: 1000 */
  reconnectDelay?: number;
  /** Default: 30_000 */
  maxReconnectDelay?: number;
  /** Ping interval in ms, 0 disables it. Default: 25_000 */
  pingInterval?: number;
  /** WebSocket implementation. On Node < 22, pass the `ws` package. */
  WebSocketImpl?: unknown;
}

type Handler<T> = (payload: T) => void;

interface MinimalWebSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
}

/**
 * Realtime client for the gateway.
 *
 *   const rt = client.realtime();
 *   rt.on('position_update', tx => console.log(tx));
 *   await rt.connect();
 *   rt.subscribe({ stream: 'tx', blockchain: 'solana', type: 'kol' });
 *
 * Subscriptions are remembered and re-sent automatically after a reconnect.
 */
export class CabalSpyRealtime {
  private ws: MinimalWebSocket | null = null;
  private readonly opts: Required<Omit<RealtimeOptions, 'WebSocketImpl'>> & { WebSocketImpl?: unknown };
  private readonly subs = new Map<string, Subscription>();
  private readonly handlers = new Map<string, Set<Handler<never>>>();
  private reconnectAttempt = 0;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private closedByUser = false;

  constructor(
    private readonly wsUrl: string,
    private readonly apiKey: string,
    options: RealtimeOptions = {},
  ) {
    this.opts = {
      reconnect: options.reconnect ?? true,
      reconnectDelay: options.reconnectDelay ?? 1_000,
      maxReconnectDelay: options.maxReconnectDelay ?? 30_000,
      pingInterval: options.pingInterval ?? 25_000,
      WebSocketImpl: options.WebSocketImpl,
    };
  }

  /**
   * Realtime client on the public demo key: 1 connection per IP, at most 3
   * subscriptions, events 15 minutes late, session closed after 30 minutes.
   * Each connection counts as one request against the daily demo budget.
   */
  static demo(options: RealtimeOptions = {}, wsUrl: string = DEFAULT_WS_URL): CabalSpyRealtime {
    return new CabalSpyRealtime(wsUrl.replace(/\/+$/, ''), DEMO_API_KEY, options);
  }

  /**
   * Registers an event handler. Gateway events:
   *   position_update | wallet_count | signal | kol_bundle | holder_update |
   *   balance_update | init | call | launch | migration
   * SDK events: 'open' | 'close' | 'error' | 'ack' | 'message'
   */
  on<T = unknown>(event: string, handler: Handler<T>): this {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as Handler<never>);
    return this;
  }

  off(event: string, handler: Handler<never>): this {
    this.handlers.get(event)?.delete(handler);
    return this;
  }

  private emit(event: string, payload: unknown): void {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const h of set) {
      try {
        (h as Handler<unknown>)(payload);
      } catch (err) {
        // A throwing handler must not take down the connection.
        if (event !== 'error') this.emit('error', err);
      }
    }
  }

  /** Connects and resolves once the gateway has sent 'connected'. */
  connect(): Promise<void> {
    this.closedByUser = false;
    const WS = (this.opts.WebSocketImpl ?? (globalThis as { WebSocket?: unknown }).WebSocket) as
      | (new (url: string) => MinimalWebSocket)
      | undefined;
    if (!WS) {
      return Promise.reject(
        new ConnectionError(
          'No WebSocket implementation found. On Node < 22, run `npm i ws` and pass { WebSocketImpl: WebSocket }.',
          { code: 'no_websocket' },
        ),
      );
    }

    const url = `${this.wsUrl}/?apiKey=${encodeURIComponent(this.apiKey)}`;

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const ws = new WS(url);
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempt = 0;
        this.startPing();
        this.emit('open', undefined);
        // Restore subscriptions after a reconnect.
        for (const sub of this.subs.values()) this.send({ op: 'subscribe', ...sub });
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        this.emit('message', msg);

        const event = typeof msg.event === 'string' ? msg.event : null;
        const type = typeof msg.type === 'string' ? msg.type : null;

        if (event) {
          this.emit(event, msg);
          return;
        }
        if (
          type === 'subscribed' ||
          type === 'unsubscribed' ||
          type === 'connected' ||
          (type !== null && /(^|_)subscriptions$/.test(type))
        ) {
          this.emit('ack', msg as unknown as GatewayAck);
          return;
        }
        if (type === 'error' || msg.success === false) {
          this.emit(
            'error',
            new CabalSpyError(String(msg.message ?? 'Gateway error'), { code: 'gateway_error' }),
          );
        }
      };

      ws.onerror = (ev) => {
        const err = new ConnectionError(`WebSocket error connecting to ${this.wsUrl}: ${describeWsEvent(ev)}`, {
          code: 'ws_error',
        });
        this.emit('error', err);
        if (!settled) {
          settled = true;
          reject(err);
        }
      };

      ws.onclose = (ev) => {
        this.stopPing();
        this.emit('close', ev);
        // Closing before the handshake completed usually means the server
        // rejected us. The close code says why, so surface it instead of
        // hanging on an unresolved promise.
        if (!settled) {
          settled = true;
          const e = ev as { code?: number; reason?: string };
          reject(
            new ConnectionError(
              `WebSocket closed before it opened (code ${e?.code ?? 'unknown'}${e?.reason ? `, ${e.reason}` : ''}). ` +
                `Code 1008 means the API key was rejected; 1006 usually means nothing is listening at ${this.wsUrl}.`,
              { code: 'ws_closed_early' },
            ),
          );
          return;
        }
        if (!this.closedByUser && this.opts.reconnect) this.scheduleReconnect();
      };
    });
  }

  private scheduleReconnect(): void {
    const delay = Math.min(
      this.opts.reconnectDelay * 2 ** this.reconnectAttempt,
      this.opts.maxReconnectDelay,
    );
    this.reconnectAttempt++;
    setTimeout(() => {
      if (this.closedByUser) return;
      this.connect().catch((err) => this.emit('error', err));
    }, delay + Math.random() * 250);
  }

  private startPing(): void {
    if (!this.opts.pingInterval) return;
    this.stopPing();
    this.pingTimer = setInterval(() => this.send({ op: 'ping' }), this.opts.pingInterval);
  }

  private stopPing(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  private send(payload: unknown): void {
    if (!this.ws || this.ws.readyState !== 1) return;
    this.ws.send(JSON.stringify(payload));
  }

  private static key(sub: Subscription): string {
    const s = sub as unknown as Record<string, unknown>;
    const chain = s.blockchain ?? 'solana';
    const target = s.token ?? s.wallet ?? '*';
    const type = s.type ?? (Array.isArray(s.wallet_types) ? s.wallet_types.join('+') : '');
    return `${sub.stream}:${chain}:${type}:${target}`;
  }

  /** Subscribes to a channel. Re-sent automatically after a reconnect. */
  subscribe(sub: Subscription): this {
    validateSubscription(sub);
    // bundle is Solana only, so send it explicitly rather than relying on
    // the server default. call and deployer default to every chain.
    const normalized: Subscription =
      sub.stream === 'bundle' ? ({ ...sub, blockchain: 'solana' } as Subscription)
        : sub.stream === 'call' || sub.stream === 'deployer'
          ? ({ ...sub, blockchain: sub.blockchain ?? '*' } as Subscription)
        : sub;
    this.subs.set(CabalSpyRealtime.key(normalized), normalized);
    this.send({ op: 'subscribe', ...normalized });
    return this;
  }

  /** Channel shorthand, for example 'tx.solana.kol.*' or 'bundle.solana.<MINT>'. */
  subscribeChannel(channel: string): this {
    this.send({ op: 'subscribe', channel });
    return this;
  }

  unsubscribe(sub: Subscription): this {
    const normalized: Subscription =
      (sub.stream === 'call' || sub.stream === 'deployer') && sub.blockchain === undefined
        ? ({ ...sub, blockchain: '*' } as Subscription)
        : sub;
    this.subs.delete(CabalSpyRealtime.key(normalized));
    this.send({ op: 'unsubscribe', ...normalized });
    return this;
  }

  /**
   * Asks the server for its list of subscriptions. The reply arrives as 'ack'
   * (type 'subscriptions', or e.g. 'deployer_subscriptions' when a stream is given).
   * Without a stream the server lists the tx, count and balance channels; signal,
   * bundle, holder, call and deployer subscriptions are listed per stream.
   */
  listSubscriptions(stream?: StreamName | 'marketcap'): this {
    this.send(stream ? { op: 'subscriptions', stream } : { op: 'subscriptions' });
    return this;
  }

  /** Closes the connection and disables reconnecting. */
  close(): void {
    this.closedByUser = true;
    this.stopPing();
    this.ws?.close(1000, 'client closed');
    this.ws = null;
  }
}

/** Pulls whatever detail the runtime attached to a websocket error event. */
function describeWsEvent(ev: unknown): string {
  if (!ev || typeof ev !== 'object') return 'no detail available';
  const e = ev as { message?: string; error?: { message?: string; code?: string }; type?: string };
  return (
    e.error?.message ??
    e.message ??
    (e.error?.code ? `errno ${e.error.code}` : undefined) ??
    e.type ??
    'no detail available'
  );
}

function validateSubscription(sub: Subscription): void {
  const s = sub as unknown as Record<string, unknown>;

  if (sub.stream === 'bundle') {
    const chain = (s.blockchain as string) ?? 'solana';
    if (chain !== 'solana') {
      throw new BadRequestError('The bundle stream is currently available for solana only', {
        code: 'invalid_parameter',
        parameter: 'blockchain',
        allowed: ['solana'],
      });
    }
    const interval = s.mc_interval as number | undefined;
    if (interval !== undefined && (interval < 1 || interval > 30)) {
      throw new BadRequestError('mc_interval must be between 1 and 30', {
        code: 'invalid_parameter',
        parameter: 'mc_interval',
      });
    }
    return;
  }

  if (sub.stream === 'call') {
    if (sub.blockchain !== undefined && sub.blockchain !== '*') {
      assertChoices(sub.blockchain, CALL_CHAINS, 'blockchain');
    }
    if (sub.tiers !== undefined) assertChoices(sub.tiers, CALL_TIERS, 'tiers');
    return;
  }

  if (sub.stream === 'deployer') {
    if (sub.blockchain !== undefined && sub.blockchain !== '*') assertDeployerChain(sub.blockchain);
    if (sub.events !== undefined) assertChoices(sub.events, DEPLOYER_EVENTS, 'events');
    assertOne(sub.min_tier, DEPLOYER_MIN_TIERS, 'min_tier');
    if (sub.deployers !== undefined && sub.deployers.length > DEPLOYER_STREAM_MAX_WALLETS) {
      throw new BadRequestError(
        `At most ${DEPLOYER_STREAM_MAX_WALLETS} deployers per subscription, received ${sub.deployers.length}`,
        { code: 'invalid_parameter', parameter: 'deployers' },
      );
    }
    return;
  }

  const chain = s.blockchain as Chain | undefined;
  if (!chain) {
    throw new BadRequestError(`Stream '${sub.stream}' requires blockchain`, {
      code: 'missing_parameter',
      parameter: 'blockchain',
      allowed: [...CHAINS],
    });
  }
  if (!(CHAINS as readonly string[]).includes(chain)) {
    throw new BadRequestError(`Unknown blockchain '${chain}'`, {
      code: 'invalid_parameter',
      parameter: 'blockchain',
      allowed: [...CHAINS],
    });
  }

  if (sub.stream === 'tx') {
    const type = s.type as string;
    if (!walletTypeIsValid(chain, type)) {
      throw new BadRequestError(`${chain} supports only: ${WALLET_TYPES_BY_CHAIN[chain].join(', ')}`, {
        code: 'invalid_parameter',
        parameter: 'type',
        allowed: [...WALLET_TYPES_BY_CHAIN[chain]],
      });
    }
  }

  if (sub.stream === 'balance' && !s.wallet) {
    throw new BadRequestError("Stream 'balance' requires wallet", {
      code: 'missing_parameter',
      parameter: 'wallet',
    });
  }
}

export * from './types';
import type {
  WalletTrackerResponse, TokenStatsResponse, SignalsResponse, ClusterSignal,
  TransactionsListResponse,
} from './types';

export default CabalSpy;
