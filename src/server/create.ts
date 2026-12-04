import { McpServer } from '@modelcontextprotocol/server';
import { VERSION, type Config } from '../core/config.js';
import type { Logger } from '../core/logger.js';
import type { Provider } from '../providers/types.js';
import { BmkgProvider } from '../providers/bmkg/provider.js';
import { BpsProvider } from '../providers/bps/provider.js';
import type { ToolDef } from '../tools/define.js';
import { bpsTools } from '../tools/bps.js';
import { earthquakeTools, weatherTools } from '../tools/bmkg.js';
import { registerPrompts } from './prompts.js';
import { registerResources } from './resources.js';
import { regionTools } from '../tools/region.js';
import { sourcesTool } from '../tools/sources.js';

/** Static server instructions. Never include upstream text here. */
export const SERVER_INSTRUCTIONS = [
  'Unofficial server for Indonesian public data (regions, BMKG, BPS). Not affiliated with any government body.',
  'Resolve place names with nusa_region_search before calling weather tools; if results are ambiguous, ask the user which one they mean.',
  'Always cite the source and attribution fields from each result. Do not alter official figures.',
  'If a result has cache "stale" or warnings, tell the user. If a source returns an error, report it; never invent data.',
].join(' ');

export interface AppContext {
  config: Config;
  log: Logger;
  providers: Provider[];
  tools: ToolDef[];
}

export function buildTools(ctx: Pick<AppContext, 'config' | 'providers'>): ToolDef[] {
  const bmkg = ctx.providers.find((p): p is BmkgProvider => p instanceof BmkgProvider);
  const bps = ctx.providers.find((p): p is BpsProvider => p instanceof BpsProvider);
  return [
    ...regionTools(),
    ...(bmkg ? [...earthquakeTools(bmkg), ...weatherTools(bmkg)] : []),
    ...(bps ? bpsTools(bps) : []),
    sourcesTool(ctx.providers, ctx.config.disabledProviders),
  ];
}

export function createServer(ctx: AppContext): McpServer {
  const server = new McpServer(
    { name: 'nusa-mcp', version: VERSION },
    { instructions: SERVER_INSTRUCTIONS },
  );
  for (const tool of ctx.tools) tool.register(server, ctx.log);
  registerResources(server);
  registerPrompts(server);
  return server;
}
