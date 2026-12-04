import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

const user = (text: string) => ({
  messages: [{ role: 'user' as const, content: { type: 'text' as const, text } }],
});

const CITE =
  'Cite the source and attribution fields from every tool result (for example "Sumber: BMKG"). Do not alter official figures. Report warnings, stale cache flags and errors to the user. If a tool fails, say so and do not invent data.';

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    'earthquake_situation_brief',
    {
      title: 'Earthquake situation brief',
      description: 'Short, cited summary of recent earthquakes in Indonesia or near a place.',
      argsSchema: z.object({
        place: z.string().max(100).optional().describe('Optional place name, e.g. "Cilacap".'),
        radius_km: z.string().max(5).optional().describe('Optional radius in km, default 300.'),
      }),
    },
    ({ place, radius_km }) =>
      user(
        [
          'Write an earthquake situation brief using the nusa-mcp tools.',
          place
            ? `1. Call nusa_region_search for "${place}". If it is ambiguous, ask me which one I mean. Use the centroid (lat, lon) of the chosen province or regency.\n2. Call nusa_earthquake_nearby around that point with radius_km ${radius_km || '300'}.`
            : '1. Call nusa_earthquake_nearby only if I give a place; otherwise skip it.',
          `${place ? '3' : '2'}. Call nusa_earthquake_latest for kind "latest" and "m5plus".`,
          'Summarize: the newest event (magnitude, depth, local time with zone, location text), any M5+ events, and nearby events with distances.',
          'State that BMKG lists are short recent windows, that "nearby" results are derived locally, and that you cannot predict earthquakes.',
          CITE,
        ].join('\n'),
      ),
  );

  server.registerPrompt(
    'regional_weather_brief',
    {
      title: 'Regional weather brief',
      description: 'Short, cited weather brief for a place with active warnings.',
      argsSchema: z.object({
        place: z.string().min(1).max(100).describe('Place name, e.g. "Purwokerto Timur".'),
        days: z.string().max(1).optional().describe('1 to 3, default 2.'),
      }),
    },
    ({ place, days }) =>
      user(
        [
          `Write a regional weather brief for "${place}" using the nusa-mcp tools.`,
          `1. Call nusa_weather_forecast with place "${place}" and days ${days || '2'}. If the result is ambiguous or approximated (see warnings and alternatives), tell me exactly which location was used and offer the alternatives.`,
          '2. Call nusa_weather_warnings for the same province (use the province from the resolved location path).',
          'Summarize by day: conditions, temperature range, humidity, wind (km/h) and any warning (event, severity, until when). Use local time with the zone (WIB/WITA/WIT).',
          CITE,
        ].join('\n'),
      ),
  );

  server.registerPrompt(
    'statistics_lookup',
    {
      title: 'Official statistics lookup (BPS)',
      description:
        'Find and cite an official BPS statistic. Needs a BPS API key configured by the user.',
      argsSchema: z.object({
        topic: z.string().min(1).max(100).describe('Topic, e.g. "inflasi" or "kemiskinan".'),
        region: z.string().max(100).optional().describe('Optional province or regency name.'),
      }),
    },
    ({ topic, region }) =>
      user(
        [
          `Find the latest official BPS figure for "${topic}"${region ? ` in ${region}` : ''}.`,
          region
            ? `1. Call nusa_region_search for "${region}" and use its code as region_code.`
            : '1. Use the national domain (default).',
          '2. Call nusa_stats_search with type "indicator". If nothing matches, retry with type "variable" and use nextPage if needed.',
          '3. For a variable, call nusa_stats_get and report the value with unit, period and area labels.',
          'If a tool returns requires_api_key, explain how to register at https://webapi.bps.go.id/developer/ and set BPS_API_KEY; never ask me to paste the key into chat.',
          'State the period of every number. Do not compare figures with different periods or units as if they were the same.',
          CITE,
        ].join('\n'),
      ),
  );
}
