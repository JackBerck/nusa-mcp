import * as z from 'zod/v4';

const csv = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

const schema = z.object({
  NUSA_LOG_LEVEL: z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info'),
  NUSA_HTTP_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(10000),
  NUSA_MAX_RESPONSE_BYTES: z.coerce.number().int().min(1024).max(50_000_000).default(5_000_000),
  NUSA_DISABLE_PROVIDERS: csv,
  /** Optional contact appended to the User-Agent, e.g. an email or URL. */
  NUSA_CONTACT: z.string().max(200).optional(),
  BPS_API_KEY: z.string().min(1).max(200).optional(),
  NUSA_TRANSPORT: z.enum(['stdio', 'http']).default('stdio'),
  NUSA_HTTP_HOST: z.string().min(1).max(100).default('127.0.0.1'),
  NUSA_HTTP_PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  /** Bearer token clients must send. Required when binding to a non-loopback address. */
  NUSA_HTTP_API_KEY: z.string().min(16).max(200).optional(),
  NUSA_HTTP_ALLOWED_HOSTS: csv,
  NUSA_HTTP_ALLOWED_ORIGINS: csv,
  NUSA_HTTP_RATE_PER_MIN: z.coerce.number().int().min(1).max(100000).default(120),
});

export interface Config {
  logLevel: 'silent' | 'error' | 'warn' | 'info' | 'debug';
  httpTimeoutMs: number;
  maxResponseBytes: number;
  disabledProviders: ReadonlySet<string>;
  contact?: string;
  /** Secret. Never log or return. */
  bpsApiKey?: string;
  transport: 'stdio' | 'http';
  http: {
    host: string;
    port: number;
    /** Secret. Never log or return. */
    apiKey?: string;
    allowedHosts: string[];
    allowedOrigins: string[];
    ratePerMin: number;
  };
}

export const VERSION = '0.1.0-rc.1';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    // Report variable names only, never values (they may be secrets).
    const names = [...new Set(parsed.error.issues.map((i) => String(i.path[0])))].join(', ');
    throw new Error(`Invalid configuration for: ${names}`);
  }
  const e = parsed.data;
  return {
    logLevel: e.NUSA_LOG_LEVEL,
    httpTimeoutMs: e.NUSA_HTTP_TIMEOUT_MS,
    maxResponseBytes: e.NUSA_MAX_RESPONSE_BYTES,
    disabledProviders: new Set(e.NUSA_DISABLE_PROVIDERS),
    contact: e.NUSA_CONTACT,
    bpsApiKey: e.BPS_API_KEY,
    transport: e.NUSA_TRANSPORT,
    http: {
      host: e.NUSA_HTTP_HOST,
      port: e.NUSA_HTTP_PORT,
      apiKey: e.NUSA_HTTP_API_KEY,
      allowedHosts: e.NUSA_HTTP_ALLOWED_HOSTS,
      allowedOrigins: e.NUSA_HTTP_ALLOWED_ORIGINS,
      ratePerMin: e.NUSA_HTTP_RATE_PER_MIN,
    },
  };
}

export function userAgent(cfg: Config): string {
  const contact = cfg.contact ? `; ${cfg.contact}` : '';
  return `nusa-mcp/${VERSION} (unofficial community MCP server${contact})`;
}
