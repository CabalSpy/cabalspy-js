/**
 * CabalSpy SDK — multichain KOL, smart money, whale and token deployer tracking.
 *
 * Covers wallets, tokens, trades, signals, calls, deployers and webhooks over
 * REST, plus the eight streams of the realtime gateway.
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
 * Chains for which the token endpoints of the REST API return market cap and
 * price: all of them. A single value can still be null when no price is known.
 * For unrealized PNL see UNREALIZED_PNL_CHAINS_REST.
 */
export const MARKETCAP_CHAINS_REST: readonly Chain[] = [...CHAINS];

/** @deprecated Renamed to MARKETCAP_CHAINS_REST. */
export const MARKETCAP_CHAINS: readonly Chain[] = MARKETCAP_CHAINS_REST;

/**
 * Chains for which the REST API fills `unrealized_pnl_*` and `remaining_*` of a
 * position. On the other chains these fields are null on REST. The websocket
 * gateway fills them on every chain.
 */
export const UNREALIZED_PNL_CHAINS_REST: readonly Chain[] = ['solana'];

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
  /** Unix seconds at which the limit resets. Limits count requests per second. */
  reset: number | null;
}

/** Response body plus the metadata carried in HTTP headers. */
export interface Envelope<T> extends ApiResponse<T> {
  rateLimit: RateLimitInfo;
  status: number;
  /** Credits this request cost (X-Credits-Charged header), null when the server did not say. */
  creditsCharged?: number | null;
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
/** 404 — wallet_not_found / token_not_found / deployer_not_found / webhook_not_found */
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
/** An incoming webhook did not pass verifyWebhookSignature(). `code` says why. */
export class WebhookVerificationError extends CabalSpyError {}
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
   * `@x402/fetch` and `@x402/svm` are installed with this package. An API key still takes precedence when both are set,
   * so an existing integration never starts spending unexpectedly.
   */
  payments?: typeof globalThis.fetch;
}

const DEFAULT_BASE_URL = 'https://api.cabalspy.xyz/v1';
const DEFAULT_WS_URL = 'wss://stream.cabalspy.xyz';
const SDK_VERSION = '0.10.0';

type QueryValue = string | number | boolean | undefined | null;
type Query = Record<string, QueryValue>;

