import * as z from 'zod/v4';
import type { CacheState } from '../core/cache.js';
import { NusaError, type ErrorCode } from '../core/errors.js';
import type { SourceTerms } from '../providers/types.js';

export const langSchema = z
  .enum(['id', 'en'])
  .default('id')
  .describe('Language of the human-readable text block: id (Indonesian) or en (English).');

/** Fields present in every successful tool result. */
export const envelopeShape = {
  source: z.string().describe('Source id, e.g. bmkg, bps, region.'),
  sourceUrl: z.string().describe('Canonical URL of the data source.'),
  attribution: z.string().describe('Attribution wording the provider requires. Show it to users.'),
  termsNote: z.string().describe('Short terms caveat for this source.'),
  retrievedAt: z
    .string()
    .describe('ISO 8601 time with offset when data was fetched by this server.'),
  dataAsOf: z
    .string()
    .optional()
    .describe('ISO 8601 time the source says the data is current as of.'),
  cache: z.enum(['hit', 'miss', 'stale', 'none']).describe('none = not cached (local data).'),
  cacheAgeSeconds: z.number().optional(),
  derived: z.boolean().optional().describe('True when computed locally from source data.'),
  warnings: z.array(z.string()),
};

export interface EnvelopeInput {
  terms: SourceTerms;
  retrievedAt?: Date;
  dataAsOf?: string;
  cache?: CacheState | 'none';
  cacheAgeSeconds?: number;
  derived?: boolean;
  warnings?: string[];
}

export function buildEnvelope(i: EnvelopeInput) {
  const warnings = [...(i.warnings ?? [])];
  if (i.cache === 'stale') {
    warnings.push(
      `Data is stale (${i.cacheAgeSeconds ?? '?'}s old). The source could not be refreshed.`,
    );
  }
  return {
    source: i.terms.id,
    sourceUrl: i.terms.sourceUrl,
    attribution: i.terms.attribution,
    termsNote: i.terms.termsNote,
    retrievedAt: (i.retrievedAt ?? new Date()).toISOString(),
    ...(i.dataAsOf ? { dataAsOf: i.dataAsOf } : {}),
    cache: i.cache ?? 'none',
    ...(i.cacheAgeSeconds !== undefined ? { cacheAgeSeconds: i.cacheAgeSeconds } : {}),
    ...(i.derived ? { derived: true } : {}),
    warnings,
  };
}

/** Wrap a data schema in the shared envelope. */
export function resultSchema<T extends z.ZodType>(data: T) {
  return z.object({ ...envelopeShape, data });
}

export interface ToolErrorBody {
  code: ErrorCode;
  message: string;
  retryAfterSeconds?: number;
  hint?: string;
}

export function errorResult(err: NusaError, hint?: string) {
  const body: ToolErrorBody = {
    code: err.code,
    message: err.message,
    ...(err.retryAfterSeconds ? { retryAfterSeconds: err.retryAfterSeconds } : {}),
    ...(hint ? { hint } : {}),
  };
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: JSON.stringify({ error: body }) }],
    _meta: { 'nusa/error_code': err.code },
  };
}
