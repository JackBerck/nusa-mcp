#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { loadConfig } from './core/config.js';
import { Logger } from './core/logger.js';
import { buildApp } from './server/app.js';
import { createServer } from './server/create.js';
import { startHttp } from './server/http.js';

async function main(): Promise<void> {
  if (process.argv.includes('--http')) process.env.NUSA_TRANSPORT = 'http';
  const config = loadConfig();
  const log = new Logger(config.logLevel);
  const ctx = buildApp(config, log);

  if (config.transport === 'http') {
    const running = await startHttp(ctx);
    log.info('nusa-mcp listening', {
      host: config.http.host,
      port: running.port,
      auth: !!config.http.apiKey,
    });
    const stop = () => void running.close().then(() => process.exit(0));
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    return;
  }
  serveStdio(() => createServer(ctx));
  log.info('nusa-mcp ready on stdio');
}

main().catch((err: unknown) => {
  // Config errors mention variable names only. Never print env values.
  process.stderr.write(
    `nusa-mcp failed to start: ${err instanceof Error ? err.message : 'unknown'}\n`,
  );
  process.exit(1);
});
