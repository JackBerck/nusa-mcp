import { randomUUID } from 'node:crypto';

type Level = 'error' | 'warn' | 'info' | 'debug';
const ORDER: Record<Level | 'silent', number> = { silent: 0, error: 1, warn: 2, info: 3, debug: 4 };

const SECRET_KEYS = /key|token|secret|authorization|password|cookie/i;

function redact(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[depth]';
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SECRET_KEYS.test(k) ? '[redacted]' : redact(v, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 300) return value.slice(0, 300) + '…';
  return value;
}

/**
 * Structured JSON logger. Writes to **stderr** only: stdout belongs to the MCP
 * stdio transport. Never pass raw upstream payloads or secrets.
 */
export class Logger {
  constructor(
    private readonly level: Level | 'silent',
    private readonly base: Record<string, unknown> = {},
    private readonly sink: (line: string) => void = (l) => process.stderr.write(l + '\n'),
  ) {}

  child(extra: Record<string, unknown>): Logger {
    return new Logger(this.level, { ...this.base, ...extra }, this.sink);
  }

  private log(level: Level, msg: string, fields?: Record<string, unknown>): void {
    if (ORDER[level] > ORDER[this.level]) return;
    const line = JSON.stringify({
      t: new Date().toISOString(),
      level,
      msg,
      ...(redact(this.base) as object),
      ...(fields ? (redact(fields) as object) : {}),
    });
    this.sink(line);
  }

  error(msg: string, f?: Record<string, unknown>) {
    this.log('error', msg, f);
  }
  warn(msg: string, f?: Record<string, unknown>) {
    this.log('warn', msg, f);
  }
  info(msg: string, f?: Record<string, unknown>) {
    this.log('info', msg, f);
  }
  debug(msg: string, f?: Record<string, unknown>) {
    this.log('debug', msg, f);
  }
}

export function newRequestId(): string {
  return randomUUID().slice(0, 8);
}
