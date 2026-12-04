#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { loadConfig, userAgent } from './core/config.js';
import { HttpClient } from './core/http.js';
import { Logger } from './core/logger.js';
import { BmkgProvider } from './providers/bmkg/provider.js';
import { BpsProvider } from './providers/bps/provider.js';
import { ALL_UPSTREAM_HOSTS } from './providers/catalog.js';
import type { Provider } from './providers/types.js';
import { buildTools, createServer } from './server/create.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const log = new Logger(config.logLevel);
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
  serveStdio(() => createServer({ config, log, providers, tools }));
  log.info('nusa-mcp ready on stdio');
}

main().catch((err: unknown) => {
  // Config errors mention variable names only. Never print env values.
  process.stderr.write(
    `nusa-mcp failed to start: ${err instanceof Error ? err.message : 'unknown'}\n`,
  );
  process.exit(1);
});
