import { HttpClient } from '../core/http.js';
import { userAgent, type Config } from '../core/config.js';
import type { Logger } from '../core/logger.js';
import { BmkgProvider } from '../providers/bmkg/provider.js';
import { BpsProvider } from '../providers/bps/provider.js';
import { ALL_UPSTREAM_HOSTS } from '../providers/catalog.js';
import type { Provider } from '../providers/types.js';
import { buildTools, type AppContext } from './create.js';

/** Wire providers (shared caches and breakers) and tools once per process. */
export function buildApp(config: Config, log: Logger): AppContext {
  const http = new HttpClient({
    allowedHosts: ALL_UPSTREAM_HOSTS,
    userAgent: userAgent(config),
    timeoutMs: config.httpTimeoutMs,
    maxBytes: config.maxResponseBytes,
  });
  const providers: Provider[] = [
    new BmkgProvider(http, !config.disabledProviders.has('bmkg')),
    new BpsProvider(http, config.bpsApiKey, !config.disabledProviders.has('bps')),
  ];
  const tools = buildTools({ config, providers });
  return { config, log, providers, tools };
}
