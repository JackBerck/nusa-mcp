import * as z from 'zod/v4';
import type { Provider } from '../providers/types.js';
import { SOURCE_CATALOG } from '../providers/catalog.js';
import { buildEnvelope, langSchema, resultSchema } from './envelope.js';
import { defineTool } from './define.js';

const sourceItem = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(['not_checked', 'up', 'degraded', 'down', 'disabled']),
  lastSuccessAt: z.string().optional(),
  lastErrorAt: z.string().optional(),
  lastErrorCode: z.string().optional(),
  attribution: z.string(),
  termsNote: z.string(),
  sourceUrl: z.string(),
  termsUrl: z.string(),
  termsCheckedOn: z.string(),
  apiKey: z.enum(['not_required', 'configured', 'missing']),
  registrationHint: z.string().optional(),
});

export function sourcesTool(providers: Provider[], disabled: ReadonlySet<string>) {
  return defineTool({
    name: 'nusa_sources',
    title: 'List data sources and status',
    description:
      'Lists the data sources behind this server (BMKG, BPS, region codes) with health status, required attribution wording and terms notes. Use it to cite sources correctly or to check whether a source is up.',
    input: z.object({ lang: langSchema.optional() }),
    output: resultSchema(z.object({ sources: z.array(sourceItem) })),
    handler: async (args) => {
      const byId = new Map(providers.map((p) => [p.terms.id, p]));
      const sources = Object.values(SOURCE_CATALOG).map((terms) => {
        const p = byId.get(terms.id);
        const h = p?.health();
        const isDisabled = disabled.has(terms.id);
        return {
          id: terms.id,
          name: terms.name,
          status: isDisabled ? ('disabled' as const) : (h?.status ?? ('not_checked' as const)),
          lastSuccessAt: h?.lastSuccessAt,
          lastErrorAt: h?.lastErrorAt,
          lastErrorCode: h?.lastErrorCode,
          attribution: terms.attribution,
          termsNote: terms.termsNote,
          sourceUrl: terms.sourceUrl,
          termsUrl: terms.termsUrl,
          termsCheckedOn: terms.termsCheckedOn,
          apiKey: p?.keyStatus
            ? p.keyStatus()
            : terms.id === 'bps'
              ? ('missing' as const)
              : ('not_required' as const),
          ...(terms.id === 'bps' && (!p?.keyStatus || p.keyStatus() === 'missing')
            ? {
                registrationHint:
                  'Register for a free key at https://webapi.bps.go.id/developer/ and set BPS_API_KEY.',
              }
            : {}),
        };
      });
      const id = args.lang !== 'en';
      const text =
        (id ? 'Sumber data:\n' : 'Data sources:\n') +
        sources.map((s) => `- ${s.name} [${s.status}]: ${s.attribution}`).join('\n');
      return {
        structured: {
          ...buildEnvelope({ terms: SOURCE_CATALOG.region, cache: 'none' }),
          source: 'nusa-mcp',
          data: { sources },
        },
        text,
      };
    },
  });
}
