import { CircuitBreaker, type BreakerState } from '../core/resilience.js';

export type SourceStatus = 'not_checked' | 'up' | 'degraded' | 'down' | 'disabled';

/** Static, human-reviewed facts about a source. Mirrors docs/DATA-SOURCES.md. */
export interface SourceTerms {
  id: string;
  name: string;
  /** Canonical page for the data (cited as sourceUrl). */
  sourceUrl: string;
  termsUrl: string;
  /** Wording the provider requires us to show. */
  attribution: string;
  /** Short plain-language caveat shown to agents and users. */
  termsNote: string;
  hosts: readonly string[];
  /** Date the terms were last read by a maintainer (YYYY-MM-DD). */
  termsCheckedOn: string;
}

export interface Provider {
  readonly terms: SourceTerms;
  health(): ProviderHealth;
  /** Present for sources that need a user-supplied key. Never exposes the key itself. */
  keyStatus?(): 'configured' | 'missing';
}

export interface ProviderHealth {
  status: SourceStatus;
  breaker: BreakerState;
  lastSuccessAt?: string;
  lastErrorAt?: string;
  lastErrorCode?: string;
}

/** Shared bookkeeping for providers: breaker plus last-success tracking. */
export class ProviderRuntime {
  readonly breaker = new CircuitBreaker();
  private lastSuccess?: number;
  private lastError?: { at: number; code: string };

  constructor(
    readonly terms: SourceTerms,
    private readonly enabled = true,
  ) {}

  markSuccess(): void {
    this.breaker.success();
    this.lastSuccess = Date.now();
  }

  markFailure(code: string): void {
    this.breaker.failure();
    this.lastError = { at: Date.now(), code };
  }

  health(): ProviderHealth {
    const breaker = this.breaker.current;
    let status: SourceStatus;
    if (!this.enabled) status = 'disabled';
    else if (breaker === 'open') status = 'down';
    else if (this.lastSuccess === undefined && this.lastError === undefined) status = 'not_checked';
    else if (this.lastError && (!this.lastSuccess || this.lastError.at > this.lastSuccess)) {
      status = 'degraded';
    } else status = 'up';
    return {
      status,
      breaker,
      lastSuccessAt: this.lastSuccess ? new Date(this.lastSuccess).toISOString() : undefined,
      lastErrorAt: this.lastError ? new Date(this.lastError.at).toISOString() : undefined,
      lastErrorCode: this.lastError?.code,
    };
  }
}
