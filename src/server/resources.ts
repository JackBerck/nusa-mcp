import type { McpServer } from '@modelcontextprotocol/server';
import { regions } from '../domain/regions.js';
import { SOURCE_CATALOG } from '../providers/catalog.js';

/** Static reference text, written by the maintainers. It never contains upstream text. */
export const GLOSSARY_MD = `# Glosarium / Glossary (nusa-mcp)

## Gempa bumi / Earthquakes
- **Magnitudo / Magnitude**: size of the earthquake source as published by BMKG. One number per event.
- **Kedalaman / Depth**: depth of the source in km.
- **Dirasakan / Felt**: shaking reported by people. BMKG gives intensity on the **MMI** scale (Modified Mercalli Intensity, roman numerals I to XII), for example "II - III".
- **Potensi / Potential**: BMKG's short remark on the event, passed through unchanged.
- The BMKG lists exposed here are short recent windows (latest, M5.0+, felt). They are not a historical catalog.

## Cuaca / Weather
- **Prakiraan cuaca / Forecast**: BMKG forecast for one desa or kelurahan, 3 days, 3-hourly. Wind speed is in km/h (BMKG: km/jam). Cloud cover and humidity are percentages. The wind direction is the direction the wind blows **from**.
- **Peringatan dini cuaca / Nowcast warning**: short-lived severe weather alert published as CAP (Common Alerting Protocol), province by province, naming affected kecamatan.
- CAP terms: **urgency** (Immediate, Expected, Future, Past), **severity** (Extreme, Severe, Moderate, Minor), **certainty** (Observed, Likely, Possible, Unlikely).

## Waktu / Time
- **WIB** = UTC+7 (Sumatra, Java, West and Central Kalimantan). **WITA** = UTC+8 (Bali, Nusa Tenggara, South/East/North Kalimantan, Sulawesi). **WIT** = UTC+9 (Maluku, Papua).
- All timestamps in tool results are ISO 8601 with an explicit offset; \`timeUtc\` fields end in Z.

## Wilayah / Administrative regions
- Levels: **provinsi** (code 33), **kabupaten/kota** (33.03), **kecamatan** (33.03.05), **desa/kelurahan** (33.03.05.1006). Codes are the Kemendagri codes, written with dots.
- **Kabupaten** and **kota** are the same administrative level; a name can exist as both (for example Bandung).
- **Desa** and **kelurahan** are both village level. Village names repeat across Indonesia, so use a parent hint.
- BMKG village codes (adm4) equal the Kemendagri village codes.

## Statistik / Statistics (BPS)
- **Domain**: a BPS website/region id of 4 digits (0000 = national). **Variabel**: a dynamic table. **Periode (th)**: a period id, usually a year.
`;

export function registerResources(server: McpServer): void {
  server.registerResource(
    'glossary',
    'nusa://glossary',
    {
      title: 'Glossary: gempa, cuaca, wilayah, BPS terms (id/en)',
      description: 'Plain-language glossary of the terms and units used by nusa-mcp results.',
      mimeType: 'text/markdown',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: 'text/markdown', text: GLOSSARY_MD }],
    }),
  );

  server.registerResource(
    'sources',
    'nusa://sources',
    {
      title: 'Source catalog with attribution wording',
      description:
        'Static catalog of the data sources, their attribution wording and terms notes. For live status call nusa_sources.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(
            Object.values(SOURCE_CATALOG).map((s) => ({
              id: s.id,
              name: s.name,
              sourceUrl: s.sourceUrl,
              termsUrl: s.termsUrl,
              attribution: s.attribution,
              termsNote: s.termsNote,
              termsCheckedOn: s.termsCheckedOn,
            })),
            null,
            2,
          ),
        },
      ],
    }),
  );

  server.registerResource(
    'regions-summary',
    'nusa://regions/summary',
    {
      title: 'Region dataset summary and province list',
      description:
        'Dataset version, legal basis, counts per level and the 38 provinces with codes.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const idx = regions();
      const provinces = idx
        .provinces()
        .map((r) => ({ code: r.code, name: r.name, timezone: idx.zone(r.code) }));
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(
              {
                datasetVersion: idx.meta.datasetVersion,
                legalBasis: idx.meta.legalBasis,
                counts: idx.meta.counts,
                note: idx.meta.builtFrom.note,
                provinces,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );
}
