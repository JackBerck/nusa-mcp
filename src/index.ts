#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { loadConfig } from './core/config.js';
import { Logger } from './core/logger.js';
import { buildTools, createServer } from './server/create.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const log = new Logger(config.logLevel);
  const providers: never[] = [];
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