export interface RequestOptions {
  /**
   * 'always' (default) repeats a request after 429, 5xx and network errors.
   * 'rate-limit' repeats it after 429 only. Use it for requests that must not
   * run twice, because after a timeout the first one may have worked.
   */
  retry?: 'always' | 'rate-limit';
}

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

  /** Credits the most recent successful request cost, null when unknown. */
  lastCreditsCharged: number | null = null;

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
  readonly snipers: SnipersResource;
  readonly webhooks: WebhooksResource;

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
    this.snipers = new SnipersResource(this);
    this.webhooks = new WebhooksResource(this);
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
  async postRaw<T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<Envelope<T>> {
    return this.request<T>('POST', path, body, options);
  }

  /** POST returning only the data payload. */
  async post<T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
    return (await this.postRaw<T>(path, body, options)).data;
  }

  /** PATCH returning the full envelope. */
  async patchRaw<T>(path: string, body: unknown, options: RequestOptions = {}): Promise<Envelope<T>> {
    return this.request<T>('PATCH', path, body, options);
  }

  /** PATCH returning only the data payload. */
  async patch<T>(path: string, body: unknown, options: RequestOptions = {}): Promise<T> {
    return (await this.patchRaw<T>(path, body, options)).data;
  }

  /** DELETE returning the full envelope. */
  async deleteRaw<T>(path: string, options: RequestOptions = {}): Promise<Envelope<T>> {
    return this.request<T>('DELETE', path, undefined, options);
  }

  /** DELETE returning only the data payload. */
  async delete<T>(path: string, options: RequestOptions = {}): Promise<T> {
    return (await this.deleteRaw<T>(path, options)).data;
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
    options: RequestOptions = {},
  ): Promise<Envelope<T>> {
    const rateLimitOnly = options.retry === 'rate-limit';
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
        if (rateLimitOnly) throw lastError;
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

        const retryable = isRetryable(error) && (!rateLimitOnly || error instanceof RateLimitError);
        if (retryable && attempt < this.maxRetries) {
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
      const creditsCharged = parseIntHeader(res.headers, 'X-Credits-Charged');
      this.lastCreditsCharged = creditsCharged;
      return { ...env, rateLimit, status: res.status, creditsCharged };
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
  /** Optional. The API finds the wallet type from the address. */
  type?: WalletType;
  /** Server default is 500, maximum 1000. */
  limit?: number;
  cursor?: string;
}

/** Wallet types that have swaps and transfers. */
export type MoveWalletType = 'kol' | 'smart';

export const MOVE_CATEGORIES: readonly MoveCategory[] = ['swap', 'transfer', 'liquidity', 'other'];

interface MovementsBase {
  blockchain: Chain;
  /** One category or several. */
  category: MoveCategory | MoveCategory[];
  /** Maximum 200. */
  limit?: number;
  /** next_cursor from the previous page. */
  cursor?: string;
}

export interface WalletMovementsParams extends MovementsBase {
  address: string;
}

export interface TokenMovementsParams extends MovementsBase {
  mint: string;
  /** Default: kol and smart. */
  type?: MoveWalletType;
}

export interface FeedMovementsParams extends MovementsBase {
  type: MoveWalletType;
  mint?: string;
  /** Only the last N seconds or minutes, up to 60 minutes. Leave both out for the newest moves. */
  seconds?: number;
  minutes?: number;
}

function moveQuery(params: MovementsBase & { type?: string }): Query {
  if (params.type !== undefined) assertChoices(params.type, ['kol', 'smart'], 'type');
  const category = assertChoices(params.category, MOVE_CATEGORIES, 'category');
  if (!category) {
    throw new BadRequestError('category must not be empty', { code: 'missing_parameter', parameter: 'category', allowed: [...MOVE_CATEGORIES] });
  }
  return { ...(params as unknown as Record<string, QueryValue>), category };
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
    assertChainType(params.blockchain, params.type);
    return this.client.get('/wallets/history', { ...params });
  }

  historyRaw(params: WalletHistoryParams): Promise<Envelope<unknown>> {
    assertChainType(params.blockchain, params.type);
    return this.client.getRaw('/wallets/history', { ...params });
  }

  /**
   * GET /v1/wallets/history with `category` — what one wallet did besides trading.
   * Swaps, transfers, liquidity and other moves instead of trades, newest first. KOL and smart money wallets.
   */
  movements(params: WalletMovementsParams): Promise<MovementsResponse> {
    return this.movementsRaw(params).then((r) => r.data);
  }

  /** Like movements(), with pagination (next_cursor) and meta. */
  movementsRaw(params: WalletMovementsParams): Promise<Envelope<MovementsResponse>> {
    return this.client.getRaw<MovementsResponse>('/wallets/history', moveQuery(params));
  }

  /** Follows next_cursor and yields pages. Each page costs 10 credits. */
  iterateMovements(params: WalletMovementsParams): AsyncGenerator<Envelope<MovementsResponse>, void, void> {
    return this.client.pages((cursor) => this.movementsRaw({ ...params, cursor: cursor ?? params.cursor }));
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

  /**
   * POST /v1/wallets/classify — is each of up to 100 wallets a sniper, KOL,
   * smart money wallet or deployer? Chains: solana, bnb, base, eth, rh.
   */
  classify(params: ClassifyWalletsParams): Promise<ClassifyWalletsResponse> {
    assertSniperChain(params.blockchain);
    assertListSize(params.addresses, CLASSIFY_MAX_ADDRESSES, 'addresses');
    return this.client.post<ClassifyWalletsResponse>('/wallets/classify', params);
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
   * GET /v1/tokens/transactions with `category` — moves of one token.
   * Swaps, transfers, liquidity and other moves instead of trades, newest first. KOL and smart money wallets.
   */
  movements(params: TokenMovementsParams): Promise<MovementsResponse> {
    return this.movementsRaw(params).then((r) => r.data);
  }

  /** Like movements(), with pagination (next_cursor) and meta. */
  movementsRaw(params: TokenMovementsParams): Promise<Envelope<MovementsResponse>> {
    return this.client.getRaw<MovementsResponse>('/tokens/transactions', moveQuery(params));
  }

  /** Follows next_cursor and yields pages. Each page costs 10 credits. */
  iterateMovements(params: TokenMovementsParams): AsyncGenerator<Envelope<MovementsResponse>, void, void> {
    return this.client.pages((cursor) => this.movementsRaw({ ...params, cursor: cursor ?? params.cursor }));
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

  /**
   * GET /v1/tokens/almost-bonded — tokens close to completing their bonding
   * curve, with progress, speed, estimated minutes left and the deployer's
   * record. Chains: solana, bnb, rh.
   */
  almostBonded(params: AlmostBondedParams): Promise<AlmostBondedResponse> {
    return this.almostBondedRaw(params).then((env) => env.data);
  }

  almostBondedRaw(params: AlmostBondedParams): Promise<Envelope<AlmostBondedResponse>> {
    return this.client.getRaw<AlmostBondedResponse>('/tokens/almost-bonded', almostBondedQuery(params));
  }

  /**
   * GET /v1/tokens/snipers — the snipers of one token with entry, holding and
   * PnL, plus a summary of all of them. Chains: solana, bnb, base, eth, rh.
   */
  snipers(params: TokenSnipersParams): Promise<TokenSnipersResponse> {
    return this.snipersRaw(params).then((env) => env.data);
  }

  /** Like snipers(), with pagination (next_cursor) and meta. */
  snipersRaw(params: TokenSnipersParams): Promise<Envelope<TokenSnipersResponse>> {
    return this.client.getRaw<TokenSnipersResponse>(
      '/tokens/snipers',
      sniperQuery(params, { status: SNIPER_STATUSES, class: SNIPER_CLASSES, sort: TOKEN_SNIPERS_SORTS, include: ['trades'] }),
    );
  }

  /** GET /v1/tokens/first-buyers — the first 100 buyers of a token: dev, snipers, same-block groups and early buyers. */
  firstBuyers(params: FirstBuyersParams): Promise<FirstBuyersResponse> {
    return this.firstBuyersRaw(params).then((env) => env.data);
  }

  /** Like firstBuyers(), with pagination (next_cursor) and meta. */
  firstBuyersRaw(params: FirstBuyersParams): Promise<Envelope<FirstBuyersResponse>> {
    return this.client.getRaw<FirstBuyersResponse>(
      '/tokens/first-buyers',
      sniperQuery(params, { role: FIRST_BUYER_ROLES, status: SNIPER_STATUSES }),
    );
  }

  /** GET /v1/tokens/snipers/chart — supply held and volume traded by the snipers of a token over time. */
  sniperChart(params: SniperChartParams): Promise<SniperChartResponse> {
    return this.client
      .getRaw<SniperChartResponse>('/tokens/snipers/chart', sniperQuery(params, { interval: SNIPER_CHART_INTERVALS }))
      .then((env) => env.data);
  }

  /** POST /v1/tokens/snipers/batch — the sniper summary of up to 50 tokens in one request. */
  snipersBatch(params: TokenSnipersBatchParams): Promise<TokenSnipersBatchResponse> {
    assertSniperChain(params.blockchain);
    assertListSize(params.mints, SNIPERS_BATCH_MAX_MINTS, 'mints');
    return this.client.post<TokenSnipersBatchResponse>('/tokens/snipers/batch', params);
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

  /**
   * GET /v1/transactions/latest (or /timerange with seconds or minutes) with `category`.
   * Swaps, transfers, liquidity and other moves instead of trades, newest first. KOL and smart money wallets.
   */
  movements(params: FeedMovementsParams): Promise<MovementsResponse> {
    return this.movementsRaw(params).then((r) => r.data);
  }

  /** Like movements(), with pagination (next_cursor) and meta. */
  movementsRaw(params: FeedMovementsParams): Promise<Envelope<MovementsResponse>> {
    const path = params.seconds || params.minutes ? '/transactions/timerange' : '/transactions/latest';
    return this.client.getRaw<MovementsResponse>(path, moveQuery(params));
  }

  /** Follows next_cursor and yields pages. Each page costs 10 credits. */
  iterateMovements(params: FeedMovementsParams): AsyncGenerator<Envelope<MovementsResponse>, void, void> {
    return this.client.pages((cursor) => this.movementsRaw({ ...params, cursor: cursor ?? params.cursor }));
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
  /** 'low', 'medium', 'high' or 'verified'. `number` stays in the type for older code. */
  confidence: string | number | null;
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

/** Chains with curated calls. Base and Elysium have none. */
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
  /** Price 30 seconds, 1 minute, 5 minutes and 1 hour after the call, divided by the price at the call. */
  multiple_30s?: number | null;
  multiple_1m?: number | null;
  multiple_5m?: number | null;
  multiple_1h?: number | null;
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

/** Chains whose launchpads have a bonding curve that can be followed. */
export const ALMOST_BONDED_CHAINS = ['solana', 'bnb', 'rh'] as const;
export type AlmostBondedChain = (typeof ALMOST_BONDED_CHAINS)[number];

/**
 * Deployer tiers, best first. `unrated` means no launches on a launchpad whose
 * curve can be checked on chain. `rugger` means more than 75% of all launches
 * rugged, whatever the bond rate. The tiers from elite to new come from the
 * bond history and exist on solana, bnb and rh; on base and eth a deployer is
 * unrated or rugger.
 * See https://docs.cabalspy.xyz/deployer-profile#deployer-tiers
 */
export const DEPLOYER_TIERS = ['elite', 'good', 'moderate', 'rising', 'cold', 'new', 'unrated', 'rugger'] as const;
export type DeployerTier = (typeof DEPLOYER_TIERS)[number];

/** Minimum tier filter for the feed, almost bonded tokens, webhooks and the deployer stream. 'all' means everyone. */
export const DEPLOYER_MIN_TIERS = ['all', 'elite', 'good', 'moderate', 'rising', 'cold', 'new'] as const;
export type DeployerMinTier = (typeof DEPLOYER_MIN_TIERS)[number];

export type DeployerTierConfidence = 'high' | 'medium' | 'low';

/**
 * bonding: still on the launchpad curve. migrated: moved to a DEX pool.
 * unconfirmed: the launchpad reported a bond the pool data does not confirm yet.
 * unknown: the launchpad's curve cannot be checked on chain.
 * no_curve: the launchpad starts tokens directly in a DEX pool.
 * no_launchpad: created directly on a DEX.
 * The last three are not part of the bond rate.
 */
export type DeployerTokenStatus = 'bonding' | 'migrated' | 'unconfirmed' | 'unknown' | 'no_curve' | 'no_launchpad';
export const DEPLOYER_TOKEN_STATUSES = [
  'all', 'migrated', 'bonding', 'unconfirmed', 'unknown', 'no_curve', 'no_launchpad',
] as const;

export const DEPLOYER_ACTIVITY_TYPES = [
  'launch', 'migration', 'dev_buy', 'dev_sell', 'dev_transfer_in', 'dev_transfer_out', 'fee_claim',
] as const;
export type DeployerActivityType = (typeof DEPLOYER_ACTIVITY_TYPES)[number];

export const DEPLOYER_LEADERBOARD_SORTS = ['tier', 'migrated', 'bond_rate', 'recent'] as const;
export type DeployerLeaderboardSort = (typeof DEPLOYER_LEADERBOARD_SORTS)[number];

export const DEPLOYER_PERIODS = ['7d', '30d', '90d', 'all'] as const;
export type DeployerPeriod = (typeof DEPLOYER_PERIODS)[number];

/** Periods of deployers.stats(). */
export const DEPLOYER_STATS_PERIODS = ['24h', '7d', '30d', 'all'] as const;
export type DeployerStatsPeriod = (typeof DEPLOYER_STATS_PERIODS)[number];

/** Tiers deployers.bestTokens() can be filtered by. 'all' means these four. */
export const BEST_TOKENS_TIERS = ['elite', 'good', 'moderate', 'rising'] as const;
export type BestTokensTier = (typeof BEST_TOKENS_TIERS)[number];

export const BEST_TOKENS_SORTS = ['ath', 'multiple', 'after_bond'] as const;
export type BestTokensSort = (typeof BEST_TOKENS_SORTS)[number];

export const ALMOST_BONDED_SORTS = ['progress', 'velocity', 'eta', 'newest'] as const;
export type AlmostBondedSort = (typeof ALMOST_BONDED_SORTS)[number];

/** Events on the deployer feed (REST). */
export const DEPLOYER_FEED_EVENTS = ['launch', 'migration'] as const;
export type DeployerFeedEventType = (typeof DEPLOYER_FEED_EVENTS)[number];

/** Events on the deployer stream. dev_buy and dev_sell are only sent when you list them. */
export const DEPLOYER_EVENTS = ['launch', 'migration', 'dev_buy', 'dev_sell'] as const;
export type DeployerEvent = (typeof DEPLOYER_EVENTS)[number];

/** Maximum deployer wallets in one deployer stream subscription. */
export const DEPLOYER_STREAM_MAX_WALLETS = 500;
/** Maximum token addresses in one deployer stream subscription. */
export const DEPLOYER_STREAM_MAX_MINTS = 500;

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

/** Rug and buyer counts, on the profile, the leaderboard and every deployer card. */
export interface DeployerRugStats {
  rug_count?: number;
  /** Checked tokens that reached $5K. Smaller ones have nothing to rug. */
  rug_checked_count?: number;
  /** Share of all launches. */
  rug_rate_pct?: number | null;
  migrated_rug_count?: number;
  /** Share of the migrated tokens. */
  migrated_rug_rate_pct?: number | null;
  tokens_with_tracked_buyers?: number;
  migrated_checked_count?: number;
  /** Migrated tokens that no tracked KOL or Smart Money wallet bought. */
  migrated_without_tracked_buyers?: number;
  migrated_without_tracked_buyers_pct?: number | null;
}

export interface DeployerBondingStats extends DeployerRugStats {
  /** Launches on a launchpad whose curve can be checked on chain. */
  launchpad_launches: number;
  migrated_count: number;
  bonding_count: number;
  unconfirmed_count: number;
  /** Launchpads whose curve cannot be checked on chain. Not in the bond rate. */
  unknown_count?: number;
  /** Launchpads that start tokens directly in a pool. Not in the bond rate. */
  no_curve_count?: number;
  /** Tokens that bonded within 60 seconds of launch. They count like any other bond. */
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
  /** Like a rug, but 50% to 90% of the rise was lost. */
  dump_count?: number;
  last_rug_at?: string | null;
  tracked_buyers_checked_count?: number;
}

/** 10 launches in a row. */
export interface DeployerStretch {
  launches: number;
  migrated_count: number;
  bond_rate_pct: number | null;
  from: string | null;
  to: string | null;
}

export interface DeployerStreaks {
  longest_migrated: number;
  longest_not_migrated: number;
  /** Null below 10 launchpad launches. */
  best_stretch: DeployerStretch | null;
  worst_stretch: DeployerStretch | null;
}

/** What happens to tokens after the bond. A value is null while no token is old enough for it. */
export interface AfterBondStats {
  tokens_measured: number;
  survival_rate_24h_pct: number | null;
  survival_rate_7d_pct: number | null;
  reached_2x_rate_24h_pct: number | null;
  reached_2x_rate_7d_pct: number | null;
  median_change_24h_pct: number | null;
  median_peak_multiple: number | null;
}

/** A GitHub account that creator fees are kept for. */
export interface FeeShareSocial {
  platform: string;
  user_id: string | number;
}

/** On how many pump.fun tokens the creator fees go to somebody else. */
export interface DeployerFeeSharingStats {
  tokens_checked: number;
  tokens_redirected: number;
  redirected_rate_pct: number | null;
  recipient_count?: number;
  top_recipients: Array<{ address: string; tokens: number; avg_share_pct: number | null; social: FeeShareSocial | null }>;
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
  /** Claims paid in other tokens. They are not part of the totals. */
  claims_in_other_tokens?: number;
  last_claim_at: string | null;
  /** false when not all fee claims could be read. The counts can then be null. */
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
  streaks?: DeployerStreaks | null;
  after_bond_stats?: AfterBondStats | null;
  fee_sharing_stats?: DeployerFeeSharingStats | null;
  /**
   * Parts that were still loading: market, ath, labels, creator_fees. They are
   * null or a little older in this answer. Ask again after a few seconds.
   */
  pending?: string[];
}

export interface DeployerTokenBonding {
  status: DeployerTokenStatus;
  /** 0 to 100. */
  progress: number | null;
  bonded_at: string | null;
  time_to_bond_minutes: number | null;
  /** Bonded within 60 seconds of launch. */
  instant: boolean | null;
  method: 'launchpad_milestone' | 'pool_migration' | null;
  /** The migration was seen as it happened. */
  detected_live?: boolean | null;
  pool: string | null;
  pool_address?: string | null;
  /** The bond is proven on chain. */
  verified?: boolean | null;
  /** The migration transaction, when known. */
  migration_tx?: string | null;
}

/** Rug check of one token. See https://docs.cabalspy.xyz/deployer-profile#rugs */
export interface DeployerTokenRug {
  /** small: never reached $5K. nodata: no price data. */
  status: 'rug' | 'dump' | 'clean' | 'small' | 'nodata';
  at: string | null;
  from_market_cap_usd: number | null;
  to_market_cap_usd: number | null;
  drop_pct: number | null;
  /** Share of the rise that was lost. */
  run_lost_pct: number | null;
  start_market_cap_usd: number | null;
  ath_market_cap_usd: number | null;
}

/** Who receives the creator fees of a pump.fun token. */
export interface DeployerTokenFeeSharing {
  /** false: everything goes to the creator. */
  shared: boolean;
  /** Share of the creator fees that does not go to the dev's wallet. */
  redirected_pct: number | null;
  /** The split cannot be changed any more. */
  locked: boolean | null;
  admin: string | null;
  recipients: Array<{ address: string; share_pct: number; is_deployer: boolean; social: FeeShareSocial | null }>;
  checked_at: string | null;
}

/** What happened to one token after its bond. Values are null until their time has passed. */
export interface DeployerTokenAfterBond {
  market_cap_at_bond_usd: number | null;
  market_cap_1h_usd: number | null;
  change_1h_pct: number | null;
  market_cap_6h_usd: number | null;
  change_6h_pct: number | null;
  market_cap_24h_usd: number | null;
  change_24h_pct: number | null;
  market_cap_7d_usd: number | null;
  change_7d_pct: number | null;
  /** Not rugged and worth at least half of its market cap at the bond. */
  survived_24h: boolean | null;
  survived_7d: boolean | null;
  /** Highest market cap in the 7 days after the bond. */
  peak_market_cap_usd: number | null;
  peak_multiple: number | null;
  peak_minutes_after_bond: number | null;
  reached_2x: boolean | null;
  minutes_to_2x: number | null;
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
  /** The liquidity of a migrated token is gone. The market cap is then 0. */
  pool_empty?: boolean | null;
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
  /** Market cap of the very first trade. */
  start_market_cap_usd?: number | null;
  /** Null while the token was not checked yet. */
  rug?: DeployerTokenRug | null;
  /** Null for tokens that were not read yet, and outside pump.fun. */
  fee_sharing?: DeployerTokenFeeSharing | null;
  /** Null for tokens that did not bond, and in the first hour after the bond. */
  after_bond?: DeployerTokenAfterBond | null;
  /** What the dev's wallet held within a minute after the launch. */
  deployer_balance_at_launch?: { amount: number | null; currency: Currency } | null;
}

/** GET /v1/deployers/tokens */
export interface DeployerTokensResponse {
  wallet: string;
  blockchain: DeployerChain;
  currency: Currency;
  tokens: DeployerToken[];
  /** Parts that were still loading: market or ath. */
  pending?: string[];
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
  /** Address of the token a trade was paid in or a fee was claimed in. Null for the native coin. */
  paid_in?: string | null;
  /** On migrations: the token bonded within 60 seconds of launch. */
  instant?: boolean | null;
  /** On migrations: the bond is proven on chain. */
  verified?: boolean | null;
  migration_tx?: string | null;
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
  dev_trades_scope: {
    tokens_read: string[];
    note: string;
    /** false while the trades of `pending_tokens` are still loading. Ask again after a few seconds. */
    complete?: boolean;
    pending_tokens?: string[];
  };
  events: DeployerActivityEvent[];
}

/** Compact deployer card, as returned by tokens/deployer, the feed and the stream. */
export interface DeployerCard extends DeployerRugStats {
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
    rug_status?: DeployerTokenRug['status'] | null;
  }>;
  /** Parts that were still loading: market, ath or labels. */
  pending?: string[];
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
    | 'recent_bond_rate_pct' | 'median_time_to_bond_minutes' | 'last_bond_at' | 'trend' | 'dump_count'
  > & DeployerRugStats;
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
  /** When this ranking was made. */
  updated_at?: string;
}

/** One launch or migration, on the feed (REST) and as `data` on the deployer stream. */
export interface DeployerFeedEvent {
  event: DeployerFeedEventType;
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
  event: DeployerFeedEventType;
}

/** The trade of a dev_buy or dev_sell event. */
export interface DeployerTrade {
  /** Unique per trade. */
  id: string;
  type: 'buy' | 'sell';
  signature: string;
  block: number | null;
  /** The dev. */
  wallet: string;
  /** Differ from wallet when a router or another wallet is involved. */
  signer: string | null;
  recipient: string | null;
  token_amount: number | null;
  supply_pct: number | null;
  value: number | null;
  value_usd: number | null;
  /** The other side of the trade. */
  paid_in: { address: string; amount: number | null; native: boolean } | null;
  price_usd: number | null;
  price: number | null;
  market_cap_usd: number | null;
  price_after_usd: number | null;
  market_cap_after_usd: number | null;
  pool: string | null;
  pool_address: string | null;
  fees_usd: number | null;
  seconds_since_launch: number | null;
  /** More than 1 when the transaction holds several swaps. */
  swaps_in_transaction: number;
}

/** What is left of the dev's holding after the trade. Solana only. */
export interface DeployerTradeHolding {
  balance_before: number | null;
  balance_after: number | null;
  supply_pct_after: number | null;
  sold_pct?: number | null;
  sold_all?: boolean | null;
}

/** `data` of a dev_buy or dev_sell event on the deployer stream. */
export interface DeployerTradeData {
  blockchain: DeployerChain;
  currency: Currency;
  timestamp: string;
  trade: DeployerTrade;
  holding: DeployerTradeHolding | null;
  token: Omit<DeployerToken, 'bonding' | 'rug'> & {
    bonding: Pick<DeployerTokenBonding, 'status' | 'bonded_at' | 'instant'>;
    rug: boolean | null;
    rug_at: string | null;
  };
  deployer: DeployerCard;
}

/** A dev trade on the deployer stream: rt.on('dev_buy' | 'dev_sell', (msg: DeployerTradeEvent) => ...) */
export interface DeployerTradeEvent extends GatewayEnvelope<DeployerTradeData> {
  event: 'dev_buy' | 'dev_sell';
}

/** The record of a deployer at the end of one day. */
export interface DeployerDayRecord {
  tier: DeployerTier | null;
  tier_confidence: DeployerTierConfidence | null;
  total_launches: number;
  launchpad_launches: number;
  migrated_count: number;
  bond_rate_pct: number | null;
  recent_bond_rate_pct: number | null;
  rug_count: number;
  rug_rate_pct: number | null;
  migrated_rug_count?: number;
  migrated_rug_rate_pct?: number | null;
}

/** GET /v1/deployers/history. With `date` the answer has `record`, without it `tier_changes` and `history`. */
export interface DeployerHistoryResponse {
  wallet: string;
  blockchain: DeployerChain;
  first_launch_at: string | null;
  /** false when the dev has older tokens we do not know. Totals are then lower limits. */
  complete: boolean;
  launches_known: number;
  launches_total: number;
  days?: number;
  current_tier?: DeployerTier | null;
  /** `from` is null on the day of the first launch. */
  tier_changes?: Array<{ date: string; from: DeployerTier | null; to: DeployerTier | null }>;
  /** One entry per day: the totals at the end of the day, and what happened that day. */
  history?: Array<DeployerDayRecord & { date: string; launched: number; migrated: number; rugged: number }>;
  /** Only with `date`. */
  date?: string;
  /** Only with `date`. Null when the dev had not launched yet. */
  record?: (DeployerDayRecord & { reasons: string[] }) | null;
}

export type DeployerRelation = 'same_funding_source' | 'funded_this_deployer' | 'funded_by_this_deployer';

/** GET /v1/deployers/linked. Shared funding is a strong hint, not proof that one person runs both wallets. */
export interface LinkedDeployersResponse {
  wallet: string;
  blockchain: DeployerChain;
  /** The first transfer into the wallet. A service (exchange, bridge) links nobody. */
  funding: {
    from: string;
    tag: string | null;
    type: 'wallet' | 'service';
    amount: number | null;
    currency: Currency | string | null;
    funded_at: string | null;
    tx: string | null;
  } | null;
  /** All linked wallets, also those beyond `limit`. */
  linked_count: number;
  /** All linked wallets together, without the wallet you asked for. */
  group: { total_launches: number; migrated_count: number; rug_count: number; rugger_count: number } | null;
  linked_deployers: Array<{
    relation: DeployerRelation;
    wallet: string;
    tier: DeployerTier;
    tier_confidence: DeployerTierConfidence;
    total_launches: number;
    migrated_count: number;
    bond_rate_pct: number | null;
    rug_count: number;
    rug_rate_pct: number | null;
    last_launch_at: string | null;
  }>;
  /** ['funding'] while the funding of the wallet was still loading. */
  pending?: string[];
}

/** GET /v1/deployers/best-tokens */
export interface BestTokensResponse {
  blockchain: DeployerChain;
  period: DeployerPeriod;
  sort: BestTokensSort;
  tiers: BestTokensTier[];
  updated_at: string;
  tokens: Array<{
    rank: number;
    mint: string;
    token_name: string | null;
    token_symbol: string | null;
    image_url: string | null;
    launchpad: string | null;
    launched_at: string | null;
    bonded_at: string | null;
    ath_market_cap_usd: number | null;
    start_market_cap_usd: number | null;
    /** All-time high divided by the start market cap. */
    ath_multiple: number | null;
    rugged: boolean;
    kol_count: number | null;
    smart_count: number | null;
    after_bond: DeployerTokenAfterBond | null;
    deployer: { wallet: string; tier: DeployerTier };
  }>;
}

/** How far the launches of one tier ran from their start market cap. */
export interface LaunchMultiples {
  launches: number;
  migrated_count: number;
  bond_rate_pct: number | null;
  /** Tokens with a start and a highest market cap. */
  measured: number;
  reached_2x_pct: number | null;
  reached_5x_pct: number | null;
  reached_10x_pct: number | null;
  reached_50x_pct: number | null;
  median_multiple: number | null;
}

/** GET /v1/deployers/stats */
export interface DeployerStatsResponse {
  blockchain: DeployerChain;
  period: DeployerStatsPeriod;
  updated_at: string;
  launches: number;
  /** Launches with a bonding curve. The bond rate uses this number. */
  launchpad_launches: number;
  /** Different wallets that launched in the period. */
  active_deployers: number;
  migrated_count: number;
  bond_rate_pct: number | null;
  median_time_to_bond_minutes: number | null;
  rug_count: number;
  rug_rate_pct: number | null;
  after_bond: AfterBondStats;
  /** All deployers known on the chain by their tier now, independent of `period`. */
  deployers_by_tier: Partial<Record<DeployerTier, number>>;
  launch_multiples_by_tier?: Partial<Record<BestTokensTier, LaunchMultiples>>;
  /** The 15 launchpads with the most launches. `none` are tokens created directly on a DEX. */
  launchpads: Array<{
    name: string;
    launches: number;
    migrated_count: number;
    bond_rate_pct: number | null;
    rug_count: number;
    deployers: number;
  }>;
}

export interface AlmostBondedToken {
  mint: string;
  token_name: string | null;
  token_symbol: string | null;
  image_url: string | null;
  launchpad: string | null;
  launched_at: string | null;
  /** Share of the curve that is sold, 0 to 100. */
  progress_pct: number;
  /** chain: read from the curve account. */
  progress_source: 'chain' | 'market_data';
  /** Percentage points per minute over the last 5 minutes. Null until the token was watched for 30 seconds. */
  velocity_pct_per_min: number | null;
  /** Minutes until the bond at this speed. An estimate, not a promise. */
  eta_minutes: number | null;
  /** The curve did not rise over the last 5 minutes. */
  stalled: boolean | null;
  market_cap_usd: number | null;
  volume_24h_usd: number | null;
  holders_count: number | null;
  /** Only wallet and a null tier when we have no record of the deployer. */
  deployer: (Partial<Omit<DeployerCard, 'wallet' | 'tier'>> & { wallet: string; tier: DeployerTier | null }) | null;
}

/** GET /v1/tokens/almost-bonded */
export interface AlmostBondedResponse {
  blockchain: AlmostBondedChain;
  min_progress: number;
  updated_at: string;
  /** Tokens that match, also those beyond `limit`. */
  count: number;
  tokens: AlmostBondedToken[];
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
  /** next_cursor of the previous page. Valid for 30 minutes. */
  cursor?: string;
}

export interface DeployerFeedParams {
  blockchain: DeployerChain;
  /** Default: all */
  event?: 'all' | DeployerFeedEventType;
  /** Only deployers at this tier or better. Default: all */
  min_tier?: DeployerMinTier;
  /** Default: true. Kept for compatibility: every bond proven on chain is listed, however fast it was. */
  include_instant?: boolean;
  /** Only tokens of this launchpad, for example 'pumpfun'. */
  launchpad?: string;
  /** Only tokens that at least this many tracked KOL wallets bought. */
  min_kols?: number;
  /** Only tokens whose highest market cap reached this many USD. */
  min_ath_usd?: number;
  /** Only events from this date (2026-12-20) or time (2026-12-20T10:00:00Z), UTC. */
  from?: string;
  /** Only events up to this date (the whole day) or time, UTC. */
  to?: string;
  /** 1–100. Default: 20 */
  limit?: number;
  /**
   * With filters that match rarely a page can hold few or no events while
   * has_more is true. Go on with the cursor to search further back.
   */
  cursor?: string;
}

export interface DeployerHistoryParams extends DeployerAddressParams {
  /** How many days back, 1–365. Default: 30 */
  days?: number;
  /** A day like '2026-12-01'. Returns only the record at the end of that day (UTC). */
  date?: string;
}

export interface LinkedDeployersParams extends DeployerAddressParams {
  /** 1–50. Default: 25 */
  limit?: number;
}

export interface BestTokensParams {
  blockchain: DeployerChain;
  /** Bonded within this period. Default: 7d */
  period?: DeployerPeriod;
  /** Default: ['elite', 'good'] */
  tier?: 'all' | BestTokensTier | BestTokensTier[];
  /** Default: ath. multiple: against the start market cap. after_bond: peak against the market cap at the bond. */
  sort?: BestTokensSort;
  /** Also list tokens that rugged. Default: false */
  include_rugged?: boolean;
  /** 1–100. Default: 20 */
  limit?: number;
}

export interface DeployerStatsParams {
  blockchain: DeployerChain;
  /** Tokens launched within this period. Default: 7d */
  period?: DeployerStatsPeriod;
}

export interface AlmostBondedParams {
  blockchain: AlmostBondedChain;
  /** Lowest curve progress in percent, 60–99. Default: 80 */
  min_progress?: number;
  /** Highest curve progress in percent. */
  max_progress?: number;
  /** Only tokens of deployers at this tier or better. Default: all */
  min_tier?: DeployerMinTier;
  /** Default: progress. velocity: fastest first. eta: soonest first. */
  sort?: AlmostBondedSort;
  /** false leaves out tokens whose curve has not moved for 5 minutes. Default: true */
  include_stalled?: boolean;
  /** Lowest speed in percentage points per minute. */
  min_velocity?: number;
  /** Only tokens launched within this many minutes. */
  max_age_minutes?: number;
  /** One or more launchpads, for example ['pumpfun', 'meteora-dbc']. */
  launchpad?: string | string[];
  /** 1–100. Default: 25 */
  limit?: number;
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
 * For launches, migrations and dev trades as they happen, subscribe to
 * { stream: 'deployer' } on the realtime client, or use client.webhooks.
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

  /**
   * Walks every page: for await (const d of client.deployers.iterateLeaderboard({ ... })).
   * All pages come from the same version of the ranking. The first 1,000 deployers can be paged.
   */
  iterateLeaderboard(params: DeployerLeaderboardParams, maxPages = 100): AsyncGenerator<DeployerLeaderboardEntry, void, void> {
    leaderboardQuery(params);
    return iterateItems((cursor) => this.leaderboardRaw({ ...params, cursor }), (d) => d.leaderboard, params.cursor, maxPages);
  }

  /**
   * GET /v1/deployers/history — how tier, bond rate and rugs developed day by
   * day, or with `date` the record as of one past day.
   */
  history(params: DeployerHistoryParams): Promise<DeployerHistoryResponse> {
    return this.historyRaw(params).then((env) => env.data);
  }

  historyRaw(params: DeployerHistoryParams): Promise<Envelope<DeployerHistoryResponse>> {
    assertDeployerChain(params.blockchain);
    return this.client.getRaw<DeployerHistoryResponse>('/deployers/history', { ...params });
  }

  /** GET /v1/deployers/linked — other deployer wallets that share the funding source. */
  linked(params: LinkedDeployersParams): Promise<LinkedDeployersResponse> {
    return this.linkedRaw(params).then((env) => env.data);
  }

  linkedRaw(params: LinkedDeployersParams): Promise<Envelope<LinkedDeployersResponse>> {
    assertDeployerChain(params.blockchain);
    return this.client.getRaw<LinkedDeployersResponse>('/deployers/linked', { ...params });
  }

  /** GET /v1/deployers/best-tokens — the best bonded tokens of highly rated deployers. */
  bestTokens(params: BestTokensParams): Promise<BestTokensResponse> {
    return this.bestTokensRaw(params).then((env) => env.data);
  }

  bestTokensRaw(params: BestTokensParams): Promise<Envelope<BestTokensResponse>> {
    return this.client.getRaw<BestTokensResponse>('/deployers/best-tokens', bestTokensQuery(params));
  }

  /** GET /v1/deployers/stats — launches, bond rate, rugs, tiers and launchpads of a whole chain. */
  stats(params: DeployerStatsParams): Promise<DeployerStatsResponse> {
    return this.statsRaw(params).then((env) => env.data);
  }

  statsRaw(params: DeployerStatsParams): Promise<Envelope<DeployerStatsResponse>> {
    assertDeployerChain(params.blockchain);
    assertOne(params.period, DEPLOYER_STATS_PERIODS, 'period');
    return this.client.getRaw<DeployerStatsResponse>('/deployers/stats', { ...params });
  }

  /** GET /v1/deployers/snipers — wallets that snipe the launches of this dev again and again. */
  snipers(params: DeployerSnipersParams): Promise<DeployerSnipersResponse> {
    return this.snipersRaw(params).then((env) => env.data);
  }

  /** Like snipers(), with pagination (next_cursor) and meta. */
  snipersRaw(params: DeployerSnipersParams): Promise<Envelope<DeployerSnipersResponse>> {
    return this.client.getRaw<DeployerSnipersResponse>('/deployers/snipers', sniperQuery(params));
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
  assertOne(params.event, ['all', ...DEPLOYER_FEED_EVENTS], 'event');
  assertOne(params.min_tier, DEPLOYER_MIN_TIERS, 'min_tier');
  return { ...params };
}

function bestTokensQuery(params: BestTokensParams): Query {
  assertDeployerChain(params.blockchain);
  assertOne(params.period, DEPLOYER_PERIODS, 'period');
  assertOne(params.sort, BEST_TOKENS_SORTS, 'sort');
  const q: Query = { ...(params as unknown as Record<string, QueryValue>) };
  q.tier = params.tier === 'all' ? 'all' : assertChoices(params.tier, BEST_TOKENS_TIERS, 'tier');
  return q;
}

function almostBondedQuery(params: AlmostBondedParams): Query {
  if (!(ALMOST_BONDED_CHAINS as readonly string[]).includes(params.blockchain)) {
    throw new BadRequestError(
      `Almost bonded tokens are available on ${ALMOST_BONDED_CHAINS.join(', ')} only, not '${params.blockchain}'`,
      { code: 'invalid_parameter', parameter: 'blockchain', allowed: [...ALMOST_BONDED_CHAINS] },
    );
  }
  assertOne(params.min_tier, DEPLOYER_MIN_TIERS, 'min_tier');
  assertOne(params.sort, ALMOST_BONDED_SORTS, 'sort');
  const q: Query = { ...(params as unknown as Record<string, QueryValue>) };
  if (Array.isArray(params.launchpad)) q.launchpad = params.launchpad.join(',');
  return q;
}

// ── Snipers ───────────────────────────────────────────────────────────────

/** Chains with sniper data. */
export const SNIPER_CHAINS = ['solana', 'bnb', 'base', 'eth', 'rh'] as const;
export type SniperChain = (typeof SNIPER_CHAINS)[number];

export const SNIPER_PERIODS = ['1d', '7d', '30d', 'all'] as const;
export type SniperPeriod = (typeof SNIPER_PERIODS)[number];

/** block_0: in the same block as the first trade of the token. */
export const SNIPER_CLASSES = ['block_0', 'under_1s', 'under_3s'] as const;
export type SniperClass = (typeof SNIPER_CLASSES)[number];

/** unknown: tokens moved in or out of the wallet without a trade. */
export const SNIPER_STATUSES = ['holding', 'bought_more', 'sold_partial', 'sold_all', 'unknown'] as const;
export type SniperStatus = (typeof SNIPER_STATUSES)[number];

/** snipe: first buy. sniper_buy: buys again. sniper_sell: sells a part. sniper_exit: sold everything. */
export const SNIPER_EVENTS = ['snipe', 'sniper_buy', 'sniper_sell', 'sniper_exit'] as const;
export type SniperEventName = (typeof SNIPER_EVENTS)[number];

/** buy is snipe and sniper_buy, sell is sniper_sell and sniper_exit. */
export const SNIPER_ACTIVITY_TYPES = ['buy', 'sell', ...SNIPER_EVENTS] as const;
export type SniperActivityType = (typeof SNIPER_ACTIVITY_TYPES)[number];

export const SNIPER_LEADERBOARD_SORTS = ['realized_pnl', 'net_pnl', 'roi', 'win_rate', 'snipes', 'volume'] as const;
export type SniperLeaderboardSort = (typeof SNIPER_LEADERBOARD_SORTS)[number];

export const SNIPES_SORTS = ['time', 'pnl', 'roi', 'hold'] as const;
export type SnipesSort = (typeof SNIPES_SORTS)[number];

export const TOKEN_SNIPERS_SORTS = ['rank', 'pnl', 'roi', 'hold'] as const;
export type TokenSnipersSort = (typeof TOKEN_SNIPERS_SORTS)[number];

export const FIRST_BUYER_ROLES = ['deployer', 'sniper', 'same_block_group', 'early_buyer'] as const;
export type FirstBuyerRole = (typeof FIRST_BUYER_ROLES)[number];

export const SNIPER_CHART_INTERVALS = ['1s', '5s', '15s', '30s', '1m', '5m', '15m', '1h', '4h', '1d'] as const;
export type SniperChartInterval = (typeof SNIPER_CHART_INTERVALS)[number];

/** Maximum tokens in one tokens.snipersBatch() call. */
export const SNIPERS_BATCH_MAX_MINTS = 50;
/** Maximum wallets in one wallets.classify() call. */
export const CLASSIFY_MAX_ADDRESSES = 100;
/** Maximum entries of wallets, mints and deployers in one sniper stream subscription. */
export const SNIPER_STREAM_MAX_LIST = 500;

/** Where the wallet got its first money from. Only `status` is set while the check is pending. */
export interface SniperWalletInfo {
  status: 'pending' | 'ready' | 'not_found';
  funded_by?: string | null;
  funded_by_name?: string | null;
  /** exchange, service, unlabeled_hub, private or unknown. */
  funded_by_type?: string | null;
  funded_by_deployer?: boolean | null;
  funded_at?: string | null;
  funded_amount?: number | null;
  funded_currency?: string | null;
  wallet_age_days?: number | null;
  /** Trading platform the wallet uses, for example axiom. */
  platform?: string | null;
  platform_source?: string | null;
  checked_at?: string | null;
}

/** The first buy. */
export interface SnipeEntry {
  class: SniperClass | null;
  seconds_after_launch: number | null;
  blocks_after_launch: number | null;
  time_source: string | null;
  /** 1 is the first buyer of the token. */
  buyer_rank: number | null;
  block: number | null;
  signature: string | null;
  timestamp: string | null;
  amount: number | null;
  /** In the currency of the chain. */
  invested: number | null;
  invested_usd: number | null;
  price_usd: number | null;
  market_cap_usd: number | null;
  supply_pct: number | null;
}

export interface SnipeTotals {
  buys: number;
  sells: number;
  amount_bought: number | null;
  amount_sold: number | null;
  sold_pct: number | null;
  invested: number | null;
  invested_usd: number | null;
  proceeds: number | null;
  proceeds_usd: number | null;
  avg_buy_price_usd: number | null;
  avg_sell_price_usd: number | null;
  net_flow_usd: number | null;
}

export interface SnipeHolding {
  status: SniperStatus;
  /** Null when the balance is not known. */
  balance: number | null;
  balance_source: string | null;
  held_by: string | null;
  supply_pct: number | null;
  value_usd: number | null;
  price_at: string | null;
}

/** Proceeds minus invested of the tracked trades. */
export interface SnipePnl {
  realized: number | null;
  realized_usd: number | null;
  unrealized_usd: number | null;
  total_usd: number | null;
  fees_usd: number | null;
  /** realized_usd minus fees_usd. */
  net_usd: number | null;
  roi_pct: number | null;
}

export interface SnipeTiming {
  first_buy_at: string | null;
  last_buy_at: string | null;
  first_sell_at: string | null;
  last_sell_at: string | null;
  first_sell_after_seconds: number | null;
  /** From the first buy to the last sell, null until everything is sold. */
  hold_seconds: number | null;
  /** Null once everything is sold. */
  holding_since_seconds: number | null;
}

/** One wallet in one token, from the first buy until now. */
export interface SnipePosition {
  entry: SnipeEntry;
  totals: SnipeTotals;
  holding: SnipeHolding;
  pnl: SnipePnl;
  timing: SnipeTiming;
  /** verified, calculated, corrected or tokens_moved. */
  data_quality: string;
}

export interface SniperTrade {
  type: 'buy' | 'sell';
  signature: string | null;
  block: number | null;
  timestamp: string;
  amount: number | null;
  /** In the currency of the chain. */
  value: number | null;
  value_usd: number | null;
  price_usd: number | null;
  fees_usd: number | null;
  seconds_after_launch: number | null;
  /** On sells. */
  realized_usd?: number | null;
}

export interface SnipedToken {
  mint: string;
  token_name: string | null;
  token_symbol: string | null;
  image_url: string | null;
  /** Can be null, mostly on bnb and eth. */
  launchpad: string | null;
  launched_at: string | null;
  migrated: boolean | null;
  rugged: boolean | null;
  total_supply: number | null;
  market_cap_usd: number | null;
  ath_market_cap_usd: number | null;
}

/** The short token block of activity and stream events. */
export interface SniperTokenRef {
  mint: string;
  token_symbol: string | null;
  launchpad: string | null;
}

/** The dev of a sniped token. */
export interface SnipedDeployer {
  wallet: string | null;
  tier: DeployerTier | null;
  launches: number | null;
}

export interface SnipeResult {
  mint: string;
  token_symbol: string | null;
  realized_usd: number | null;
  roi_pct: number | null;
}

export interface SnipeHold {
  mint: string;
  token_symbol: string | null;
  hold_seconds: number | null;
  realized_usd: number | null;
}

/** Numbers of one sniper wallet within the period. */
export interface SniperStatsBlock {
  /** At least 10 snipes at 10 different devs in 30 days. */
  confirmed_sniper: boolean;
  snipes: number;
  distinct_deployers: number;
  trades: number;
  invested_usd: number | null;
  proceeds_usd: number | null;
  volume_usd: number | null;
  realized_pnl_usd: number | null;
  /** Realized PnL minus fees. */
  net_pnl_usd: number | null;
  unsold_value_usd: number | null;
  roi_pct: number | null;
  win_rate_pct: number | null;
  win_rate_incl_unsold_pct: number | null;
  avg_buy_usd: number | null;
  median_hold_seconds: number | null;
  median_entry_seconds: number | null;
  block_0_pct: number | null;
  top_snipes: SnipeResult[];
  /** sniper, kol, smart_money, deployer. */
  labels: string[];
  funded_by_name: string | null;
  platform: string | null;
  last_active_at: string | null;
}

export interface SniperLeaderboardEntry extends SniperStatsBlock {
  rank: number;
  wallet: string;
}

export interface SniperCoverage {
  /** Data starts here. Longer periods only hold data since then. */
  tracking_since: string | null;
}

export interface SniperLeaderboardResponse {
  blockchain: SniperChain;
  currency: Currency;
  period: SniperPeriod;
  sort: SniperLeaderboardSort;
  /** The ranking is recalculated every few minutes. */
  generated_at: string | null;
  coverage: SniperCoverage;
  leaderboard: SniperLeaderboardEntry[];
}

export interface SniperProfile {
  blockchain: SniperChain;
  currency: Currency;
  wallet: string;
  period: SniperPeriod;
  /** When this profile was calculated. For very active wallets up to a few hours old. */
  generated_at: string;
  summary: SniperStatsBlock & {
    first_seen_at: string | null;
    open_positions: number;
    tracked_since: string | null;
  };
  speed: {
    median_entry_seconds: number | null;
    block_0_pct: number | null;
    under_1s_pct: number | null;
    under_3s_pct: number | null;
    median_buyer_rank: number | null;
  };
  holding: {
    median_hold_seconds: number | null;
    avg_hold_seconds: number | null;
    median_first_sell_seconds: number | null;
    sold_under_1m_pct: number | null;
    sold_under_5m_pct: number | null;
  };
  size: { avg_buy_usd: number | null; median_buy_usd: number | null; max_buy_usd: number | null; fees_usd: number | null };
  /** Number of snipes per group. */
  distribution: {
    by_roi: Record<'under_minus_50' | 'minus_50_0' | '0_50' | '50_200' | '200_500' | 'over_500', number>;
    by_market_cap_usd: Record<'under_5k' | '5k_10k' | '10k_50k' | 'over_50k', number>;
  };
  performance: {
    best_day: { date: string; realized_pnl_usd: number | null } | null;
    worst_day: { date: string; realized_pnl_usd: number | null } | null;
    win_streak: number;
    loss_streak: number;
    max_drawdown_usd: number | null;
  };
  highlights: {
    biggest_winner: SnipeResult | null;
    biggest_loser: SnipeResult | null;
    fastest_flip: SnipeHold | null;
    longest_hold: SnipeHold | null;
  };
  behaviour: {
    launchpads: Array<{ launchpad: string | null; snipes: number; realized_usd: number | null }>;
    active_hours_utc: number[];
    top_deployers: Array<{ wallet: string | null; tier: DeployerTier | null; snipes: number; realized_usd: number | null }>;
    deployer_tier_split: { elite: number; good: number; other: number };
  };
  identity: {
    is_kol: boolean;
    kol_name: string | null;
    is_smart_money: boolean;
    is_deployer: boolean;
    tokens_created: number;
    native_balance: number | null;
    native_balance_at: string | null;
  };
  wallet_info: SniperWalletInfo | null;
}

export interface Snipe extends SnipePosition {
  token: SnipedToken;
  deployer: SnipedDeployer & { sniped_launches_of_this_dev: number };
  /** With include: 'trades'. */
  trades?: SniperTrade[];
}

export interface SnipesResponse {
  blockchain: SniperChain;
  currency: Currency;
  wallet: string;
  snipes: Snipe[];
}

export interface SniperActivityEvent extends SniperTrade {
  event: SniperEventName;
  wallet: string;
  token: SniperTokenRef;
  market_cap_usd: number | null;
  dex: string | null;
  /** On sells: share of the bought amount that is sold in total, in percent. */
  sold_pct?: number | null;
  /** On sells. */
  hold_seconds?: number | null;
}

export interface SniperActivityResponse {
  blockchain: SniperChain;
  currency: Currency;
  events: SniperActivityEvent[];
}

export interface SniperCalendarDay {
  /** UTC day, YYYY-MM-DD. Days without a trade are left out. */
  date: string;
  snipes: number;
  buys: number;
  sells: number;
  volume_usd: number | null;
  invested_usd: number | null;
  proceeds_usd: number | null;
  realized_pnl_usd: number | null;
  wins: number;
  losses: number;
  cumulative_pnl_usd: number | null;
}

export interface SniperCalendarResponse {
  blockchain: SniperChain;
  currency: Currency;
  wallet: string;
  days: SniperCalendarDay[];
}

export interface LinkedSniper {
  wallet: string;
  link_reasons: Array<'same_private_funder' | 'buys_together'>;
  shared_tokens: number;
  same_block_tokens: number;
  similarity_pct: number | null;
  same_private_funder: boolean;
  funded_by: string | null;
  funded_by_type: string | null;
  funder_wallets: number | null;
  funder_high_activity: boolean | null;
  last_together_at: string | null;
}

export interface LinkedSnipersResponse {
  blockchain: SniperChain;
  currency: Currency;
  wallet: string;
  linked_snipers: LinkedSniper[];
}

export interface SniperStatsResponse {
  blockchain: SniperChain;
  currency: Currency;
  period: SniperPeriod;
  generated_at: string | null;
  coverage: SniperCoverage;
  launches: number;
  sniped_launches: number;
  sniped_pct: number | null;
  snipes: number;
  active_snipers: number;
  invested_usd: number | null;
  realized_pnl_usd: number | null;
  win_rate_pct: number | null;
  median_hold_seconds: number | null;
  by_launchpad: Array<{ launchpad: string | null; launches: number; sniped_pct: number | null; realized_pnl_usd: number | null }>;
  /** tier is null for launches of devs without a known tier. */
  by_deployer_tier: Array<{ tier: DeployerTier | null; launches: number; sniped_pct: number | null; realized_pnl_usd: number | null }>;
}

/** All snipers of one token added up. */
export interface TokenSniperSummary {
  snipers_total: number;
  confirmed_snipers: number;
  block_0: number;
  under_1s: number;
  under_3s: number;
  still_holding: number;
  bought_more: number;
  sold_partial: number;
  sold_all: number;
  /** Supply bought with the first buys. */
  initial_supply_pct: number | null;
  held_supply_pct: number | null;
  peak_supply_pct: number | null;
  peak_at: string | null;
  invested_usd: number | null;
  proceeds_usd: number | null;
  realized_pnl_usd: number | null;
  median_entry_seconds: number | null;
  same_block_buyers: number;
  funded_by_deployer: number;
  kols: number;
}

export interface TokenSniper extends SnipePosition {
  wallet: string;
  role: 'sniper';
  confirmed_sniper: boolean;
  win_rate_pct: number | null;
  labels: string[];
  wallet_info: SniperWalletInfo | null;
  /** With include: 'trades'. */
  trades?: SniperTrade[];
}

export interface TokenSnipersResponse {
  blockchain: SniperChain;
  currency: Currency;
  token: SnipedToken;
  deployer: SnipedDeployer;
  summary: TokenSniperSummary;
  snipers: TokenSniper[];
}

export interface FirstBuyer extends SnipePosition {
  rank: number;
  wallet: string;
  role: FirstBuyerRole;
  labels: string[];
  win_rate_pct: number | null;
}

export interface FirstBuyersResponse {
  blockchain: SniperChain;
  currency: Currency;
  token: SnipedToken;
  summary: {
    total: number;
    holding: number;
    bought_more: number;
    sold_partial: number;
    sold_all: number;
    held_supply_pct: number | null;
  };
  buyers: FirstBuyer[];
}

export interface SniperChartPoint {
  /** Start of the interval. */
  time: string;
  held_supply_pct: number | null;
  holders: number;
  buy_volume_usd: number | null;
  sell_volume_usd: number | null;
  buyers: number;
  sellers: number;
}

export interface SniperChartResponse {
  blockchain: SniperChain;
  currency: Currency;
  /** The token address. */
  token: string;
  interval: SniperChartInterval;
  points: SniperChartPoint[];
}

export interface TokenSnipersBatchResponse {
  blockchain: SniperChain;
  currency: Currency;
  /** In the order you sent. found is false for tokens not tracked since their launch. */
  tokens: Array<
    | { mint: string; found: true; summary: TokenSniperSummary }
    | { mint: string; found: false; summary: null }
  >;
}

export interface DeployerSniper {
  wallet: string;
  sniped_launches: number;
  /** Tracked launches of this dev. */
  launches_total: number;
  share_pct: number | null;
  median_entry_seconds: number | null;
  median_hold_seconds: number | null;
  realized_pnl_usd: number | null;
  only_this_dev: boolean;
  funded_by_deployer: boolean | null;
}

export interface DeployerSnipersResponse {
  blockchain: SniperChain;
  currency: Currency;
  deployer: { wallet: string; tier: DeployerTier | null; launches_total: number };
  snipers: DeployerSniper[];
}

export interface WalletClassification {
  wallet: string;
  /** false: never seen as a sniper on this chain. */
  observed: boolean;
  is_sniper: boolean;
  /** At least 10 snipes at 10 different devs in 30 days. */
  confirmed_sniper: boolean;
  snipes_30d: number;
  distinct_deployers_30d: number;
  win_rate_pct: number | null;
  realized_pnl_usd: number | null;
  median_hold_seconds: number | null;
  is_kol: boolean;
  is_smart_money: boolean;
  is_deployer: boolean;
  deployer_tier: DeployerTier | null;
  wallet_info: SniperWalletInfo | null;
}

export interface ClassifyWalletsResponse {
  blockchain: SniperChain;
  currency: Currency;
  wallets: WalletClassification[];
}

interface SniperEventBase {
  blockchain: SniperChain;
  timestamp: string;
  wallet: string;
  token: SniperTokenRef;
}

/** `data` of a snipe event: the first buy. */
export interface SnipeEventData extends SniperEventBase {
  deployer: SnipedDeployer & { sniped_launches_of_this_dev: number };
  entry: SnipeEntry;
  sniper: {
    confirmed_sniper: boolean;
    snipes_30d: number;
    win_rate_pct: number | null;
    median_hold_seconds: number | null;
  };
  wallet_info: SniperWalletInfo | null;
}

/** `data` of a sniper_buy event: the wallet buys again. */
export interface SniperBuyEventData extends SniperEventBase {
  trade: SniperTrade;
  totals: SnipeTotals;
  holding: SnipeHolding;
}

/** `data` of a sniper_sell event: the wallet sells a part. */
export interface SniperSellEventData extends SniperEventBase {
  trade: SniperTrade;
  sold_pct: number | null;
  proceeds_usd: number | null;
  realized_usd: number | null;
  hold_seconds: number | null;
  holding: SnipeHolding;
  previous_supply_pct: number | null;
  /** Supply all snipers of this token still hold together. */
  total_sniper_supply_pct: number | null;
}

/** `data` of a sniper_exit event: everything is sold. */
export interface SniperExitEventData extends SniperEventBase {
  exit_type: 'sold_all';
  trade: SniperTrade;
  totals: SnipeTotals;
  pnl: SnipePnl;
  timing: SnipeTiming;
}

export interface SniperEventDataByName {
  snipe: SnipeEventData;
  sniper_buy: SniperBuyEventData;
  sniper_sell: SniperSellEventData;
  sniper_exit: SniperExitEventData;
}

/** A message of the sniper stream: rt.on('sniper_exit', (msg: SniperStreamEvent<'sniper_exit'>) => ...) */
export type SniperStreamEvent<E extends SniperEventName = SniperEventName> = {
  [K in E]: GatewayEnvelope<SniperEventDataByName[K]> & { event: K };
}[E];

export interface SniperAddressParams {
  blockchain: SniperChain;
  /** The sniper wallet. */
  address: string;
}

export interface SniperLeaderboardParams {
  blockchain: SniperChain;
  /** Default: 30d */
  period?: SniperPeriod;
  /** Default: realized_pnl */
  sort?: SniperLeaderboardSort;
  min_snipes?: number;
  /** In percent, 0–100. */
  min_win_rate?: number;
  min_pnl_usd?: number;
  min_volume_usd?: number;
  max_median_hold_seconds?: number;
  /** Only snipes on this launchpad, for example 'pumpfun'. */
  launchpad?: string;
  /** true leaves out tracked KOL wallets. */
  exclude_kol?: boolean;
  /** 1–100. Default: 50 */
  limit?: number;
  cursor?: string;
}

export interface SniperProfileParams extends SniperAddressParams {
  /** Default: 30d */
  period?: SniperPeriod;
}

export interface SnipesParams extends SniperAddressParams {
  /** Default: all */
  period?: SniperPeriod;
  status?: SniperStatus;
  class?: SniperClass;
  launchpad?: string;
  /** Only tokens of this dev. */
  deployer?: string;
  min_invested_usd?: number;
  /** Default: time (newest first) */
  sort?: SnipesSort;
  /** 'trades' adds every trade of the wallet in the token. */
  include?: 'trades';
  /** 1–100. Default: 50 */
  limit?: number;
  cursor?: string;
}

export interface SniperActivityParams {
  blockchain: SniperChain;
  /** Only this sniper wallet. */
  address?: string;
  /** Only this token. */
  mint?: string;
  /** Only tokens of this dev. */
  deployer?: string;
  /** Omit for every type. */
  type?: SniperActivityType;
  min_value_usd?: number;
  /** ISO 8601 date or time (UTC), or Unix milliseconds. */
  since?: string | number;
  until?: string | number;
  confirmed_only?: boolean;
  /** 1–100. Default: 50 */
  limit?: number;
  cursor?: string;
}

export interface SniperCalendarParams extends SniperAddressParams {
  /** YYYY-MM-DD, UTC. Default: 30 days before `to` */
  from?: string;
  /** YYYY-MM-DD, UTC. Default: today */
  to?: string;
}

export interface LinkedSnipersParams extends SniperAddressParams {
  /** 1–100. Default: 50 */
  limit?: number;
  cursor?: string;
}

export interface SniperStatsParams {
  blockchain: SniperChain;
  /** Default: 1d */
  period?: SniperPeriod;
}

export interface TokenSnipersParams {
  blockchain: SniperChain;
  mint: string;
  status?: SniperStatus;
  class?: SniperClass;
  /** Default: rank (order of the first buys) */
  sort?: TokenSnipersSort;
  confirmed_only?: boolean;
  /** 'trades' adds every trade of each wallet in the token. */
  include?: 'trades';
  /** 1–100. Default: 50 */
  limit?: number;
  cursor?: string;
}

export interface FirstBuyersParams {
  blockchain: SniperChain;
  mint: string;
  role?: FirstBuyerRole;
  status?: SniperStatus;
  /** 1–100. Default: 100 */
  limit?: number;
  cursor?: string;
}

export interface SniperChartParams {
  blockchain: SniperChain;
  mint: string;
  /** Default: 15s. At most 1,000 points are returned, the newest ones. */
  interval?: SniperChartInterval;
}

export interface TokenSnipersBatchParams {
  blockchain: SniperChain;
  /** 1–50 token addresses. */
  mints: string[];
}

export interface DeployerSnipersParams extends DeployerAddressParams {
  /** 1–100. Default: 50 */
  limit?: number;
  cursor?: string;
}

export interface ClassifyWalletsParams {
  blockchain: SniperChain;
  /** 1–100 wallet addresses. */
  addresses: string[];
}

/** Checks the chain and the given choices before a request goes out. */
function sniperQuery(params: { blockchain: SniperChain }, choices: Record<string, readonly string[]> = {}): Query {
  assertSniperChain(params.blockchain);
  const q: Query = { ...(params as unknown as Record<string, QueryValue>) };
  for (const [name, allowed] of Object.entries(choices)) assertOne(q[name] as string | undefined, allowed, name);
  return q;
}

function assertSniperChain(chain: string): void {
  if (!(SNIPER_CHAINS as readonly string[]).includes(chain)) {
    throw new BadRequestError(`Snipers are available on ${SNIPER_CHAINS.join(', ')} only, not '${chain}'`, {
      code: 'invalid_parameter',
      parameter: 'blockchain',
      allowed: [...SNIPER_CHAINS],
    });
  }
}

function assertListSize(list: readonly string[] | undefined, max: number, parameter: string): void {
  if (!list?.length) {
    throw new BadRequestError(`${parameter} must not be empty`, { code: 'missing_parameter', parameter });
  }
  if (list.length > max) {
    throw new BadRequestError(`At most ${max} ${parameter} per request, received ${list.length}`, {
      code: 'invalid_parameter',
      parameter,
    });
  }
}

/**
 * Snipers: wallets whose first buy of a token lands within 3 seconds of its
 * first trade (eth: in the launch block) for at least $1. Every later trade of
 * the wallet in that token is tracked too. Chains: solana, bnb, base, eth, rh.
 *
 * Tracking started on 2026-12-29, so longer periods only hold data since then
 * (see coverage.tracking_since). PnL is proceeds minus invested of the tracked
 * trades. null means not known.
 *
 * Per token: client.tokens.snipers(), firstBuyers(), sniperChart() and
 * snipersBatch(). Per dev: client.deployers.snipers(). Any wallet:
 * client.wallets.classify(). For events as they happen, subscribe to
 * { stream: 'sniper' } on the realtime client, or use client.webhooks.
 */
export class SnipersResource extends Resource {
  /** GET /v1/snipers/leaderboard — the best snipers of a chain. Recalculated every few minutes, see generated_at. */
  leaderboard(params: SniperLeaderboardParams): Promise<SniperLeaderboardResponse> {
    return this.leaderboardRaw(params).then((env) => env.data);
  }

  /** Like leaderboard(), with pagination (next_cursor) and meta. */
  leaderboardRaw(params: SniperLeaderboardParams): Promise<Envelope<SniperLeaderboardResponse>> {
    return this.client.getRaw<SniperLeaderboardResponse>(
      '/snipers/leaderboard',
      sniperQuery(params, { period: SNIPER_PERIODS, sort: SNIPER_LEADERBOARD_SORTS }),
    );
  }

  /** Walks every page: for await (const s of client.snipers.iterateLeaderboard({ ... })) */
  iterateLeaderboard(params: SniperLeaderboardParams, maxPages = 100): AsyncGenerator<SniperLeaderboardEntry, void, void> {
    assertSniperChain(params.blockchain);
    return iterateItems((cursor) => this.leaderboardRaw({ ...params, cursor }), (d) => d.leaderboard, params.cursor, maxPages);
  }

  /** GET /v1/snipers/profile — speed, holding time, size, results and origin of one sniper wallet. */
  profile(params: SniperProfileParams): Promise<SniperProfile> {
    return this.profileRaw(params).then((env) => env.data);
  }

  profileRaw(params: SniperProfileParams): Promise<Envelope<SniperProfile>> {
    return this.client.getRaw<SniperProfile>('/snipers/profile', sniperQuery(params, { period: SNIPER_PERIODS }));
  }

  /** GET /v1/snipers/snipes — every token the wallet sniped, with entry, totals, holding and PnL. */
  snipes(params: SnipesParams): Promise<SnipesResponse> {
    return this.snipesRaw(params).then((env) => env.data);
  }

  /** Like snipes(), with pagination (next_cursor) and meta. */
  snipesRaw(params: SnipesParams): Promise<Envelope<SnipesResponse>> {
    return this.client.getRaw<SnipesResponse>(
      '/snipers/snipes',
      sniperQuery(params, {
        period: SNIPER_PERIODS, status: SNIPER_STATUSES, class: SNIPER_CLASSES, sort: SNIPES_SORTS, include: ['trades'],
      }),
    );
  }

  /** Walks every page: for await (const s of client.snipers.iterateSnipes({ ... })) */
  iterateSnipes(params: SnipesParams, maxPages = 100): AsyncGenerator<Snipe, void, void> {
    assertSniperChain(params.blockchain);
    return iterateItems((cursor) => this.snipesRaw({ ...params, cursor }), (d) => d.snipes, params.cursor, maxPages);
  }

  /** GET /v1/snipers/activity — buys and sells of all snipers, one wallet, one token or one dev, newest first. */
  activity(params: SniperActivityParams): Promise<SniperActivityResponse> {
    return this.activityRaw(params).then((env) => env.data);
  }

  /** Like activity(), with pagination (next_cursor) and meta. */
  activityRaw(params: SniperActivityParams): Promise<Envelope<SniperActivityResponse>> {
    return this.client.getRaw<SniperActivityResponse>('/snipers/activity', sniperQuery(params, { type: SNIPER_ACTIVITY_TYPES }));
  }

  /** Walks every page: for await (const e of client.snipers.iterateActivity({ ... })) */
  iterateActivity(params: SniperActivityParams, maxPages = 100): AsyncGenerator<SniperActivityEvent, void, void> {
    assertSniperChain(params.blockchain);
    return iterateItems((cursor) => this.activityRaw({ ...params, cursor }), (d) => d.events, params.cursor, maxPages);
  }

  /** GET /v1/snipers/calendar — results of one wallet day by day (UTC). */
  calendar(params: SniperCalendarParams): Promise<SniperCalendarResponse> {
    return this.calendarRaw(params).then((env) => env.data);
  }

  calendarRaw(params: SniperCalendarParams): Promise<Envelope<SniperCalendarResponse>> {
    return this.client.getRaw<SniperCalendarResponse>('/snipers/calendar', sniperQuery(params));
  }

  /** GET /v1/snipers/linked — snipers with the same private funding source, or that buy the same tokens together. */
  linked(params: LinkedSnipersParams): Promise<LinkedSnipersResponse> {
    return this.linkedRaw(params).then((env) => env.data);
  }

  /** Like linked(), with pagination (next_cursor) and meta. */
  linkedRaw(params: LinkedSnipersParams): Promise<Envelope<LinkedSnipersResponse>> {
    return this.client.getRaw<LinkedSnipersResponse>('/snipers/linked', sniperQuery(params));
  }

  /** GET /v1/snipers/stats — how many launches of a chain get sniped and how the snipers do. */
  stats(params: SniperStatsParams): Promise<SniperStatsResponse> {
    return this.statsRaw(params).then((env) => env.data);
  }

  statsRaw(params: SniperStatsParams): Promise<Envelope<SniperStatsResponse>> {
    return this.client.getRaw<SniperStatsResponse>('/snipers/stats', sniperQuery(params, { period: SNIPER_PERIODS }));
  }
}

// ── Webhooks ──────────────────────────────────────────────────────────────

/** Events a deployer webhook can send. almost_bonded: solana, bnb and rh. Sniper webhooks send SNIPER_EVENTS. */
export const WEBHOOK_EVENTS = ['launch', 'migration', 'rug', 'almost_bonded'] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number];

/** deployer: launches, bonds and rugs. sniper: every trade of one sniper wallet. Cannot be changed later. */
export const WEBHOOK_TYPES = ['deployer', 'sniper'] as const;
export type WebhookType = (typeof WEBHOOK_TYPES)[number];

/** Webhooks one account can have. */
export const WEBHOOK_MAX_PER_ACCOUNT = 10;
/** Maximum deployer wallets in one webhook. */
export const WEBHOOK_MAX_DEPLOYERS = 500;

/** active and paused can be set. disabled is set by CabalSpy when your address keeps failing. */
export type WebhookStatus = 'active' | 'paused' | 'disabled';

/** A deployer webhook. For the trades of one sniper wallet see SniperWebhookCreateParams. */
export interface WebhookCreateParams {
  /** Default: 'deployer' */
  type?: 'deployer';
  /** Your address: https on the standard port, with a public domain name. */
  url: string;
  /** Default: ['migration'] */
  events?: 'all' | WebhookEventType[];
  /** Default: ['solana'] */
  chains?: 'all' | DeployerChain[];
  /** Only events of deployers at this tier or better. Default: all */
  min_tier?: DeployerMinTier;
  /** Only these deployer wallets, up to 500. */
  deployers?: string[];
  /** A name for your own overview. */
  label?: string;
}

/** A sniper webhook follows exactly one wallet. For many or all snipers use the sniper stream. */
export interface SniperWebhookCreateParams {
  type: 'sniper';
  /** Your address: https on the standard port, with a public domain name. */
  url: string;
  /** The sniper wallet to follow. */
  address: string;
  /** Default: all four */
  events?: 'all' | SniperEventName[];
  /** Default: ['solana'] for a Solana address, ['bnb', 'base', 'eth', 'rh'] for a 0x address. */
  chains?: 'all' | SniperChain[];
  /** A name for your own overview. */
  label?: string;
}

export interface WebhookUpdateParams extends Partial<Omit<WebhookCreateParams, 'type' | 'events'>> {
  /** The events of the webhook's type. */
  events?: 'all' | WebhookEventType[] | SniperEventName[];
  /** Sniper webhooks only: follow another wallet. */
  address?: string;
  status?: 'active' | 'paused';
}

interface WebhookBase {
  id: string;
  label: string;
  url: string;
  status: WebhookStatus;
  chains: DeployerChain[];
  delivered_count: number;
  /** Events in a row that failed every attempt. */
  consecutive_failures: number;
  last_success_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
  created_at: string | null;
}

export interface DeployerWebhook extends WebhookBase {
  type: 'deployer';
  events: WebhookEventType[];
  min_tier: DeployerTier | 'all';
  /** Empty: every deployer. */
  deployers: string[];
}

export interface SniperWebhook extends WebhookBase {
  type: 'sniper';
  events: SniperEventName[];
  /** The wallet it follows. */
  address: string;
}

/** Check `type` to get at the fields of one kind. */
export type Webhook = DeployerWebhook | SniperWebhook;

/** Only create() and rotateSecret() return the signing secret, so store it. */
export type WebhookWithSecret = Webhook & { secret: string };

export interface WebhookDelivery {
  /** The event id, the same on every attempt. */
  id: string;
  event: WebhookEventType | SniperEventName;
  test: boolean;
  mint: string | null;
  ok: boolean;
  /** HTTP status of your answer, null when there was none. */
  status: number | null;
  error: string | null;
  attempts: number;
  duration_ms: number;
  at: string;
}

export type WebhookDetails = Webhook & {
  /** The last 50 deliveries, newest first. */
  recent_deliveries: WebhookDelivery[];
};

/** `data` of a webhook event: the same token and deployer blocks as the deployer feed. */
export interface DeployerWebhookData {
  blockchain: DeployerChain;
  timestamp?: string | null;
  /** Null only in a test when there is no recent event to send. */
  token:
    | (DeployerToken & {
        /** On almost_bonded events. */
        almost_bonded?: Partial<Pick<
          AlmostBondedToken,
          'progress_pct' | 'progress_source' | 'velocity_pct_per_min' | 'eta_minutes' | 'holders_count'
        >>;
      })
    | null;
  deployer: DeployerCard | null;
}

/** The body of a deployer webhook call. */
export interface DeployerWebhookEvent {
  /** The same on every attempt. Use it to skip duplicates. */
  id: string;
  event: WebhookEventType;
  created_at: string;
  /** true for events sent by webhooks.test(). */
  test: boolean;
  data: DeployerWebhookData;
}

/** The body of a sniper webhook call. `data` is the same as in the sniper stream. */
export type SniperWebhookEvent = {
  [K in SniperEventName]: {
    /** The same on every attempt. Use it to skip duplicates. */
    id: string;
    event: K;
    created_at: string;
    /** true for events sent by webhooks.test(). They can show another wallet, and token is null when there was no recent event. */
    test: boolean;
    data: SniperEventDataByName[K];
  };
}[SniperEventName];

/** The body of any webhook call, told apart by `event`. */
export type WebhookEvent = DeployerWebhookEvent | SniperWebhookEvent;

export interface WebhookTestResult extends WebhookDelivery {
  delivered: boolean;
  /** The event that was sent. */
  payload: WebhookEvent;
}

function webhookPath(id: string, action = ''): string {
  if (!id) {
    throw new BadRequestError('The webhook id is missing', { code: 'missing_parameter', parameter: 'id' });
  }
  return `/webhooks/${encodeURIComponent(id)}${action}`;
}

/** `type` is only known on create(). An update may carry the events of either type. */
function webhookBody(params: WebhookUpdateParams, type?: WebhookType): Record<string, unknown> {
  const events = type === 'sniper' ? SNIPER_EVENTS : type === 'deployer' ? WEBHOOK_EVENTS : [...WEBHOOK_EVENTS, ...SNIPER_EVENTS];
  if (params.events !== undefined && params.events !== 'all') assertChoices(params.events, events, 'events');
  for (const name of type === 'sniper' ? (['min_tier', 'deployers'] as const) : type === 'deployer' ? (['address'] as const) : []) {
    if (params[name] !== undefined) {
      throw new BadRequestError(`${name} is not used by ${type} webhooks`, { code: 'invalid_parameter', parameter: name });
    }
  }
  if (params.chains !== undefined && params.chains !== 'all') assertChoices(params.chains, DEPLOYER_CHAINS, 'chains');
  assertOne(params.min_tier, DEPLOYER_MIN_TIERS, 'min_tier');
  assertOne(params.status, ['active', 'paused'], 'status');
  if (params.deployers !== undefined && params.deployers.length > WEBHOOK_MAX_DEPLOYERS) {
    throw new BadRequestError(
      `At most ${WEBHOOK_MAX_DEPLOYERS} deployers per webhook, received ${params.deployers.length}`,
      { code: 'invalid_parameter', parameter: 'deployers' },
    );
  }
  return { ...params };
}

/**
 * Webhooks: a signed HTTPS call when something happens. Type 'deployer' (the
 * default): a dev launches a token, a token bonds, gets close to its bond or
 * rugs. Type 'sniper': one sniper wallet buys or sells. Chains: solana, bnb,
 * base, eth, rh.
 *
 * Managing webhooks and tests are free, each delivered event costs 1 credit.
 * Needs your own API key, the public demo cannot use it. Check incoming calls
 * with verifyWebhookSignature().
 *
 * create(), delete() and test() are not repeated after a timeout or a server
 * error, because the first request may have worked.
 */
export class WebhooksResource extends Resource {
  /** POST /v1/webhooks — the answer contains the signing `secret`. Store it, list() and get() do not show it. */
  create(params: SniperWebhookCreateParams): Promise<SniperWebhook & { secret: string }>;
  create(params: WebhookCreateParams): Promise<DeployerWebhook & { secret: string }>;
  create(params: WebhookCreateParams | SniperWebhookCreateParams): Promise<WebhookWithSecret> {
    if (!params.url) {
      throw new BadRequestError('url is required', { code: 'missing_parameter', parameter: 'url' });
    }
    assertOne(params.type, WEBHOOK_TYPES, 'type');
    if (params.type === 'sniper' && !params.address) {
      throw new BadRequestError('address is required', { code: 'missing_parameter', parameter: 'address' });
    }
    const { type, ...fields } = params;
    const body = webhookBody(fields, type ?? 'deployer');
    return this.client.post<WebhookWithSecret>('/webhooks', type ? { type, ...body } : body, { retry: 'rate-limit' });
  }

  /** GET /v1/webhooks — your webhooks with status and counters. */
  async list(): Promise<Webhook[]> {
    return (await this.client.get<{ webhooks: Webhook[]; limit: number }>('/webhooks')).webhooks;
  }

  /** GET /v1/webhooks/{id} — one webhook with its last 50 deliveries. */
  get(id: string): Promise<WebhookDetails> {
    return this.client.get<WebhookDetails>(webhookPath(id));
  }

  /** PATCH /v1/webhooks/{id} — change any field, or `status` to 'paused' or 'active'. */
  update(id: string, changes: WebhookUpdateParams): Promise<Webhook> {
    return this.client.patch<Webhook>(webhookPath(id), webhookBody(changes));
  }

  /** DELETE /v1/webhooks/{id} */
  delete(id: string): Promise<{ id: string; deleted: boolean }> {
    return this.client.delete<{ id: string; deleted: boolean }>(webhookPath(id), { retry: 'rate-limit' });
  }

  /** POST /v1/webhooks/{id}/test — sends a recent real event once, marked `test: true`. Free. */
  test(id: string): Promise<WebhookTestResult> {
    return this.client.post<WebhookTestResult>(webhookPath(id, '/test'), undefined, { retry: 'rate-limit' });
  }

  /** POST /v1/webhooks/{id}/rotate-secret — creates a new secret. The old one stops working at once. */
  rotateSecret(id: string): Promise<WebhookWithSecret> {
    return this.client.post<WebhookWithSecret>(webhookPath(id, '/rotate-secret'));
  }
}

/** Fetch Headers, Node's IncomingHttpHeaders or a plain object. Names are matched in any case. */
export type WebhookHeaders =
  | { get(name: string): string | null | undefined }
  | Record<string, string | string[] | undefined>;

export interface VerifyWebhookSignatureOptions {
  /** The raw request body, exactly as received. Do not parse and serialize it again. */
  payload: string | Uint8Array | ArrayBuffer;
  headers: WebhookHeaders;
  /** The secret from webhooks.create() or webhooks.rotateSecret(). */
  secret: string;
  /** How far the timestamp may be from now, in seconds. Default: 300 */
  toleranceSeconds?: number;
}

function webhookHeader(headers: WebhookHeaders, name: string): string | undefined {
  if (typeof (headers as { get?: unknown }).get === 'function') {
    return (headers as { get(n: string): string | null | undefined }).get(name) ?? undefined;
  }
  const record = headers as Record<string, string | string[] | undefined>;
  const key = Object.keys(record).find((k) => k.toLowerCase() === name);
  const value = key === undefined ? undefined : record[key];
  return Array.isArray(value) ? value[0] : value;
}

/** WebCrypto. Global in browsers, Deno, Bun and Node 19+, a module export in Node 18. */
async function subtleCrypto(): Promise<SubtleCrypto> {
  const global = (globalThis as { crypto?: Crypto }).crypto;
  if (global?.subtle) return global.subtle;
  const mod = 'node:crypto';
  const node = (await import(/* webpackIgnore: true */ /* @vite-ignore */ mod)) as { webcrypto: Crypto };
  return node.webcrypto.subtle;
}

/**
 * Checks that a webhook call comes from CabalSpy and returns the parsed event.
 * Throws WebhookVerificationError when a header is missing, the timestamp is
 * too far from now or the signature does not match.
 *
 *   const event = await verifyWebhookSignature({ payload: rawBody, headers: req.headers, secret });
 *   if (event.event === 'rug') alert(event.data.token);
 */
export async function verifyWebhookSignature(options: VerifyWebhookSignatureOptions): Promise<WebhookEvent> {
  const { headers, secret } = options;
  const fail = (message: string, code: string) => new WebhookVerificationError(message, { code });
  if (!secret) throw fail('Missing webhook secret', 'missing_secret');

  const timestamp = webhookHeader(headers, 'x-cabalspy-timestamp');
  const signature = webhookHeader(headers, 'x-cabalspy-signature');
  if (!timestamp || !signature) {
    throw fail('Missing X-CabalSpy-Timestamp or X-CabalSpy-Signature header', 'missing_headers');
  }
  if (!/^\d+$/.test(timestamp)) throw fail('Invalid X-CabalSpy-Timestamp', 'invalid_timestamp');
  const tolerance = options.toleranceSeconds ?? 300;
  // Written so that a tolerance of NaN is refused, not accepted.
  if (!(Math.abs(Date.now() / 1000 - Number(timestamp)) <= tolerance)) {
    throw fail('The webhook timestamp is too far from now', 'timestamp_out_of_range');
  }

  const encoder = new TextEncoder();
  const body =
    typeof options.payload === 'string'
      ? encoder.encode(options.payload)
      : options.payload instanceof Uint8Array
        ? options.payload
        : new Uint8Array(options.payload);
  const prefix = encoder.encode(`${timestamp}.`);
  const signed = new Uint8Array(prefix.length + body.length);
  signed.set(prefix, 0);
  signed.set(body, prefix.length);

  const given = /^sha256=([0-9a-f]{64})$/i.exec(signature.trim())?.[1];
  if (!given) throw fail('Invalid X-CabalSpy-Signature', 'invalid_signature');
  const mac = new Uint8Array(32);
  for (let i = 0; i < 32; i++) mac[i] = Number.parseInt(given.slice(i * 2, i * 2 + 2), 16);

  const subtle = await subtleCrypto();
  const key = await subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  // verify() compares in constant time.
  if (!(await subtle.verify('HMAC', key, mac, signed))) {
    throw fail('The webhook signature does not match', 'invalid_signature');
  }

  try {
    return JSON.parse(new TextDecoder().decode(body)) as WebhookEvent;
  } catch {
    throw fail('The webhook body is not valid JSON', 'invalid_payload');
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  REALTIME (WEBSOCKET GATEWAY)
// ═══════════════════════════════════════════════════════════════════════════

export type StreamName = 'tx' | 'count' | 'signal' | 'bundle' | 'holder' | 'balance' | 'call' | 'deployer' | 'sniper' | 'activity';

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
  /** Reply to listSubscriptions(): channel names for the core streams, filter objects for signal, bundle, holder, call, deployer and sniper. */
  subscriptions?: Array<string | Record<string, unknown>>;
  /** Reply to listSubscriptions('marketcap'). */
  tokens?: string[];
  count?: number;
}

/**
 * tx: trades by tracked wallets. Event: position_update
 *
 * These events carry market cap and unrealized PNL on every chain. On REST the
 * unrealized PNL of a position is filled on Solana only.
 */
export interface TxSubscription<C extends Chain = Chain> {
  stream: 'tx';
  blockchain: C;
  type: WalletTypeFor<C>;
  /** Mint or contract address, or '*' for all. Default: '*' */
  token?: string;
}

/**
 * activity: what wallets do besides trading. Event: wallet_activity, 1 credit each.
 * 'other' and incoming transfers contain a lot of unwanted tokens, so pick the category you need.
 */
export interface ActivitySubscription {
  stream: 'activity';
  blockchain: Chain;
  type: MoveWalletType;
  /** Default: '*', every category. */
  category?: MoveCategory | '*';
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
  smart?: SignalTypeBlock;
  include_wallets?: string[];
  exclude_wallets?: string[];
  min_win_rate?: number;
  /** Only tokens at least this many hours old, measured from the first tracked buy. */
  min_token_age?: number;
  /** Only tokens at most this many hours old. */
  max_token_age?: number;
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
  /**
   * full (default) sends trades and an update every time the market cap moves.
   * events sends trades only and uses the fewest credits.
   */
  mode?: 'full' | 'events';
  /** Between 1 and 30 seconds. At most one market cap update per token in that time. Only with mode 'full'. */
  mc_interval?: number;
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
 * deployer: token launches, migrations and dev trades with the deployer's tier
 * and track record. Events: launch, migration (data is DeployerStreamData),
 * dev_buy, dev_sell (data is DeployerTradeData). One
 * subscription per chain: subscribing to the same chain again replaces its
 * filters. Each delivered event costs 1 credit.
 */
export interface DeployerSubscription {
  stream: 'deployer';
  /** '*' for every chain. Default: '*' */
  blockchain?: DeployerChain | '*';
  /** Default: launch and migration. dev_buy and dev_sell are only sent when you list them. */
  events?: DeployerEvent[];
  /** Only deployers at this tier or better. Default: all */
  min_tier?: DeployerMinTier;
  /** Only these deployer wallets, up to 500. */
  deployers?: string[];
  /** Only these tokens, up to 500 addresses. Applies to every event. */
  mints?: string[];
  /** Dev trades only: leave out trades below this value in USD, and trades whose value is unknown. Default: 0 */
  min_value_usd?: number;
  /** false leaves out tokens that bonded within 60 seconds of launch. Default: true */
  include_instant?: boolean;
}

/**
 * sniper: every trade of wallets that buy a token within 3 seconds of its first
 * trade. Events: snipe (first buy), sniper_buy (buys again), sniper_sell (sells
 * a part), sniper_exit (sold everything). Data: SniperStreamEvent. One
 * subscription per chain: subscribing to the same chain again replaces its
 * filters. Each delivered event costs 1 credit.
 *
 * Without filters you get every event of every sniper. On solana that is about
 * 6 to 10 events per second, so set at least one filter there.
 */
export interface SniperSubscription {
  stream: 'sniper';
  /** '*' for every chain. Default: '*' */
  blockchain?: SniperChain | '*';
  /** Default: all four. */
  events?: SniperEventName[];
  /** Only these sniper wallets, up to 500. */
  wallets?: string[];
  /** Only these tokens, up to 500 addresses. */
  mints?: string[];
  /** Only tokens of these devs, up to 500. */
  deployers?: string[];
  /** Only wallets with at least 10 snipes at 10 different devs in 30 days. Default: false */
  confirmed_only?: boolean;
  /** Leave out trades below this value in USD. */
  min_value_usd?: number;
  /** Only snipes whose first buy came within this many seconds. */
  max_entry_seconds?: number;
  /** Only wallets with at least this win rate, 0–100 percent. */
  min_win_rate?: number;
}

/**
 * Distributed across every chain so the chain/type pairing is enforced inside
 * subscribe() too. Without the mapped type, WalletTypeFor<Chain> would collapse
 * into the union of all types and { blockchain: 'base', type: 'whale' } would
 * be accepted.
 */
export type Subscription =
  | { [C in Chain]: TxSubscription<C> }[Chain]
  | ActivitySubscription
  | CountSubscription
  | SignalSubscription
  | BundleSubscription
  | CallSubscription
  | DeployerSubscription
  | SniperSubscription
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
  private readonly channels = new Set<string>();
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
   *   balance_update | init | call | launch | migration | dev_buy | dev_sell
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

  /** Connects and resolves once the socket is open. */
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
        for (const channel of this.channels) this.send({ op: 'subscribe', channel });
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
    if (sub.stream === 'activity') return `activity:${chain}:${type}:${sub.category ?? '*'}:${target}`;
    return `${sub.stream}:${chain}:${type}:${target}`;
  }

  /** Subscribes to a channel. Re-sent automatically after a reconnect. */
  subscribe(sub: Subscription): this {
    validateSubscription(sub);
    // bundle is Solana only, so send it explicitly rather than relying on
    // the server default. call, deployer and sniper default to every chain.
    const normalized: Subscription =
      sub.stream === 'bundle' ? ({ ...sub, blockchain: 'solana' } as Subscription)
        : sub.stream === 'call' || sub.stream === 'deployer' || sub.stream === 'sniper'
          ? ({ ...sub, blockchain: sub.blockchain ?? '*' } as Subscription)
        : sub;
    this.subs.set(CabalSpyRealtime.key(normalized), normalized);
    this.send({ op: 'subscribe', ...normalized });
    return this;
  }

  /** Channel shorthand, for example 'tx.solana.kol.*' or 'bundle.solana.<MINT>'. */
  subscribeChannel(channel: string): this {
    this.channels.add(channel);
    this.send({ op: 'subscribe', channel });
    return this;
  }

  /** Ends a subscription made with `subscribeChannel()`. */
  unsubscribeChannel(channel: string): this {
    this.channels.delete(channel);
    this.send({ op: 'unsubscribe', channel });
    return this;
  }

  unsubscribe(sub: Subscription): this {
    const normalized: Subscription =
      (sub.stream === 'call' || sub.stream === 'deployer' || sub.stream === 'sniper') && sub.blockchain === undefined
        ? ({ ...sub, blockchain: '*' } as Subscription)
        : sub;
    this.subs.delete(CabalSpyRealtime.key(normalized));
    // The same subscription may have been made with subscribeChannel().
    const n = normalized as unknown as Record<string, unknown>;
    const head = [n.stream, n.blockchain ?? 'solana', n.type, n.stream === 'activity' && n.category !== '*' ? n.category : undefined].filter(Boolean).join('.');
    const target = n.token ?? n.wallet;
    if (target && target !== '*') this.channels.delete(`${head}.${target}`);
    else for (const c of [head, `${head}.*`]) this.channels.delete(c);
    this.send({ op: 'unsubscribe', ...normalized });
    return this;
  }

  /**
   * Asks the server for its list of subscriptions. The reply arrives as 'ack'
   * (type 'subscriptions', or e.g. 'deployer_subscriptions' when a stream is given).
   * Without a stream the server lists the tx, count and balance channels; signal,
   * bundle, holder, call, deployer and sniper subscriptions are listed per stream.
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

function assertMcInterval(interval: number | undefined): void {
  if (interval !== undefined && (interval < 1 || interval > 30)) {
    throw new BadRequestError('mc_interval must be between 1 and 30', {
      code: 'invalid_parameter',
      parameter: 'mc_interval',
    });
  }
}

function validateSubscription(sub: Subscription): void {
  const s = sub as unknown as Record<string, unknown>;

  if (sub.stream === 'activity') {
    if (!s.blockchain || !s.type) {
      throw new BadRequestError('The activity stream needs blockchain and type', { code: 'missing_parameter', parameter: s.blockchain ? 'type' : 'blockchain' });
    }
    assertChoices(sub.blockchain, CHAINS, 'blockchain');
    assertChoices(sub.type, ['kol', 'smart'], 'type');
    if (sub.category !== undefined && sub.category !== '*' && !MOVE_CATEGORIES.includes(sub.category)) {
      throw new BadRequestError(`Unknown category '${sub.category}'`, { code: 'invalid_parameter', parameter: 'category', allowed: [...MOVE_CATEGORIES, '*'] });
    }
    return;
  }

  if (sub.stream === 'bundle') {
    const chain = (s.blockchain as string) ?? 'solana';
    if (chain !== 'solana') {
      throw new BadRequestError('The bundle stream is currently available for solana only', {
        code: 'invalid_parameter',
        parameter: 'blockchain',
        allowed: ['solana'],
      });
    }
    assertMcInterval(sub.mc_interval);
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
    if (sub.mints !== undefined && sub.mints.length > DEPLOYER_STREAM_MAX_MINTS) {
      throw new BadRequestError(
        `At most ${DEPLOYER_STREAM_MAX_MINTS} mints per subscription, received ${sub.mints.length}`,
        { code: 'invalid_parameter', parameter: 'mints' },
      );
    }
    if (sub.min_value_usd !== undefined && !(sub.min_value_usd >= 0)) {
      throw new BadRequestError('min_value_usd must be 0 or higher', {
        code: 'invalid_parameter',
        parameter: 'min_value_usd',
      });
    }
    return;
  }

  if (sub.stream === 'sniper') {
    if (sub.blockchain !== undefined && sub.blockchain !== '*') assertSniperChain(sub.blockchain);
    if (sub.events !== undefined) assertChoices(sub.events, SNIPER_EVENTS, 'events');
    for (const name of ['wallets', 'mints', 'deployers'] as const) {
      const list = sub[name];
      if (list !== undefined && list.length === 0) {
        // The gateway reads an empty list as "no filter", which would deliver (and charge) every event.
        throw new BadRequestError(`${name} must not be empty. Leave it out for all ${name}`, {
          code: 'invalid_parameter',
          parameter: name,
        });
      }
      if (list !== undefined && list.length > SNIPER_STREAM_MAX_LIST) {
        throw new BadRequestError(
          `At most ${SNIPER_STREAM_MAX_LIST} ${name} per subscription, received ${list.length}`,
          { code: 'invalid_parameter', parameter: name },
        );
      }
    }
    for (const name of ['min_value_usd', 'max_entry_seconds', 'min_win_rate'] as const) {
      const value = sub[name];
      const max = name === 'min_win_rate' ? 100 : Infinity;
      if (value !== undefined && !(value >= 0 && value <= max)) {
        throw new BadRequestError(`${name} must be ${max === 100 ? 'between 0 and 100' : '0 or higher'}`, {
          code: 'invalid_parameter',
          parameter: name,
        });
      }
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

  if (sub.stream === 'holder') {
    assertOne(sub.mode, ['full', 'events'], 'mode');
    assertMcInterval(sub.mc_interval);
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
  MoveCategory,
  MovementsResponse,
  WalletTrackerResponse, TokenStatsResponse, SignalsResponse, ClusterSignal,
  TransactionsListResponse,
} from './types';

export default CabalSpy;
