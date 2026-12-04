/**
 * Upstream text is untrusted. It may carry control characters, bidirectional
 * overrides, zero-width characters or prompt-injection-like content. We cannot
 * judge meaning, so we (1) strip dangerous code points, (2) cap length, and
 * (3) only ever place the result in structured data fields.
 *
 * Character classes are built from code point numbers at runtime so that no
 * invisible characters live in this source file.
 */

const DANGEROUS_RANGES: Array<[number, number]> = [
  [0x0000, 0x001f], // C0 controls
  [0x007f, 0x009f], // DEL and C1 controls
  [0x061c, 0x061c], // Arabic letter mark
  [0x200b, 0x200f], // zero-width and LRM/RLM
  [0x2028, 0x202e], // line/paragraph separators, bidi embeddings and overrides
  [0x2060, 0x2069], // word joiner, invisible operators, bidi isolates
  [0xfeff, 0xfeff], // BOM / zero-width no-break space
  [0xfff9, 0xfffb], // interlinear annotation
  [0xe0000, 0xe007f], // tag characters
];

function charClass(ranges: Array<[number, number]>): RegExp {
  const body = ranges
    .map(([a, b]) => String.fromCodePoint(a) + '-' + String.fromCodePoint(b))
    .join('');
  return new RegExp('[' + body + ']', 'gu');
}

const DANGEROUS = charClass(DANGEROUS_RANGES);
// Whitespace-like controls are replaced by a space so words do not fuse together.
const SPACE_LIKE = charClass([
  [0x09, 0x0d],
  [0x2028, 0x2029],
]);
const LONE_SURROGATE = new RegExp(
  '[' +
    String.fromCharCode(0xd800) +
    '-' +
    String.fromCharCode(0xdbff) +
    '](?![' +
    String.fromCharCode(0xdc00) +
    '-' +
    String.fromCharCode(0xdfff) +
    '])|(?<![' +
    String.fromCharCode(0xd800) +
    '-' +
    String.fromCharCode(0xdbff) +
    '])[' +
    String.fromCharCode(0xdc00) +
    '-' +
    String.fromCharCode(0xdfff) +
    ']',
  'g',
);

export interface SanitizeOptions {
  maxLength?: number;
}

export function sanitizeText(input: unknown, opts: SanitizeOptions = {}): string {
  const max = opts.maxLength ?? 500;
  if (typeof input !== 'string') return '';
  let s = input.replace(LONE_SURROGATE, '');
  s = s.normalize('NFC');
  s = s.replace(SPACE_LIKE, ' ');
  s = s.replace(DANGEROUS, '');
  s = s.replace(/\s{2,}/g, ' ').trim();
  if (s.length > max) {
    // do not cut a surrogate pair in half
    let cut = max - 1;
    const code = s.charCodeAt(cut - 1);
    if (code >= 0xd800 && code <= 0xdbff) cut -= 1;
    s = s.slice(0, cut).trimEnd() + '…';
  }
  return s;
}

/** True when sanitizing changed the string beyond trimming (useful for warnings). */
export function wasAltered(original: string, cleaned: string): boolean {
  return original.trim().replace(/\s{2,}/g, ' ') !== cleaned;
}

/** Deeply sanitize all strings in a JSON-like value. Keys are kept as-is (they come from our schemas). */
export function sanitizeDeep<T>(value: T, opts: SanitizeOptions = {}): T {
  if (typeof value === 'string') return sanitizeText(value, opts) as T;
  if (Array.isArray(value)) return value.map((v) => sanitizeDeep(v, opts)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = sanitizeDeep(v, opts);
    }
    return out as T;
  }
  return value;
}
